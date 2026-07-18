import { createHash, randomUUID } from "node:crypto";
import type { Transaction } from "sequelize";
import type {
  DynamicEventDefinition,
  RuleEffect,
  WorldEventDefinition,
} from "../../content/catalog/ContentTypes.js";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import { ServerHistory } from "../../infrastructure/database/models/ServerHistory.js";
import { GroupMember } from "../../infrastructure/database/models/GroupMember.js";
import {
  CharacterProgress,
  MailMessage,
  WorldEventInstance,
} from "../../infrastructure/database/models/V1Models.js";
import type { Currency } from "../../infrastructure/database/models/WalletAccount.js";
import type { LedgerService } from "../economy/LedgerService.js";
import type { InventoryService } from "../inventory/InventoryService.js";

interface EventState {
  selectedChoice?: string;
  participants?: Record<string, number>;
}

function unit(seed: string): number {
  return createHash("sha256").update(seed).digest().readUInt32BE(0) / 0xffffffff;
}

function parseState(value: string): EventState {
  try {
    return JSON.parse(value) as EventState;
  } catch {
    return {};
  }
}

export class EventService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly ledger: LedgerService,
    private readonly inventory: InventoryService,
    private readonly timeZone: string,
  ) {}

  async list(characterId: string): Promise<string[]> {
    const [active, memberships] = await Promise.all([
      WorldEventInstance.findAll({
        where: { status: "ACTIVE" },
        order: [["startsAt", "DESC"]],
      }),
      GroupMember.findAll({
        where: { characterId, status: "ACTIVE" },
        attributes: ["groupId"],
      }),
    ]);
    const groupIds = new Set(memberships.map(member => member.groupId));
    return [
      ...this.catalog.dynamicEvents.map(event =>
        `动态 ${event.id} / ${event.name} / ${event.durationMinutes} 分钟`,
      ),
      ...this.catalog.worldEvents.map(event =>
        `世界 ${event.id} / ${event.name} / ${event.durationMinutes} 分钟`,
      ),
      ...active
        .filter(instance =>
          instance.scope === "WORLD"
          || instance.scopeId === characterId
          || (instance.scope === "GROUP" && groupIds.has(instance.scopeId)),
        )
        .map(instance =>
          `进行中 ${instance.id} / ${instance.definitionId} / ${instance.phase} / 截止 ${instance.endsAt.toLocaleString()}`,
        ),
    ];
  }

  async startDynamic(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const definition = this.catalog.dynamicEvents.find(event =>
      [event.id, event.name].some(value => value.toLocaleLowerCase("en-US") === query.toLocaleLowerCase("en-US")),
    );
    if (!definition) throw new CommandError(`未找到动态事件：${query}`, "EVENT_NOT_FOUND");
    await this.checkTrigger(characterId, definition, transaction);
    const existing = await WorldEventInstance.findOne({
      where: {
        definitionId: definition.id,
        scope: "CHARACTER",
        scopeId: characterId,
        status: "ACTIVE",
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (existing) return `事件已经触发：${existing.id}。`;
    const seed = randomUUID();
    if (unit(seed) > definition.trigger.chance) return "你仔细观察了一阵，但本次没有触发异常事件。";
    const startsAt = new Date();
    const instance = await WorldEventInstance.create({
      definitionId: definition.id,
      scope: "CHARACTER",
      scopeId: characterId,
      seed,
      phase: "CHOICE",
      status: "ACTIVE",
      stateData: "{}",
      startsAt,
      endsAt: new Date(startsAt.getTime() + definition.durationMinutes * 60_000),
      settledAt: null,
    }, { transaction });
    return `${definition.name} 已触发（编号 ${instance.id}）：${definition.choices.map(choice => `${choice.id}=${choice.text}`).join("；")}`;
  }

  async choose(
    characterId: string,
    instanceId: string,
    choiceId: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const instance = await WorldEventInstance.findOne({
      where: { id: instanceId, scopeId: characterId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!instance) throw new CommandError("事件实例不存在。", "EVENT_INSTANCE_NOT_FOUND");
    if (instance.status !== "ACTIVE") return "事件已经结算。";
    if (instance.endsAt <= new Date()) {
      instance.status = "CANCELLED";
      instance.settledAt = new Date();
      await instance.save({ transaction });
      throw new CommandError("事件已经过期。", "EVENT_EXPIRED");
    }
    const definition = this.catalog.dynamicEvents.find(event => event.id === instance.definitionId);
    const choice = definition?.choices.find(item => item.id === choiceId);
    if (!definition || !choice) throw new CommandError("事件定义或选项已经停用。", "EVENT_CHOICE_REMOVED");
    for (let index = 0; index < choice.effects.length; index += 1) {
      await this.applyEffect(characterId, choice.effects[index]!, `${requestId}:${index}`, transaction);
    }
    instance.status = "COMPLETED";
    instance.phase = "SETTLED";
    instance.stateData = JSON.stringify({ selectedChoice: choice.id });
    instance.settledAt = new Date();
    await instance.save({ transaction });
    return `${definition.name}：你选择了「${choice.text}」，结果已持久化。`;
  }

  async startWorld(
    query: string,
    transaction: Transaction,
    scope: "WORLD" | "GROUP" = "WORLD",
    scopeId = "GLOBAL",
  ): Promise<WorldEventInstance> {
    const definition = this.findWorld(query);
    const existing = await WorldEventInstance.findOne({
      where: { definitionId: definition.id, scope, scopeId, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (existing) return existing;
    const startsAt = new Date();
    return WorldEventInstance.create({
      definitionId: definition.id,
      scope,
      scopeId,
      seed: randomUUID(),
      phase: definition.phases[0]!.id,
      status: "ACTIVE",
      stateData: JSON.stringify({ participants: {} }),
      startsAt,
      endsAt: new Date(startsAt.getTime() + definition.durationMinutes * 60_000),
      settledAt: null,
    }, { transaction });
  }

  async contribute(characterId: string, instanceId: string, transaction: Transaction): Promise<string> {
    const instance = await WorldEventInstance.findOne({
      where: { id: instanceId, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!instance) throw new CommandError("世界事件不存在或已经结束。", "WORLD_EVENT_NOT_FOUND");
    if (instance.scope === "GROUP") {
      const membership = await GroupMember.findOne({
        where: { groupId: instance.scopeId, characterId, status: "ACTIVE" },
        transaction,
      });
      if (!membership) {
        throw new CommandError("该事件仅对目标玩家分组开放。", "WORLD_EVENT_AUDIENCE_DENIED");
      }
    } else if (instance.scope !== "WORLD") {
      throw new CommandError("该事件不接受世界贡献。", "WORLD_EVENT_AUDIENCE_DENIED");
    }
    const state = parseState(instance.stateData);
    const participants = state.participants ?? {};
    if (participants[characterId]) return "你已经为本次世界事件贡献过行动。";
    participants[characterId] = 1;
    instance.stateData = JSON.stringify({ ...state, participants });
    await instance.save({ transaction });
    return "世界事件贡献已经记录，结算结果将在邮件中发放。";
  }

  async settleWorld(instanceId: string, force: boolean, transaction: Transaction): Promise<string> {
    const instance = await WorldEventInstance.findByPk(instanceId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!instance || !["WORLD", "GROUP"].includes(instance.scope)) {
      throw new CommandError("世界事件不存在。", "WORLD_EVENT_NOT_FOUND");
    }
    if (instance.status !== "ACTIVE") return "世界事件已经结算。";
    if (!force && instance.endsAt > new Date()) throw new CommandError("世界事件尚未到结算时间。", "WORLD_EVENT_NOT_READY");
    const definition = this.findWorld(instance.definitionId);
    const state = parseState(instance.stateData);
    const participants = Object.keys(state.participants ?? {});
    const rewards = {
      currencies: {
        ...(definition.rewards?.mundane ? { MUNDANE: definition.rewards.mundane } : {}),
        ...(definition.rewards?.spiritStone ? { SPIRIT_STONE: definition.rewards.spiritStone } : {}),
      },
      items: definition.rewards?.items ?? [],
    };
    for (const characterId of participants) {
      await MailMessage.create({
        characterId,
        subject: `${definition.name}结算`,
        body: "你参与的世界事件已经结算，附件可幂等领取。",
        rewardsData: JSON.stringify(rewards),
        status: "UNREAD",
        claimRequestId: null,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60_000),
        claimedAt: null,
      }, { transaction });
    }
    instance.status = "COMPLETED";
    instance.phase = "SETTLED";
    instance.settledAt = new Date();
    await instance.save({ transaction });
    return `世界事件结算完成，已向 ${participants.length} 名参与者发送邮件。`;
  }

  private findWorld(query: string): WorldEventDefinition {
    const definition = this.catalog.worldEvents.find(event =>
      [event.id, event.name].some(value => value.toLocaleLowerCase("en-US") === query.toLocaleLowerCase("en-US")),
    );
    if (!definition) throw new CommandError(`未找到世界事件：${query}`, "WORLD_EVENT_DEFINITION_NOT_FOUND");
    return definition;
  }

  private async checkTrigger(
    characterId: string,
    definition: DynamicEventDefinition,
    transaction: Transaction,
  ): Promise<void> {
    const profile = await CharacterProfile.findByPk(characterId, { transaction });
    if (definition.trigger.roomId && profile?.roomId !== definition.trigger.roomId) {
      throw new CommandError("当前位置不满足事件触发条件。", "EVENT_WRONG_ROOM");
    }
    if (definition.trigger.activeTime && definition.trigger.activeTime !== "ANY") {
      const hour = Number(new Intl.DateTimeFormat("en-US", {
        timeZone: this.timeZone,
        hour: "2-digit",
        hourCycle: "h23",
      }).format(new Date()));
      const period = hour >= 6 && hour < 18 ? "DAY" : "NIGHT";
      if (period !== definition.trigger.activeTime) {
        throw new CommandError("当前时段不满足事件触发条件。", "EVENT_WRONG_TIME");
      }
    }
  }

  private async applyEffect(
    characterId: string,
    effect: RuleEffect,
    requestId: string,
    transaction: Transaction,
  ): Promise<void> {
    if (effect.type === "RESOURCE") {
      const currency = effect.key as Currency;
      const amount = BigInt(effect.amount ?? 0);
      if (amount < 1n) return;
      const player = await this.ledger.getOrCreateWallet("CHARACTER", characterId, currency, transaction);
      const system = await this.ledger.getSystemWallet(currency, transaction);
      await this.ledger.transfer({
        fromAccountId: system.id,
        toAccountId: player.id,
        currency,
        amount,
        reason: "DYNAMIC_EVENT_REWARD",
        requestId,
        metadata: { characterId },
      }, transaction);
      return;
    }
    if (effect.type === "ITEM") {
      const item = this.catalog.findItem(effect.key);
      const character = await Character.findByPk(characterId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!item || !character) throw new CommandError("事件物品定义不存在。", "EVENT_ITEM_NOT_FOUND");
      this.inventory.add(character, item, Number(effect.amount ?? 1));
      await character.save({ transaction });
      return;
    }
    if (effect.type === "CULTIVATION") {
      const cultivation = await CharacterCultivation.findByPk(characterId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (cultivation) {
        cultivation.cultivation = (BigInt(cultivation.cultivation) + BigInt(effect.amount ?? 0)).toString();
        await cultivation.save({ transaction });
      }
      return;
    }
    if (effect.type === "HISTORY") {
      await ServerHistory.findOrCreate({
        where: { eventType: "DYNAMIC_EVENT", referenceId: requestId },
        defaults: {
          eventType: "DYNAMIC_EVENT",
          actorCharacterId: characterId,
          referenceId: requestId,
          summary: effect.key,
          metadata: JSON.stringify(effect),
        },
        transaction,
      });
      return;
    }
    const progress = await CharacterProgress.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!progress) throw new CommandError("角色进度不存在。", "PROGRESS_NOT_FOUND");
    if (effect.type === "DAOHEART") {
      const values = JSON.parse(progress.daoheartData) as Record<string, number>;
      values[effect.key] = (values[effect.key] ?? 0) + Number(effect.amount ?? 0);
      progress.daoheartData = JSON.stringify(values);
    } else if (effect.type === "STATUS") {
      const statuses = JSON.parse(progress.statusEffectsData) as Array<Record<string, unknown>>;
      statuses.push({
        id: effect.key,
        expiresAt: effect.durationMinutes
          ? new Date(Date.now() + effect.durationMinutes * 60_000).toISOString()
          : undefined,
      });
      progress.statusEffectsData = JSON.stringify(statuses);
    }
    await progress.save({ transaction });
  }
}

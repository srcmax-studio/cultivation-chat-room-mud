import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  MultiplayerEventDefinition,
  QuestRewardDefinition,
  WorldBossDefinition,
} from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import {
  deterministicInteger,
  deterministicSeed,
} from "../../domain/random/DeterministicRandom.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import { MailMessage } from "../../infrastructure/database/models/V1Models.js";
import {
  MultiplayerWorldAction,
  MultiplayerWorldInstance,
  MultiplayerWorldParticipant,
} from "../../infrastructure/database/models/V13Models.js";
import type { OrganizationService } from "../organization/OrganizationService.js";
import type { QuestService } from "../quest/QuestService.js";

type WorldAction = "ATTACK" | "DEFEND" | "SUPPORT" | "INTERACT";
type Definition = WorldBossDefinition | MultiplayerEventDefinition;

interface WorldState {
  definition: Definition;
  totalContribution: string;
}

export class MultiplayerWorldService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly organizations: OrganizationService | undefined,
    private readonly quests: QuestService,
  ) {}

  async list(): Promise<string[]> {
    const active = await MultiplayerWorldInstance.findAll({
      where: { status: "ACTIVE" },
      order: [["startsAt", "DESC"]],
    });
    return [
      ...this.catalog.worldBosses.map(boss =>
        `首领 ${boss.id} / ${boss.name} / 目标 ${boss.targetContribution} / 区域 ${boss.roomIds.join("、")}`,
      ),
      ...this.catalog.multiplayerEvents.map(event =>
        `公共 ${event.id} / ${event.name} / 目标 ${event.targetContribution} / 区域 ${event.roomIds.join("、")}`,
      ),
      ...active.map(instance => {
        const state = JSON.parse(instance.stateData) as WorldState;
        return `进行中 ${instance.id} / ${instance.kind} / ${instance.definitionId} / ` +
          `${state.totalContribution}/${state.definition.targetContribution} / 截止 ${instance.endsAt.toLocaleString()}`;
      }),
    ];
  }

  async start(
    query: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const replay = await MultiplayerWorldInstance.findOne({ where: { requestId }, transaction });
    if (replay) {
      const requested = this.definition(query)?.id ?? query;
      if (replay.definitionId !== requested) {
        throw new CommandError("requestId 已用于不同的多人世界事件。", "IDEMPOTENCY_CONFLICT");
      }
      return `多人世界事件已经启动，实例 ${replay.id}。`;
    }
    const definition = this.definition(query);
    if (!definition) throw new CommandError("世界首领或多人事件不存在。", "MULTIPLAYER_DEFINITION_NOT_FOUND");
    const existing = await MultiplayerWorldInstance.findOne({
      where: { definitionId: definition.id, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (existing) return `多人世界事件已经启动，实例 ${existing.id}。`;
    const kind = this.isBoss(definition) ? "BOSS" : "EVENT";
    const startsAt = new Date();
    const instance = await MultiplayerWorldInstance.create({
      definitionId: definition.id,
      kind,
      requestId,
      seed: deterministicSeed("multiplayer-world", definition.id, requestId),
      status: "ACTIVE",
      stateData: JSON.stringify({ definition, totalContribution: "0" } satisfies WorldState),
      startsAt,
      endsAt: new Date(startsAt.getTime() + definition.durationMinutes * 60_000),
      settledAt: null,
      resultData: null,
    }, { transaction });
    return `${kind === "BOSS" ? "世界首领" : "区域公共事件"}「${definition.name}」已启动，实例 ${instance.id}。`;
  }

  async contribute(
    characterId: string,
    instanceId: string,
    actionText: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const action = actionText.toUpperCase() as WorldAction;
    const replay = await MultiplayerWorldAction.findOne({ where: { requestId }, transaction });
    if (replay) {
      if (replay.characterId !== characterId || replay.instanceId !== instanceId || replay.action !== action) {
        throw new CommandError("requestId 已用于不同的多人行动。", "IDEMPOTENCY_CONFLICT");
      }
      return (JSON.parse(replay.data) as { message?: string }).message ??
        `行动已记录：贡献 ${replay.contribution}，proof=${replay.proof}。`;
    }
    const instance = await MultiplayerWorldInstance.findByPk(instanceId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!instance || instance.status !== "ACTIVE") {
      throw new CommandError("多人世界事件不存在或已经结束。", "MULTIPLAYER_INSTANCE_NOT_ACTIVE");
    }
    if (instance.endsAt <= new Date()) throw new CommandError("多人世界事件已经到期，请结算。", "MULTIPLAYER_INSTANCE_EXPIRED");
    const state = JSON.parse(instance.stateData) as WorldState;
    const definition = state.definition;
    const allowed = this.isBoss(definition)
      ? ["ATTACK", "DEFEND", "SUPPORT"]
      : definition.allowedActions;
    if (!allowed.includes(action)) throw new CommandError("该事件不支持此行动。", "MULTIPLAYER_ACTION_INVALID");
    const profile = await CharacterProfile.findByPk(characterId, { transaction });
    if (!profile || !definition.roomIds.includes(profile.roomId)) {
      throw new CommandError("角色不在事件覆盖区域。", "MULTIPLAYER_WRONG_ROOM");
    }
    const [participant] = await MultiplayerWorldParticipant.findOrCreate({
      where: { instanceId, characterId },
      defaults: {
        instanceId,
        characterId,
        contribution: "0",
        actionCount: 0,
        eligible: false,
        lastAction: null,
        lastActionAt: null,
        rewardData: null,
      },
      transaction,
    });
    await participant.reload({ transaction, lock: transaction.LOCK.UPDATE });
    const now = new Date();
    if (
      participant.lastActionAt &&
      now.getTime() - participant.lastActionAt.getTime() < definition.actionCooldownSeconds * 1_000
    ) {
      throw new CommandError("行动过于机械或频繁，本次不计贡献。", "MULTIPLAYER_ANTI_AFK");
    }
    const contribution = deterministicInteger(
      instance.seed,
      `${characterId}:${participant.actionCount + 1}:${action}`,
      12,
      28,
    );
    const proof = deterministicSeed(
      "multiplayer-action",
      instance.seed,
      characterId,
      String(participant.actionCount + 1),
      action,
      String(contribution),
    );
    participant.contribution = (BigInt(participant.contribution) + BigInt(contribution)).toString();
    participant.actionCount += 1;
    participant.lastAction = action;
    participant.lastActionAt = now;
    const previousActions = await MultiplayerWorldAction.findAll({
      where: { instanceId, characterId },
      attributes: ["action"],
      transaction,
    });
    const distinctActions = new Set([...previousActions.map(item => item.action), action]);
    participant.eligible = participant.actionCount >= definition.minActions && distinctActions.size >= 2;
    state.totalContribution = (BigInt(state.totalContribution) + BigInt(contribution)).toString();
    instance.stateData = JSON.stringify(state);
    const message = `行动已记录：贡献 ${contribution}，总进度 ${state.totalContribution}/${definition.targetContribution}，` +
      `${participant.eligible ? "已满足有效参与条件" : `有效行动 ${participant.actionCount}/${definition.minActions}`}，proof=${proof}。`;
    await Promise.all([
      participant.save({ transaction }),
      instance.save({ transaction }),
      MultiplayerWorldAction.create({
        instanceId,
        characterId,
        action,
        requestId,
        contribution: String(contribution),
        proof,
        data: JSON.stringify({ message }),
        createdAt: now,
      }, { transaction }),
    ]);
    return message;
  }

  async status(instanceId: string): Promise<string[]> {
    const instance = await MultiplayerWorldInstance.findByPk(instanceId);
    if (!instance) return ["多人世界事件不存在。"];
    const state = JSON.parse(instance.stateData) as WorldState;
    const participants = await MultiplayerWorldParticipant.findAll({
      where: { instanceId },
      order: [["contribution", "DESC"]],
    });
    return [
      `${state.definition.name} / ${instance.status} / ${state.totalContribution}/${state.definition.targetContribution}`,
      ...participants.map((participant, index) =>
        `#${index + 1} ${participant.characterId} / 贡献 ${participant.contribution} / ` +
        `行动 ${participant.actionCount} / ${participant.eligible ? "有效" : "未达标"}`,
      ),
    ];
  }

  async settle(
    instanceId: string,
    force: boolean,
    transaction: Transaction,
  ): Promise<string> {
    const instance = await MultiplayerWorldInstance.findByPk(instanceId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!instance) throw new CommandError("多人世界事件不存在。", "MULTIPLAYER_INSTANCE_NOT_FOUND");
    if (instance.status !== "ACTIVE") return instance.resultData ?? "多人世界事件已经结算。";
    const state = JSON.parse(instance.stateData) as WorldState;
    const completed = BigInt(state.totalContribution) >= BigInt(state.definition.targetContribution);
    if (!force && !completed && instance.endsAt > new Date()) {
      throw new CommandError("目标尚未达成且事件未到期。", "MULTIPLAYER_NOT_READY");
    }
    const participants = await MultiplayerWorldParticipant.findAll({
      where: { instanceId },
      order: [["characterId", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    let rewarded = 0;
    for (const participant of participants) {
      const eligible = completed && participant.eligible;
      participant.rewardData = JSON.stringify({
        eligible,
        contribution: participant.contribution,
        actionCount: participant.actionCount,
      });
      if (eligible) {
        rewarded += 1;
        await MailMessage.create({
          characterId: participant.characterId,
          subject: `${state.definition.name}结算`,
          body: `有效行动 ${participant.actionCount} 次，贡献 ${participant.contribution}。奖励附件可幂等领取。`,
          rewardsData: JSON.stringify(this.mailRewards(state.definition.rewards)),
          status: "UNREAD",
          claimRequestId: null,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60_000),
          claimedAt: null,
        }, { transaction });
        await this.organizations?.recordTaskEvent(
          participant.characterId,
          "WORLD_EVENT",
          state.definition.id,
          1,
          transaction,
        );
        await this.quests.recordEvent(
          participant.characterId,
          "EVENT",
          state.definition.id,
          participant.actionCount,
          transaction,
        );
      }
    }
    instance.status = completed ? "COMPLETED" : "FAILED";
    instance.settledAt = new Date();
    instance.resultData = `多人世界事件${completed ? "完成" : "失败"}：总贡献 ${state.totalContribution}，` +
      `${participants.length} 人参与，${rewarded} 人通过反挂机条件并获得奖励。`;
    await Promise.all([
      instance.save({ transaction }),
      ...participants.map(participant => participant.save({ transaction })),
    ]);
    return instance.resultData;
  }

  async replay(instanceId: string): Promise<string[]> {
    const actions = await MultiplayerWorldAction.findAll({
      where: { instanceId },
      order: [["createdAt", "ASC"]],
    });
    return actions.length
      ? actions.map(action =>
          `${action.createdAt.toISOString()} / ${action.characterId} / ${action.action} / ` +
          `贡献 ${action.contribution} / proof=${action.proof}`,
        )
      : ["该实例还没有行动记录。"];
  }

  private definition(query: string): Definition | undefined {
    return this.catalog.findWorldBoss(query) ?? this.catalog.findMultiplayerEvent(query);
  }

  private isBoss(definition: Definition): definition is WorldBossDefinition {
    return "enemyId" in definition;
  }

  private mailRewards(reward: QuestRewardDefinition) {
    return {
      currencies: {
        ...(reward.mundane ? { MUNDANE: reward.mundane } : {}),
        ...(reward.spiritStone ? { SPIRIT_STONE: reward.spiritStone } : {}),
      },
      items: reward.items ?? [],
      cultivation: reward.cultivation ?? "0",
    };
  }
}

import { randomUUID } from "node:crypto";
import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import {
  calculateCultivationGain,
  deterministicRoll,
  retreatMinutes,
} from "../../domain/cultivation/CultivationMath.js";
import { BreakthroughInstance } from "../../infrastructure/database/models/BreakthroughInstance.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import { CharacterTechnique } from "../../infrastructure/database/models/CharacterTechnique.js";
import { CharacterMartialArt } from "../../infrastructure/database/models/CharacterMartialArt.js";
import { RetreatInstance } from "../../infrastructure/database/models/RetreatInstance.js";
import { CultivationRecord } from "../../infrastructure/database/models/CultivationRecord.js";
import { ServerHistory } from "../../infrastructure/database/models/ServerHistory.js";
import { CharacterProgress } from "../../infrastructure/database/models/V1Models.js";
import type { QuestService } from "../quest/QuestService.js";
import type { WorldService } from "../world/WorldService.js";
import type { EquipmentService } from "../inventory/EquipmentService.js";
import type { CaveService } from "./CaveService.js";

export class CultivationService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly world: WorldService,
    private readonly quests: QuestService,
    private readonly equipment?: EquipmentService,
    private readonly caves?: CaveService,
  ) {}

  async ensureState(
    characterId: string,
    transaction?: Transaction,
  ): Promise<CharacterCultivation> {
    const [state] = await CharacterCultivation.findOrCreate({
      where: { characterId },
      defaults: {
        characterId,
        realmId: this.catalog.realms[0]!.id,
        stage: 0,
        cultivation: "0",
        mind: 10,
        body: 10,
      },
      transaction,
    });
    return state;
  }

  async status(characterId: string): Promise<string[]> {
    const state = await this.ensureState(characterId);
    const profile = await this.world.ensureProfile(characterId);
    const realm = this.catalog.getRealm(state.realmId);
    const technique = state.activeTechniqueId
      ? this.catalog.findTechnique(state.activeTechniqueId)
      : undefined;
    return [
      `境界：${realm?.name ?? state.realmId}·${realm?.stages[state.stage] ?? state.stage}`,
      `修为：${state.cultivation} / 心境：${state.mind} / 体魄：${state.body}`,
      `主修：${state.primaryPath ?? "未定"} / 功法：${technique?.name ?? "未选择"}`,
      `根骨 ${profile.rootBone}、灵识 ${profile.spiritualAwareness}、悟性 ${profile.comprehension}、气运 ${profile.luck}`,
      `定力 ${profile.willpower}、身法 ${profile.agility}、功德 ${profile.merit}、因果 ${profile.karma}`,
    ];
  }

  async techniques(characterId: string): Promise<string[]> {
    const learned = await CharacterTechnique.findAll({
      where: { characterId },
    });
    const learnedMap = new Map(learned.map((item) => [item.techniqueId, item]));
    return this.catalog.techniques.map((technique) => {
      const record = learnedMap.get(technique.id);
      const kind = technique.kind ?? "PRIMARY";
      const effect = kind === "PRIMARY"
        ? `修炼效率 ×${technique.efficiency.toFixed(2)}`
        : kind === "ACTIVE"
          ? "主动术法（使用 ability 施展）"
          : "被动能力（习得后自动生效）";
      return `${technique.id.padEnd(22)} ${technique.name} [${technique.path}/${kind}] ${record ? `熟练度 ${record.proficiency}` : "未习得"} / ${effect} — ${technique.description}`;
    });
  }

  async martialArts(characterId: string): Promise<string[]> {
    const [state, learnedTechniques, learnedMartialArts] = await Promise.all([
      this.ensureState(characterId),
      CharacterTechnique.findAll({ where: { characterId } }),
      CharacterMartialArt.findAll({ where: { characterId } }),
    ]);
    const currentRealm = this.catalog.getRealm(state.realmId);
    const learnedIds = new Set(
      learnedTechniques.map((technique) => technique.techniqueId),
    );
    const learnedArtMap = new Map(
      learnedMartialArts.map((martialArt) => [
        martialArt.martialArtId,
        martialArt,
      ]),
    );
    return this.catalog.martialArts.map((martialArt) => {
      const requiredRealm = this.catalog.getRealm(martialArt.realmRequired);
      const realmAvailable = Boolean(
        currentRealm &&
          requiredRealm &&
          currentRealm.order >= requiredRealm.order,
      );
      const techniqueAvailable =
        !martialArt.techniqueRequired ||
        learnedIds.has(martialArt.techniqueRequired);
      const prerequisite = martialArt.techniqueRequired
        ? ` / 前置功法：${this.catalog.findTechnique(martialArt.techniqueRequired)?.name ?? martialArt.techniqueRequired}`
        : "";
      const availability = !realmAvailable
        ? `需${requiredRealm?.name ?? martialArt.realmRequired}`
        : techniqueAvailable
          ? "可研习"
          : "前置功法未习得";
      const learned = learnedArtMap.get(martialArt.id);
      const stateText =
        state.activeMartialArtId === martialArt.id
          ? `主武技/熟练度 ${learned?.proficiency ?? 0}`
          : learned
            ? `已习得/熟练度 ${learned.proficiency}`
            : availability;
      return `${martialArt.id.padEnd(22)} ${martialArt.name} [${martialArt.path}] ${stateText} / 每次施展消耗 ${martialArt.energyCost} 灵力 / 威力 ${martialArt.power}${prerequisite} — ${martialArt.description}`;
    });
  }

  async learnMartialArt(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const martialArt = this.catalog.findMartialArt(query);
    if (!martialArt)
      throw new CommandError(
        `未找到武技「${query}」。`,
        "MARTIAL_ART_NOT_FOUND",
      );
    const [state, learnedTechniques] = await Promise.all([
      this.ensureState(characterId, transaction),
      CharacterTechnique.findAll({ where: { characterId }, transaction }),
    ]);
    await state.reload({ transaction, lock: transaction.LOCK.UPDATE });
    const currentRealm = this.catalog.getRealm(state.realmId);
    const requiredRealm = this.catalog.getRealm(martialArt.realmRequired);
    if (!currentRealm || !requiredRealm || currentRealm.order < requiredRealm.order)
      throw new CommandError(
        `境界不足，需要达到${requiredRealm?.name ?? martialArt.realmRequired}。`,
        "REALM_TOO_LOW",
      );
    if (
      martialArt.techniqueRequired &&
      !learnedTechniques.some(
        (record) => record.techniqueId === martialArt.techniqueRequired,
      )
    )
      throw new CommandError(
        `请先习得${this.catalog.findTechnique(martialArt.techniqueRequired)?.name ?? martialArt.techniqueRequired}。`,
        "TECHNIQUE_REQUIRED",
      );
    const [record, created] = await CharacterMartialArt.findOrCreate({
      where: { characterId, martialArtId: martialArt.id },
      defaults: { characterId, martialArtId: martialArt.id, proficiency: 0 },
      transaction,
    });
    record.proficiency = Math.min(10_000, record.proficiency + 10);
    if (!state.activeMartialArtId) state.activeMartialArtId = martialArt.id;
    await Promise.all([
      record.save({ transaction }),
      state.save({ transaction }),
    ]);
    return `${created ? "已习得" : "已研习"}「${martialArt.name}」，熟练度 ${record.proficiency}${state.activeMartialArtId === martialArt.id ? "，当前为主武技" : ""}。`;
  }

  async setMartialArt(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const martialArt = this.catalog.findMartialArt(query);
    if (!martialArt)
      throw new CommandError(
        `未找到武技「${query}」。`,
        "MARTIAL_ART_NOT_FOUND",
      );
    const learned = await CharacterMartialArt.findOne({
      where: { characterId, martialArtId: martialArt.id },
      transaction,
    });
    if (!learned)
      throw new CommandError("尚未习得该武技。", "MARTIAL_ART_NOT_LEARNED");
    const state = await this.ensureState(characterId, transaction);
    await state.reload({ transaction, lock: transaction.LOCK.UPDATE });
    state.activeMartialArtId = martialArt.id;
    await state.save({ transaction });
    return `已将「${martialArt.name}」设为主武技；战斗中会按 ${martialArt.energyCost} 灵力/次施展。`;
  }

  async practice(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const technique = this.catalog.findTechnique(query);
    if (!technique)
      throw new CommandError(`未找到功法「${query}」。`, "TECHNIQUE_NOT_FOUND");
    const state = await this.ensureState(characterId, transaction);
    await state.reload({ transaction, lock: transaction.LOCK.UPDATE });
    const currentRealm = this.catalog.getRealm(state.realmId);
    const required = this.catalog.getRealm(technique.realmRequired);
    if (!currentRealm || !required || currentRealm.order < required.order) {
      throw new CommandError(
        `境界不足，需要达到${required?.name ?? technique.realmRequired}。`,
        "REALM_TOO_LOW",
      );
    }
    const [record] = await CharacterTechnique.findOrCreate({
      where: { characterId, techniqueId: technique.id },
      defaults: { characterId, techniqueId: technique.id, proficiency: 0 },
      transaction,
    });
    record.proficiency = Math.min(10_000, record.proficiency + 10);
    if ((technique.kind ?? "PRIMARY") === "PRIMARY") {
      state.activeTechniqueId = technique.id;
      state.primaryPath ??= technique.path;
    }
    await Promise.all([
      record.save({ transaction }),
      state.save({ transaction }),
    ]);
    await this.quests.recordEvent(
      characterId,
      "PRACTICE",
      technique.id,
      1,
      transaction,
    );
    const kind = technique.kind ?? "PRIMARY";
    return `已研习「${technique.name}」，熟练度提升至 ${record.proficiency}${kind === "PRIMARY" ? "，并设为当前主修功法" : kind === "ACTIVE" ? "，可使用 ability use 施展" : "，被动战斗加成已生效"}。`;
  }

  async meditate(
    characterId: string,
    minutes: number,
    transaction: Transaction,
  ): Promise<string> {
    if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 30) {
      throw new CommandError("吐纳时长必须为 1–30 分钟。", "INVALID_DURATION");
    }
    const [state, profile, room, character] = await Promise.all([
      this.ensureState(characterId, transaction),
      this.world.ensureProfile(characterId, transaction),
      this.world.currentRoom(characterId, transaction),
      Character.findByPk(characterId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      }),
    ]);
    if (!character)
      throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    await state.reload({ transaction, lock: transaction.LOCK.UPDATE });
    const technique = state.activeTechniqueId
      ? this.catalog.findTechnique(state.activeTechniqueId)
      : undefined;
    if (!technique)
      throw new CommandError(
        "请先使用 practice <功法> 选择功法。",
        "TECHNIQUE_REQUIRED",
      );
    const energyCost = Math.ceil(minutes / 5);
    if (character.energy < energyCost)
      throw new CommandError(`体力不足，需要 ${energyCost} 点。`, "ENERGY_LOW");
    const baseGain = calculateCultivationGain({
      minutes,
      efficiency: technique.efficiency,
      aura: room.aura,
      comprehension: profile.comprehension,
      spiritualAwareness: profile.spiritualAwareness,
    });
    const [equipmentBonuses, caveEfficiencyBps] = await Promise.all([
      this.equipment?.bonuses(characterId, transaction),
      this.caves?.cultivationEfficiencyBps(characterId, transaction),
    ]);
    const equipmentEfficiencyBps =
      equipmentBonuses?.cultivationEfficiencyBps ?? 0;
    const totalEfficiencyBps =
      equipmentEfficiencyBps + (caveEfficiencyBps ?? 0);
    const gain =
      (baseGain * BigInt(10_000 + totalEfficiencyBps)) / 10_000n;
    character.energy -= energyCost;
    state.cultivation = (BigInt(state.cultivation) + gain).toString();
    const attributeGain = Math.floor(minutes / 10);
    if (technique.path === "MAGIC") state.mind += attributeGain;
    if (technique.path === "BODY") state.body += attributeGain;
    if (technique.path === "SWORD") {
      const balancedGain = Math.floor(minutes / 20);
      state.mind += balancedGain;
      state.body += balancedGain;
    }
    await Promise.all([
      character.save({ transaction }),
      state.save({ transaction }),
      CultivationRecord.create(
        {
          characterId,
          type: "MEDITATION",
          techniqueId: technique.id,
          minutes,
          cultivationGain: gain.toString(),
          contextData: JSON.stringify({
            roomId: room.id,
            aura: room.aura,
            equipmentEfficiencyBps,
            caveEfficiencyBps: caveEfficiencyBps ?? 0,
          }),
        },
        { transaction },
      ),
    ]);
    await this.quests.recordEvent(
      characterId,
      "MEDITATE",
      undefined,
      minutes,
      transaction,
    );
    return `吐纳 ${minutes} 分钟，获得 ${gain} 点修为，消耗 ${energyCost} 点体力。`;
  }

  async prepareBreakthrough(
    characterId: string,
    transaction: Transaction,
  ): Promise<string> {
    const state = await this.ensureState(characterId, transaction);
    await state.reload({ transaction, lock: transaction.LOCK.UPDATE });
    const current = this.catalog.getRealm(state.realmId);
    const next = this.catalog.nextRealm(state.realmId);
    if (!current || !next || !current.breakthrough)
      throw new CommandError("当前境界没有可用的突破节点。", "NO_NEXT_REALM");
    const requirement = current.breakthrough;
    const event = this.catalog.findBreakthroughEvent(current.id, next.id);
    if (
      BigInt(state.cultivation) < BigInt(requirement.cultivation) ||
      state.mind < requirement.mind ||
      state.body < requirement.body
    ) {
      throw new CommandError(
        `突破条件不足：修为 ${requirement.cultivation}、心境 ${requirement.mind}、体魄 ${requirement.body}。`,
        "BREAKTHROUGH_REQUIREMENTS",
      );
    }
    const existing = await BreakthroughInstance.findOne({
      where: { characterId, status: "PREPARED" },
      transaction,
    });
    if (existing)
      throw new CommandError("已有待执行的突破准备。", "BREAKTHROUGH_EXISTS");
    const seed = randomUUID();
    const chance = Math.max(
      0.05,
      Math.min(
        0.95,
        0.65 +
          (state.mind - requirement.mind + state.body - requirement.body) /
            200 +
          (event?.chanceModifier ?? 0),
      ),
    );
    await BreakthroughInstance.create(
      {
        characterId,
        fromRealmId: current.id,
        toRealmId: next.id,
        seed,
        status: "PREPARED",
        snapshotData: JSON.stringify({
          cultivation: state.cultivation,
          mind: state.mind,
          body: state.body,
          chance,
          eventId: event?.id ?? null,
        }),
        outcomeData: null,
        resolvedAt: null,
      },
      { transaction },
    );
    return `突破准备完成：${current.name} → ${next.name}，成功率 ${(chance * 100).toFixed(0)}%。输入 breakthrough start 执行。`;
  }

  async startBreakthrough(
    characterId: string,
    transaction: Transaction,
  ): Promise<string> {
    const instance = await BreakthroughInstance.findOne({
      where: { characterId, status: "PREPARED" },
      order: [["createdAt", "DESC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!instance)
      throw new CommandError("没有准备中的突破。", "BREAKTHROUGH_NOT_PREPARED");
    const state = await this.ensureState(characterId, transaction);
    await state.reload({ transaction, lock: transaction.LOCK.UPDATE });
    if (state.realmId !== instance.fromRealmId)
      throw new CommandError(
        "角色境界与突破快照不一致。",
        "BREAKTHROUGH_STALE",
      );
    const snapshot = JSON.parse(instance.snapshotData) as { chance: number };
    const roll = deterministicRoll(instance.seed);
    const succeeded = roll < snapshot.chance;
    if (succeeded) {
      state.realmId = instance.toRealmId;
      state.stage = 0;
      state.mind += 2;
      state.body += 2;
      await ServerHistory.findOrCreate({
        where: {
          eventType: "FIRST_BREAKTHROUGH",
          referenceId: instance.toRealmId,
        },
        defaults: {
          eventType: "FIRST_BREAKTHROUGH",
          actorCharacterId: characterId,
          referenceId: instance.toRealmId,
          summary: `首位修士突破至${this.catalog.getRealm(instance.toRealmId)?.name ?? instance.toRealmId}。`,
          metadata: null,
        },
        transaction,
      });
    } else {
      state.cultivation = ((BigInt(state.cultivation) * 9n) / 10n).toString();
      const [progress] = await CharacterProgress.findOrCreate({
        where: { characterId },
        defaults: {
          characterId,
          tutorialStep: 0,
          hunger: 100,
          spiritualPower: 100,
          daoheartData: "{}",
          statusEffectsData: "[]",
          cooldownsData: "{}",
          professionsData: "{}",
          achievementsData: "[]",
          lastRecoveredAt: new Date(),
        },
        transaction,
      });
      const effects = JSON.parse(progress.statusEffectsData) as Array<
        Record<string, unknown>
      >;
      effects.push({
        id: roll > 0.9 ? "inner_demon" : "meridian_injury",
        source: instance.id,
        expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
      });
      progress.statusEffectsData = JSON.stringify(effects);
      await progress.save({ transaction });
    }
    instance.status = succeeded ? "SUCCEEDED" : "FAILED";
    instance.outcomeData = JSON.stringify({ roll, chance: snapshot.chance });
    instance.resolvedAt = new Date();
    await Promise.all([
      state.save({ transaction }),
      instance.save({ transaction }),
    ]);
    const target =
      this.catalog.getRealm(instance.toRealmId)?.name ?? instance.toRealmId;
    const event = this.catalog.findBreakthroughEvent(
      instance.fromRealmId,
      instance.toRealmId,
    );
    return succeeded
      ? (event?.successText ?? `突破成功，踏入${target}！`)
      : `${event?.failureText ?? "突破失败"}，损失了 10% 修为；快照和结果已留档。`;
  }

  async startRetreat(
    characterId: string,
    transaction: Transaction,
  ): Promise<string> {
    const state = await this.ensureState(characterId, transaction);
    if (!state.activeTechniqueId)
      throw new CommandError("请先选择主修功法。", "TECHNIQUE_REQUIRED");
    const active = await RetreatInstance.findOne({
      where: { characterId, status: "ACTIVE" },
      transaction,
    });
    if (active) throw new CommandError("已经在闭关中。", "RETREAT_ACTIVE");
    await RetreatInstance.create(
      {
        characterId,
        techniqueId: state.activeTechniqueId,
        status: "ACTIVE",
        startedAt: new Date(),
        stoppedAt: null,
        settledCultivation: "0",
      },
      { transaction },
    );
    return "已开始闭关，收益最多累计 8 小时。闭关期间只能查询状态或结束闭关。";
  }

  async retreatStatus(characterId: string): Promise<string> {
    const active = await RetreatInstance.findOne({
      where: { characterId, status: "ACTIVE" },
    });
    if (!active) return "当前没有进行中的闭关。";
    const minutes = retreatMinutes(active.startedAt, new Date());
    return `闭关中：已累计 ${minutes} 分钟（上限 480 分钟），功法 ${this.catalog.findTechnique(active.techniqueId)?.name ?? active.techniqueId}。`;
  }

  async stopRetreat(
    characterId: string,
    transaction: Transaction,
  ): Promise<string> {
    const active = await RetreatInstance.findOne({
      where: { characterId, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!active)
      throw new CommandError("当前没有进行中的闭关。", "RETREAT_NOT_ACTIVE");
    const [state, profile, room] = await Promise.all([
      this.ensureState(characterId, transaction),
      this.world.ensureProfile(characterId, transaction),
      this.world.currentRoom(characterId, transaction),
    ]);
    await state.reload({ transaction, lock: transaction.LOCK.UPDATE });
    const stoppedAt = new Date();
    const minutes = retreatMinutes(active.startedAt, stoppedAt);
    const technique = this.catalog.findTechnique(active.techniqueId);
    const baseGain =
      minutes === 0
        ? 0n
        : calculateCultivationGain({
            minutes,
            efficiency: (technique?.efficiency ?? 1) * 0.75,
            aura: room.aura,
            comprehension: profile.comprehension,
            spiritualAwareness: profile.spiritualAwareness,
          });
    const [equipmentBonuses, caveEfficiencyBps] = await Promise.all([
      this.equipment?.bonuses(characterId, transaction),
      this.caves?.cultivationEfficiencyBps(characterId, transaction),
    ]);
    const equipmentEfficiencyBps =
      equipmentBonuses?.cultivationEfficiencyBps ?? 0;
    const totalEfficiencyBps =
      equipmentEfficiencyBps + (caveEfficiencyBps ?? 0);
    const gain =
      (baseGain * BigInt(10_000 + totalEfficiencyBps)) / 10_000n;
    state.cultivation = (BigInt(state.cultivation) + gain).toString();
    active.status = "COMPLETED";
    active.stoppedAt = stoppedAt;
    active.settledCultivation = gain.toString();
    await Promise.all([
      state.save({ transaction }),
      active.save({ transaction }),
      CultivationRecord.create(
        {
          characterId,
          type: "RETREAT",
          techniqueId: active.techniqueId,
          minutes,
          cultivationGain: gain.toString(),
          contextData: JSON.stringify({
            roomId: room.id,
            aura: room.aura,
            retreatId: active.id,
            equipmentEfficiencyBps,
            caveEfficiencyBps: caveEfficiencyBps ?? 0,
          }),
        },
        { transaction },
      ),
    ]);
    return `结束闭关，共结算 ${minutes} 分钟，获得 ${gain} 点修为。`;
  }
}

import { createHash } from "node:crypto";
import {
  Op,
  QueryTypes,
  UniqueConstraintError,
  type Transaction,
} from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  ItemDefinitionData,
  QuestDefinition,
  QuestEventType,
  QuestScheduleDefinition,
  SeasonDefinition,
} from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import {
  resolveQuestPeriod,
  type QuestPeriodWindow,
} from "../../domain/quest/QuestPeriodPolicy.js";
import {
  parseQuestDefinitionSnapshot,
  parseQuestSubmissionResult,
  QuestSnapshotError,
  serializeQuestDefinitionSnapshot,
  serializeQuestSubmissionResult,
  type QuestDefinitionSnapshot,
} from "../../domain/quest/QuestSnapshot.js";
import type { DatabaseClock } from "../../infrastructure/database/DatabaseClock.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import {
  QuestInstance,
  type QuestStatus,
} from "../../infrastructure/database/models/QuestInstance.js";
import { QuestPeriod } from "../../infrastructure/database/models/QuestPeriod.js";
import {
  SeasonRuntimeState,
  SeasonSwitchRecord,
} from "../../infrastructure/database/models/V15Models.js";
import type { LedgerService } from "../economy/LedgerService.js";
import type { InventoryService } from "../inventory/InventoryService.js";

const SEASON_RUNTIME_ID = "primary";
const ACTIVE_STATUSES: QuestStatus[] = ["ACTIVE", "READY"];
type Progress = Record<string, number>;

export interface QuestPeriodView {
  kind: QuestScheduleDefinition["period"];
  periodKey: string;
  label: string;
  startsAt: string;
  endsAt: string;
  refreshAt: string | null;
  timezone: string;
  seasonId?: string;
  availability: "OPEN" | "UPCOMING" | "CLOSED";
}

export interface QuestHistorySummaryView {
  completedPeriods: number;
  previous?: {
    periodKey: string;
    label: string;
    status: "COMPLETED" | "EXPIRED" | "ABANDONED";
    completedAt: string | null;
  };
}

export interface QuestView {
  id: string;
  title: string;
  category: string;
  description: string;
  startRoom?: string;
  startRoomName?: string;
  status: string;
  steps: Array<{ id: string; text: string; current: number; required: number; complete: boolean }>;
  rewards: unknown;
  period?: QuestPeriodView;
  history?: QuestHistorySummaryView;
}

export interface QuestListView {
  serverNow: string;
  timeZone: string;
  quests: QuestView[];
}

interface SeasonRuntimeView {
  currentSeasonId: string | null;
  settled: boolean;
}

interface CurrentSelection {
  periodKey: string;
  period: QuestPeriod | null;
  instance: QuestInstance | null;
  open: boolean;
  window?: QuestPeriodWindow;
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}

function progressOf(instance: QuestInstance | undefined): Progress {
  if (!instance) return {};
  try {
    const parsed = JSON.parse(instance.progressData) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([, value]) =>
        Number.isSafeInteger(value) && Number(value) >= 0),
    ) as Progress;
  } catch {
    return {};
  }
}

function periodLabel(
  schedule: QuestScheduleDefinition,
  window: QuestPeriodWindow,
  season?: SeasonDefinition,
): string {
  if (schedule.period === "SEASONAL") return season?.name ?? window.periodKey;
  const localDate = new Intl.DateTimeFormat("zh-CN", {
    timeZone: schedule.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(window.startsAt);
  return schedule.period === "DAILY" ? `${localDate} 日常` : `${localDate} 起周常`;
}

function displayedStatus(
  status: QuestStatus | undefined,
  availability: QuestPeriodView["availability"] | undefined,
): string {
  if (status && ACTIVE_STATUSES.includes(status) && availability && availability !== "OPEN") {
    return "EXPIRED";
  }
  if (!status && availability === "UPCOMING") return "UPCOMING";
  if (!status && availability === "CLOSED") return "UNAVAILABLE";
  return status ?? "AVAILABLE";
}

function localTimestamp(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

export function renderQuestList(quests: readonly QuestView[]): string[] {
  return quests.flatMap(quest => {
    const summary = `${quest.id.padEnd(20)} [${quest.status}] ${quest.title} — ${quest.description}`;
    const period = quest.period ? [
      `  本期 ${quest.period.periodKey}：${quest.period.label}；` +
      `起 ${localTimestamp(quest.period.startsAt, quest.period.timezone)}；` +
      `截止 ${localTimestamp(quest.period.endsAt, quest.period.timezone)}；` +
      (quest.period.availability === "OPEN" && quest.period.refreshAt
        ? `下次刷新 ${localTimestamp(quest.period.refreshAt, quest.period.timezone)}`
        : quest.period.availability === "OPEN"
          ? "随赛季结算关闭"
          : "当前不可接取") +
      `（${quest.period.timezone}）`,
    ] : [];
    const history = quest.history
      ? [`  历史：累计完成 ${quest.history.completedPeriods} 期${quest.history.previous ? `；上一记录 ${quest.history.previous.status}` : ""}`]
      : [];
    if (!["ACTIVE", "READY"].includes(quest.status)) return [summary, ...period, ...history];
    return [
      summary,
      ...period,
      ...quest.steps.map(step =>
        `  ${step.complete ? "[x]" : "[ ]"} ${step.text}（${step.current}/${step.required}）`,
      ),
      ...history,
    ];
  });
}

export class QuestService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly ledger: LedgerService,
    private readonly inventory: InventoryService,
    private readonly clock: DatabaseClock,
    private readonly defaultTimeZone: string,
  ) {}

  async list(characterId: string): Promise<string[]> {
    return renderQuestList((await this.view(characterId)).quests);
  }

  async hasCompletedEver(
    characterId: string,
    questId: string,
    transaction?: Transaction,
  ): Promise<boolean> {
    const quest = this.catalog.findQuest(questId);
    if (!quest) return false;
    return Boolean(await QuestInstance.findOne({
      where: { characterId, questId: quest.id, status: "COMPLETED" },
      transaction,
    }));
  }

  async view(characterId: string): Promise<QuestListView> {
    const now = await this.clock.now();
    const runtime = await this.seasonRuntime();
    const currentKeys = new Map<string, string>();
    for (const quest of this.catalog.quests) {
      if (quest.schedule) currentKeys.set(quest.id, this.resolveWindow(quest, now).periodKey);
    }
    const currentSelectors = this.catalog.quests.map(quest => ({
      questId: quest.id,
      periodKey: quest.schedule
        ? { [Op.in]: [currentKeys.get(quest.id)!, "LEGACY"] }
        : { [Op.in]: ["ONCE", "LEGACY"] },
    }));
    const scheduledQuests = this.catalog.quests.filter(quest => quest.schedule);
    const [currentInstances, recentPages, completedRows] = await Promise.all([
      QuestInstance.findAll({
        where: { characterId, [Op.or]: currentSelectors },
        order: [["acceptedAt", "DESC"], ["id", "DESC"]],
      }),
      Promise.all(scheduledQuests.map(quest => QuestInstance.findAll({
        where: {
          characterId,
          questId: quest.id,
          status: { [Op.in]: ["COMPLETED", "EXPIRED", "ABANDONED"] },
        },
        order: [["acceptedAt", "DESC"], ["id", "DESC"]],
        limit: 2,
      }))),
      QuestInstance.sequelize!.query<{ questId: string; completedPeriods: string | number }>(
        `SELECT quest_id AS questId, COUNT(*) AS completedPeriods
           FROM quest_instances
          WHERE character_id = :characterId AND status = 'COMPLETED'
          GROUP BY quest_id`,
        { type: QueryTypes.SELECT, replacements: { characterId } },
      ),
    ]);
    const instances = [...currentInstances];
    const instanceIds = new Set(instances.map(instance => instance.id));
    for (const instance of recentPages.flat()) {
      if (!instanceIds.has(instance.id)) {
        instances.push(instance);
        instanceIds.add(instance.id);
      }
    }
    instances.sort((left, right) =>
      right.acceptedAt.getTime() - left.acceptedAt.getTime() ||
      right.id.localeCompare(left.id));
    const completedByQuest = new Map(
      completedRows.map(row => [row.questId, Number(row.completedPeriods)]),
    );
    const periodIds = [...new Set(instances.flatMap(instance =>
      instance.periodId ? [instance.periodId] : []))];
    const periodSelectors: Array<Record<string | symbol, unknown>> = [
      ...[...currentKeys].map(([questId, periodKey]) => ({ questId, periodKey })),
      ...(periodIds.length ? [{ id: { [Op.in]: periodIds } }] : []),
    ];
    const periods = periodSelectors.length
      ? await QuestPeriod.findAll({ where: { [Op.or]: periodSelectors } })
      : [];
    const instancesByQuest = new Map<string, QuestInstance[]>();
    for (const instance of instances) {
      const values = instancesByQuest.get(instance.questId) ?? [];
      values.push(instance);
      instancesByQuest.set(instance.questId, values);
    }
    const periodById = new Map(periods.map(period => [period.id, period]));
    const periodByQuestKey = new Map(
      periods.map(period => [`${period.questId}:${period.periodKey}`, period]),
    );

    const quests = this.catalog.quests.map(quest => {
      const history = instancesByQuest.get(quest.id) ?? [];
      let instance: QuestInstance | undefined;
      let periodView: QuestPeriodView | undefined;
      let displayDefinition = quest;
      let periodDefinitionData: string | undefined;
      if (quest.schedule) {
        const season = quest.schedule.seasonId
          ? this.catalog.findSeason(quest.schedule.seasonId)
          : undefined;
        const window = resolveQuestPeriod(quest.id, quest.schedule, now, season);
        const storedPeriod = periodByQuestKey.get(`${quest.id}:${window.periodKey}`);
        periodDefinitionData = storedPeriod?.definitionData;
        instance = history.find(candidate => candidate.periodKey === window.periodKey);
        if (!instance) {
          instance = history.find(candidate =>
            candidate.periodKey === "LEGACY" &&
            this.legacyPeriodKey(candidate, quest) === window.periodKey);
        }
        const seasonOpen = !quest.schedule.seasonId ||
          (runtime.currentSeasonId === quest.schedule.seasonId && !runtime.settled);
        const startsAt = storedPeriod?.startsAt ?? window.startsAt;
        const endsAt = storedPeriod?.endsAt ?? window.endsAt;
        const windowOpen = storedPeriod
          ? now >= storedPeriod.startsAt && now < storedPeriod.endsAt
          : window.active;
        const availability: QuestPeriodView["availability"] =
          seasonOpen && windowOpen && storedPeriod?.status !== "CLOSED"
            ? "OPEN"
            : now.getTime() < startsAt.getTime()
              ? "UPCOMING"
              : "CLOSED";
        periodView = {
          kind: quest.schedule.period,
          periodKey: window.periodKey,
          label: periodLabel(quest.schedule, window, season),
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          refreshAt: quest.schedule.period === "SEASONAL" ? null : endsAt.toISOString(),
          timezone: storedPeriod?.timezone ?? quest.schedule.timezone,
          ...(quest.schedule.seasonId ? { seasonId: quest.schedule.seasonId } : {}),
          availability,
        };
      } else {
        instance = history.find(candidate => ["ONCE", "LEGACY"].includes(candidate.periodKey));
      }
      if (instance?.definitionData ?? periodDefinitionData) {
        displayDefinition = this.parseDefinition(
          instance?.definitionData ?? periodDefinitionData!,
        ).definition;
      }
      const progress = progressOf(instance);
      const previous = quest.schedule
        ? history.find(candidate => candidate !== instance &&
          ["COMPLETED", "EXPIRED", "ABANDONED"].includes(candidate.status))
        : undefined;
      const previousPeriod = previous?.periodId ? periodById.get(previous.periodId) : undefined;
      return {
        id: displayDefinition.id,
        title: displayDefinition.title,
        category: displayDefinition.category,
        description: displayDefinition.description,
        ...(displayDefinition.startRoom ? {
          startRoom: displayDefinition.startRoom,
          startRoomName: this.catalog.getRoom(displayDefinition.startRoom)?.name ?? displayDefinition.startRoom,
        } : {}),
        status: displayedStatus(instance?.status, periodView?.availability),
        steps: displayDefinition.steps.map(step => ({
          id: step.id,
          text: step.text,
          current: progress[step.id] ?? 0,
          required: step.amount,
          complete: (progress[step.id] ?? 0) >= step.amount,
        })),
        rewards: displayDefinition.rewards,
        ...(periodView ? {
          period: periodView,
          history: {
            completedPeriods: completedByQuest.get(quest.id) ?? 0,
            ...(previous && ["COMPLETED", "EXPIRED", "ABANDONED"].includes(previous.status) ? {
              previous: {
                periodKey: previous.periodKey,
                label: previousPeriod
                  ? `${previousPeriod.startsAt.toISOString()} — ${previousPeriod.endsAt.toISOString()}`
                  : previous.periodKey,
                status: previous.status as "COMPLETED" | "EXPIRED" | "ABANDONED",
                completedAt: previous.completedAt?.toISOString() ?? null,
              },
            } : {}),
          },
        } : {}),
      } satisfies QuestView;
    });
    return { serverNow: now.toISOString(), timeZone: this.defaultTimeZone, quests };
  }

  async accept(
    characterId: string,
    query: string,
    roomId: string,
    transaction: Transaction,
  ): Promise<string> {
    const quest = this.requireQuest(query);
    const now = await this.clock.now(transaction);
    await this.lockSeasonForQuest(quest, transaction);
    await this.reconcileCharacterExpired(characterId, now, transaction);
    await this.adoptLegacy(characterId, quest, now, transaction);
    const selection = await this.currentSelection(characterId, quest, now, transaction, true);
    if (!selection.open) {
      throw new CommandError("该周期任务当前未开放。", "QUEST_PERIOD_CLOSED");
    }
    const snapshotData = selection.period?.definitionData ?? this.snapshot(quest);
    const definition = this.parseDefinition(snapshotData).definition;
    if (definition.startRoom && definition.startRoom !== roomId) {
      const room = this.catalog.getRoom(definition.startRoom);
      throw new CommandError(
        `请前往「${room?.name ?? definition.startRoom}」接取该任务。`,
        "QUEST_WRONG_ROOM",
      );
    }
    const existing = selection.instance;
    if (existing && existing.status !== "ABANDONED") {
      throw new CommandError("该任务在本期已经接取或完成。", "QUEST_ALREADY_ACCEPTED");
    }
    const progress = Object.fromEntries(definition.steps.map(step => [step.id, 0]));
    if (existing) {
      existing.status = "ACTIVE";
      existing.progressData = JSON.stringify(progress);
      existing.acceptedAt = now;
      existing.completedAt = null;
      existing.expiredAt = null;
      existing.expiredByOperationId = null;
      existing.statusBeforeExpiry = null;
      existing.restoredAt = null;
      existing.definitionData = snapshotData;
      existing.seed = selection.period?.seed ?? existing.seed ?? this.onceSeed(quest.id);
      await existing.save({ transaction });
    } else {
      try {
        await QuestInstance.create({
          characterId,
          questId: quest.id,
          periodId: selection.period?.id ?? null,
          periodKey: selection.periodKey,
          seed: selection.period?.seed ?? this.onceSeed(quest.id),
          status: "ACTIVE",
          progressData: JSON.stringify(progress),
          definitionData: snapshotData,
          resultData: null,
          submitRequestId: null,
          submitAttempts: 0,
          acceptedAt: now,
          completedAt: null,
          expiredAt: null,
          expiredByOperationId: null,
          statusBeforeExpiry: null,
          restoredAt: null,
        }, { transaction });
      } catch (error) {
        if (error instanceof UniqueConstraintError) {
          throw new CommandError("该任务在本期已经接取或完成。", "QUEST_ALREADY_ACCEPTED");
        }
        throw error;
      }
    }
    return `已接取任务「${definition.title}」${quest.schedule ? `（${selection.periodKey}）` : ""}。`;
  }

  async abandon(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const quest = this.requireQuest(query);
    const now = await this.clock.now(transaction);
    await this.lockSeasonForQuest(quest, transaction);
    await this.reconcileCharacterExpired(characterId, now, transaction);
    await this.adoptLegacy(characterId, quest, now, transaction);
    const selection = await this.currentSelection(characterId, quest, now, transaction, false);
    const instance = selection.instance;
    if (!instance || !ACTIVE_STATUSES.includes(instance.status)) {
      throw new CommandError("该任务当前无法放弃。", "QUEST_NOT_ACTIVE");
    }
    instance.status = "ABANDONED";
    await instance.save({ transaction });
    return `已放弃任务「${this.definitionFor(instance).definition.title}」。`;
  }

  async recordEvent(
    characterId: string,
    type: QuestEventType,
    target: string | undefined,
    amount: number,
    transaction: Transaction,
  ): Promise<void> {
    const now = await this.clock.now(transaction);
    await this.reconcileCharacterExpired(characterId, now, transaction);
    await this.adoptAllLegacy(characterId, now, transaction);
    const observed = await QuestInstance.findAll({
      where: {
        characterId,
        status: "ACTIVE",
        periodKey: { [Op.notLike]: "LEGACY%" },
      },
      attributes: ["periodId"],
      transaction,
    });
    const periodIds = [...new Set(observed.flatMap(instance =>
      instance.periodId ? [instance.periodId] : []))];
    const periods = periodIds.length
      ? await QuestPeriod.findAll({
          where: { id: { [Op.in]: periodIds } },
          order: [["questId", "ASC"], ["periodKey", "ASC"]],
          transaction,
          lock: transaction.LOCK.UPDATE,
        })
      : [];
    const periodById = new Map(periods.map(period => [period.id, period]));
    const runtime = await this.seasonRuntime(transaction);
    const instances = await QuestInstance.findAll({
      where: {
        characterId,
        status: "ACTIVE",
        periodKey: { [Op.notLike]: "LEGACY%" },
        [Op.or]: [
          { periodId: null },
          ...(periodIds.length ? [{ periodId: { [Op.in]: periodIds } }] : []),
        ],
      },
      order: [["questId", "ASC"], ["periodKey", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    for (const instance of instances) {
      if (instance.periodId) {
        const period = periodById.get(instance.periodId);
        if (
          !period ||
          period.status !== "OPEN" ||
          now < period.startsAt ||
          now >= period.endsAt ||
          (period.seasonId && period.seasonId !== runtime.currentSeasonId) ||
          (period.seasonId && runtime.settled)
        ) continue;
      }
      const definition = this.definitionFor(instance).definition;
      const progress = progressOf(instance);
      for (const step of definition.steps) {
        if (step.type === type && (!step.target || step.target === target)) {
          progress[step.id] = Math.min(step.amount, (progress[step.id] ?? 0) + amount);
        }
      }
      instance.progressData = JSON.stringify(progress);
      if (definition.steps.every(step => (progress[step.id] ?? 0) >= step.amount)) {
        instance.status = "READY";
      }
      await instance.save({ transaction });
    }
  }

  async submit(
    characterId: string,
    query: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const replay = await QuestInstance.findOne({
      where: { submitRequestId: requestId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (replay) {
      const snapshot = this.definitionFor(replay);
      if (
        replay.characterId !== characterId ||
        ![snapshot.definition.id, snapshot.definition.title].map(normalize).includes(normalize(query))
      ) {
        throw new CommandError("requestId 已用于不同的任务提交。", "IDEMPOTENCY_CONFLICT");
      }
      replay.submitAttempts += 1;
      await replay.save({ transaction });
      return this.resultFor(replay);
    }

    const quest = this.requireQuest(query);
    const now = await this.clock.now(transaction);
    await this.lockSeasonForQuest(quest, transaction);
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const cultivation = await CharacterCultivation.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character || !cultivation) {
      throw new CommandError("角色状态不存在。", "CHARACTER_NOT_FOUND");
    }
    await this.reconcileCharacterExpired(characterId, now, transaction);
    await this.adoptLegacy(characterId, quest, now, transaction);
    const selection = await this.currentSelection(characterId, quest, now, transaction, false);
    const instance = selection.instance;
    if (instance?.status === "COMPLETED") {
      return instance.resultData
        ? this.resultFor(instance)
        : `任务「${this.definitionFor(instance).definition.title}」已经提交，奖励不会重复发放。`;
    }
    if (!instance || instance.status !== "READY" || !selection.open) {
      throw new CommandError("任务尚未完成或本期已经关闭，不能提交。", "QUEST_NOT_READY");
    }
    const snapshot = this.definitionFor(instance);
    const definition = snapshot.definition;
    const ledgerTransactionIds: string[] = [];
    try {
      instance.submitRequestId = requestId;
      instance.submitAttempts += 1;
      for (const [currency, amount] of [
        ["MUNDANE", definition.rewards.mundane],
        ["SPIRIT_STONE", definition.rewards.spiritStone],
      ] as const) {
        if (!amount || BigInt(amount) === 0n) continue;
        const player = await this.ledger.getCharacterWallet(characterId, currency, transaction);
        const system = await this.ledger.getSystemWallet(currency, transaction);
        if (!player) throw new CommandError("角色钱包不存在。", "WALLET_NOT_FOUND");
        const transfer = await this.ledger.transfer({
          fromAccountId: system.id,
          toAccountId: player.id,
          currency,
          amount: BigInt(amount),
          reason: "QUEST_REWARD",
          requestId: this.rewardRequestId(instance.id, currency),
          metadata: { characterId, questId: definition.id, questInstanceId: instance.id, periodKey: instance.periodKey },
        }, transaction);
        ledgerTransactionIds.push(transfer.transactionId);
      }
      const rewardItems = new Map(snapshot.rewardItems.map(item => [item.id, item]));
      for (const reward of definition.rewards.items ?? []) {
        const item = rewardItems.get(reward.itemId);
        if (!item) throw new CommandError("任务奖励物品快照损坏。", "QUEST_DEFINITION_SNAPSHOT_INVALID");
        if (item.unique) {
          for (let count = 0; count < reward.quantity; count += 1) {
            await this.inventory.addUnique(characterId, item, transaction, {
              source: "QUEST_REWARD",
              questInstanceId: instance.id,
            }, now);
          }
        } else {
          this.inventory.add(character, item, reward.quantity);
        }
      }
      cultivation.cultivation = (
        BigInt(cultivation.cultivation) + BigInt(definition.rewards.cultivation ?? "0")
      ).toString();
      const message = `任务「${definition.title}」已提交，奖励已发放。`;
      instance.status = "COMPLETED";
      instance.completedAt = now;
      instance.resultData = serializeQuestSubmissionResult({
        version: 1,
        questId: definition.id,
        instanceId: instance.id,
        message,
        submittedAt: now.toISOString(),
        ledgerTransactionIds,
      });
      await Promise.all([
        character.save({ transaction }),
        cultivation.save({ transaction }),
        instance.save({ transaction }),
      ]);
      return message;
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        throw new CommandError("requestId 已用于不同的任务提交。", "IDEMPOTENCY_CONFLICT");
      }
      throw error;
    }
  }

  /** 与赛季切换/结算共享调用方事务，关闭该赛季所有已创建周期。 */
  async closeSeasonPeriods(
    seasonId: string,
    operationId: string,
    now: Date,
    transaction: Transaction,
  ): Promise<number> {
    const periods = await QuestPeriod.findAll({
      where: { seasonId, status: "OPEN" },
      order: [["questId", "ASC"], ["periodKey", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    let expired = 0;
    for (const period of periods) {
      period.status = "CLOSED";
      period.closedAt = now;
      period.closedByOperationId = operationId;
      expired += await this.expireInstances(period.id, operationId, now, transaction);
      await period.save({ transaction });
    }
    return expired;
  }

  /** 只恢复被指定原操作关闭且仍处于时间窗口内的实例，完成记录永不回退。 */
  async restoreSeasonPeriods(
    seasonId: string,
    closedByOperationId: string,
    now: Date,
    transaction: Transaction,
  ): Promise<number> {
    const periods = await QuestPeriod.findAll({
      where: { seasonId, status: "CLOSED", closedByOperationId },
      order: [["questId", "ASC"], ["periodKey", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    let restored = 0;
    for (const period of periods) {
      if (now < period.startsAt || now >= period.endsAt) continue;
      period.status = "OPEN";
      period.closedAt = null;
      period.closedByOperationId = null;
      const instances = await QuestInstance.findAll({
        where: {
          periodId: period.id,
          status: "EXPIRED",
          expiredByOperationId: closedByOperationId,
        },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      for (const instance of instances) {
        if (!instance.statusBeforeExpiry || !ACTIVE_STATUSES.includes(instance.statusBeforeExpiry)) continue;
        instance.status = instance.statusBeforeExpiry;
        instance.statusBeforeExpiry = null;
        instance.expiredAt = null;
        instance.expiredByOperationId = null;
        instance.restoredAt = now;
        await instance.save({ transaction });
        restored += 1;
      }
      await period.save({ transaction });
    }
    return restored;
  }

  /**
   * 赛季被明确重新激活时，恢复每个仍在时间窗内的周期；实例只能由该周期
   * 自己记录的关闭操作恢复，因自然到期关闭（operationId=null）的周期不会重开。
   */
  async reopenSeasonPeriods(
    seasonId: string,
    now: Date,
    transaction: Transaction,
  ): Promise<number> {
    const periods = await QuestPeriod.findAll({
      where: {
        seasonId,
        status: "CLOSED",
        closedByOperationId: { [Op.ne]: null },
        startsAt: { [Op.lte]: now },
        endsAt: { [Op.gt]: now },
      },
      order: [["questId", "ASC"], ["periodKey", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    let restored = 0;
    for (const period of periods) {
      const operationId = period.closedByOperationId!;
      period.status = "OPEN";
      period.closedAt = null;
      period.closedByOperationId = null;
      const instances = await QuestInstance.findAll({
        where: {
          periodId: period.id,
          status: "EXPIRED",
          expiredByOperationId: operationId,
        },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      for (const instance of instances) {
        if (!instance.statusBeforeExpiry || !ACTIVE_STATUSES.includes(instance.statusBeforeExpiry)) continue;
        instance.status = instance.statusBeforeExpiry;
        instance.statusBeforeExpiry = null;
        instance.expiredAt = null;
        instance.expiredByOperationId = null;
        instance.restoredAt = now;
        await instance.save({ transaction });
        restored += 1;
      }
      await period.save({ transaction });
    }
    return restored;
  }

  private requireQuest(query: string): QuestDefinition {
    const quest = this.catalog.findQuest(query);
    if (!quest) throw new CommandError(`未找到任务「${query}」。`, "QUEST_NOT_FOUND");
    return quest;
  }

  private snapshot(quest: QuestDefinition): string {
    const items: ItemDefinitionData[] = [];
    for (const reward of quest.rewards.items ?? []) {
      const item = this.catalog.findItem(reward.itemId);
      if (!item) {
        throw new CommandError(`任务 ${quest.id} 的奖励物品不存在：${reward.itemId}`, "QUEST_DEFINITION_SNAPSHOT_INVALID");
      }
      if (!items.some(candidate => candidate.id === item.id)) items.push(item);
    }
    return serializeQuestDefinitionSnapshot(quest, items);
  }

  private parseDefinition(raw: string): QuestDefinitionSnapshot {
    try {
      return parseQuestDefinitionSnapshot(raw);
    } catch (error) {
      if (error instanceof QuestSnapshotError) {
        throw new CommandError(error.message, "QUEST_DEFINITION_SNAPSHOT_INVALID");
      }
      throw error;
    }
  }

  private definitionFor(instance: QuestInstance): QuestDefinitionSnapshot {
    if (!instance.definitionData) {
      throw new CommandError("任务实例缺少冻结定义。", "QUEST_DEFINITION_SNAPSHOT_INVALID");
    }
    const snapshot = this.parseDefinition(instance.definitionData);
    if (snapshot.definition.id !== instance.questId) {
      throw new CommandError("任务实例与定义快照不匹配。", "QUEST_DEFINITION_SNAPSHOT_INVALID");
    }
    return snapshot;
  }

  private resultFor(instance: QuestInstance): string {
    if (!instance.resultData) {
      throw new CommandError("任务提交结果快照缺失。", "QUEST_RESULT_SNAPSHOT_INVALID");
    }
    try {
      const result = parseQuestSubmissionResult(instance.resultData);
      if (result.questId !== instance.questId || result.instanceId !== instance.id) {
        throw new QuestSnapshotError("任务提交结果与实例不匹配。");
      }
      return result.message;
    } catch (error) {
      if (error instanceof QuestSnapshotError) {
        throw new CommandError(error.message, "QUEST_RESULT_SNAPSHOT_INVALID");
      }
      throw error;
    }
  }

  private resolveWindow(quest: QuestDefinition, at: Date): QuestPeriodWindow {
    if (!quest.schedule) {
      throw new CommandError("该任务没有周期定义。", "QUEST_SCHEDULE_INVALID");
    }
    const season = quest.schedule.seasonId
      ? this.catalog.findSeason(quest.schedule.seasonId)
      : undefined;
    try {
      return resolveQuestPeriod(quest.id, quest.schedule, at, season);
    } catch (error) {
      throw new CommandError(
        error instanceof Error ? error.message : "任务周期定义无效。",
        "QUEST_SCHEDULE_INVALID",
      );
    }
  }

  private legacyPeriodKey(instance: QuestInstance, quest: QuestDefinition): string {
    if (!quest.schedule) return "ONCE";
    const anchor = instance.status === "COMPLETED"
      ? instance.completedAt ?? instance.acceptedAt
      : instance.acceptedAt;
    return this.resolveWindow(quest, anchor).periodKey;
  }

  private async currentSelection(
    characterId: string,
    quest: QuestDefinition,
    now: Date,
    transaction: Transaction,
    createPeriod: boolean,
  ): Promise<CurrentSelection> {
    if (!quest.schedule) {
      const instance = await QuestInstance.findOne({
        where: { characterId, questId: quest.id, periodKey: "ONCE" },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      return { periodKey: "ONCE", period: null, instance, open: true };
    }
    const window = this.resolveWindow(quest, now);
    const runtime = await this.seasonRuntime(transaction);
    const open = window.active && (
      !quest.schedule.seasonId ||
      (runtime.currentSeasonId === quest.schedule.seasonId && !runtime.settled)
    );
    let period = await QuestPeriod.findOne({
      where: { questId: quest.id, periodKey: window.periodKey },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!period && createPeriod && open) {
      period = await this.ensurePeriod(quest, window, true, now, transaction);
    } else if (period) {
      this.validateFrozenPeriod(period, quest, window);
    }
    const instance = await QuestInstance.findOne({
      where: { characterId, questId: quest.id, periodKey: window.periodKey },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    return {
      periodKey: window.periodKey,
      period,
      instance,
      open: open && period?.status !== "CLOSED",
      window,
    };
  }

  private async ensurePeriod(
    quest: QuestDefinition,
    window: QuestPeriodWindow,
    open: boolean,
    now: Date,
    transaction: Transaction,
  ): Promise<QuestPeriod> {
    const definitionData = this.snapshot(quest);
    const [period] = await QuestPeriod.findOrCreate({
      where: { questId: quest.id, periodKey: window.periodKey },
      defaults: {
        questId: quest.id,
        periodKey: window.periodKey,
        period: window.period,
        timezone: window.timezone,
        seasonId: window.seasonId,
        seed: window.seed,
        startsAt: window.startsAt,
        endsAt: window.endsAt,
        definitionData,
        status: open && window.active ? "OPEN" : "CLOSED",
        closedAt: open && window.active ? null : now,
        closedByOperationId: null,
      },
      transaction,
    });
    await period.reload({ transaction, lock: transaction.LOCK.UPDATE });
    this.validateFrozenPeriod(period, quest, window);
    return period;
  }

  private validateFrozenPeriod(
    period: QuestPeriod,
    quest: QuestDefinition,
    window: QuestPeriodWindow,
  ): void {
    const snapshot = this.parseDefinition(period.definitionData);
    if (
      snapshot.definition.id !== quest.id ||
      period.period !== window.period ||
      period.timezone !== window.timezone ||
      period.seasonId !== window.seasonId ||
      period.seed !== window.seed ||
      period.startsAt.getTime() !== window.startsAt.getTime() ||
      period.endsAt.getTime() !== window.endsAt.getTime()
    ) {
      throw new CommandError(
        `任务 ${quest.id} 的当前周期已冻结为不同定义，不能在本期变更时区或边界。`,
        "QUEST_PERIOD_SNAPSHOT_CONFLICT",
      );
    }
  }

  private async adoptAllLegacy(
    characterId: string,
    now: Date,
    transaction: Transaction,
  ): Promise<void> {
    const rows = await QuestInstance.findAll({
      where: { characterId, periodKey: "LEGACY" },
      order: [["questId", "ASC"]],
      transaction,
    });
    for (const row of rows) {
      const quest = this.catalog.findQuest(row.questId);
      if (quest) await this.adoptLegacyRow(row, quest, now, transaction);
    }
  }

  private async adoptLegacy(
    characterId: string,
    quest: QuestDefinition,
    now: Date,
    transaction: Transaction,
  ): Promise<void> {
    const legacy = await QuestInstance.findOne({
      where: { characterId, questId: quest.id, periodKey: "LEGACY" },
      transaction,
    });
    if (legacy) await this.adoptLegacyRow(legacy, quest, now, transaction);
  }

  private async adoptLegacyRow(
    observed: QuestInstance,
    quest: QuestDefinition,
    now: Date,
    transaction: Transaction,
  ): Promise<void> {
    let period: QuestPeriod | null = null;
    let seed = this.onceSeed(quest.id);
    let active = true;
    if (quest.schedule) {
      const anchor = observed.status === "COMPLETED"
        ? observed.completedAt ?? observed.acceptedAt
        : observed.acceptedAt;
      const window = this.resolveWindow(quest, anchor);
      active = now >= window.startsAt && now < window.endsAt;
      period = await this.ensurePeriod(quest, window, active, now, transaction);
      seed = period.seed;
    }
    const legacy = await QuestInstance.findByPk(observed.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!legacy || legacy.periodKey !== "LEGACY") return;
    const snapshotData = legacy.definitionData
      ? (this.parseDefinition(legacy.definitionData), legacy.definitionData)
      : period?.definitionData ?? this.snapshot(quest);
    const targetKey = this.legacyPeriodKey(legacy, quest);
    if (period && period.periodKey !== targetKey) {
      throw new CommandError(
        "旧任务在采用过程中发生周期边界冲突，请重试。",
        "QUEST_LEGACY_ADOPTION_CONFLICT",
      );
    }
    const collision = await QuestInstance.findOne({
      where: {
        characterId: legacy.characterId,
        questId: legacy.questId,
        periodKey: targetKey,
        id: { [Op.ne]: legacy.id },
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    legacy.periodId = period?.id ?? null;
    legacy.periodKey = collision ? `LEGACY:${legacy.id}` : targetKey;
    legacy.seed = seed;
    legacy.definitionData = snapshotData;
    if (ACTIVE_STATUSES.includes(legacy.status) && (!active || Boolean(collision))) {
      legacy.statusBeforeExpiry = legacy.status as "ACTIVE" | "READY";
      legacy.status = "EXPIRED";
      legacy.expiredAt = now;
      legacy.expiredByOperationId = null;
    }
    await legacy.save({ transaction });
  }

  private async reconcileCharacterExpired(
    characterId: string,
    now: Date,
    transaction: Transaction,
  ): Promise<void> {
    const active = await QuestInstance.findAll({
      where: {
        characterId,
        status: { [Op.in]: ACTIVE_STATUSES },
        periodId: { [Op.ne]: null },
      },
      attributes: ["periodId"],
      transaction,
    });
    const periodIds = [...new Set(active.flatMap(instance =>
      instance.periodId ? [instance.periodId] : []))];
    if (!periodIds.length) return;
    const periods = await QuestPeriod.findAll({
      where: {
        id: { [Op.in]: periodIds },
        status: "OPEN",
        endsAt: { [Op.lte]: now },
      },
      order: [["endsAt", "ASC"], ["id", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    for (const period of periods) {
      period.status = "CLOSED";
      period.closedAt = now;
      period.closedByOperationId = null;
      await this.expireInstances(period.id, null, now, transaction);
      await period.save({ transaction });
    }
  }

  private async expireInstances(
    periodId: string,
    operationId: string | null,
    now: Date,
    transaction: Transaction,
  ): Promise<number> {
    const instances = await QuestInstance.findAll({
      where: { periodId, status: { [Op.in]: ACTIVE_STATUSES } },
      order: [["characterId", "ASC"], ["id", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    for (const instance of instances) {
      instance.statusBeforeExpiry = instance.status as "ACTIVE" | "READY";
      instance.status = "EXPIRED";
      instance.expiredAt = now;
      instance.expiredByOperationId = operationId;
      await instance.save({ transaction });
    }
    return instances.length;
  }

  private async lockSeasonForQuest(
    quest: QuestDefinition,
    transaction: Transaction,
  ): Promise<void> {
    if (quest.schedule?.seasonId) await this.seasonRuntime(transaction, true);
  }

  private async seasonRuntime(
    transaction?: Transaction,
    lock = false,
  ): Promise<SeasonRuntimeView> {
    const state = await SeasonRuntimeState.findByPk(SEASON_RUNTIME_ID, {
      transaction,
      ...(transaction && lock ? { lock: transaction.LOCK.UPDATE } : {}),
    });
    const currentSeasonId = state?.currentSeasonId ?? this.catalog.currentSeason()?.id ?? null;
    if (!state?.lastSwitchId || !currentSeasonId) return { currentSeasonId, settled: false };
    const last = await SeasonSwitchRecord.findByPk(state.lastSwitchId, { transaction });
    return {
      currentSeasonId,
      settled: last?.action === "SETTLE" && last.toSeasonId === currentSeasonId,
    };
  }

  private onceSeed(questId: string): string {
    return createHash("sha256").update(`quest-once:v1:${questId}`).digest("hex");
  }

  private rewardRequestId(instanceId: string, currency: string): string {
    const digest = createHash("sha256")
      .update(`quest-reward:v1:${instanceId}:${currency}`)
      .digest("hex");
    return `qst:${digest.slice(0, 60)}`;
  }
}

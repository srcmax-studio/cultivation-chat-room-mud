import { createHash, randomUUID } from "node:crypto";
import { Op, type Transaction } from "sequelize";
import { CommandError } from "../../command/CommandError.js";
import type { PackDiff } from "../../content/tooling/ContentTooling.js";
import type {
  ContentInstallationSnapshot,
  ContentManager,
  ContentRolloutPreflightReport,
} from "../../content/runtime/ContentManager.js";
import type { Database } from "../../infrastructure/database/Database.js";
import { Account } from "../../infrastructure/database/models/Account.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterMartialArt } from "../../infrastructure/database/models/CharacterMartialArt.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import { CharacterTechnique } from "../../infrastructure/database/models/CharacterTechnique.js";
import { QuestInstance } from "../../infrastructure/database/models/QuestInstance.js";
import {
  AdminAuditLog,
  CraftingJob,
  ItemInstance,
  type AdminUser,
} from "../../infrastructure/database/models/V1Models.js";
import { GatheringJob } from "../../infrastructure/database/models/V12Models.js";
import {
  MultiplayerWorldInstance,
  RaidRun,
} from "../../infrastructure/database/models/V13Models.js";
import {
  ContentRollbackQuarantine,
  ContentRollout,
  ContentRolloutObservation,
} from "../../infrastructure/database/models/V14Models.js";
import type { AppLogger } from "../../infrastructure/logging/AppLogger.js";
import type { AdminService } from "../admin/AdminService.js";
import type { ContentRolloutRuntime } from "./ContentRolloutRuntime.js";

type RollbackStrategy = ContentRollout["rollbackStrategy"];

interface ObservationTotals {
  requests: bigint;
  errors: bigint;
  errorRateBps: number;
}

interface QuarantineRow {
  rolloutId: string;
  ownerId: string;
  dataType: string;
  stableId: string;
  payloadData: string;
  status: "QUARANTINED";
}

function parseStrings(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter(item => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function parseDiff(value: string | null): PackDiff[] {
  try {
    const parsed = JSON.parse(value ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed as PackDiff[] : [];
  } catch {
    return [];
  }
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.map(value => value.trim()).filter(Boolean))];
}

function overlap(left: readonly string[], right: readonly string[]): boolean {
  const values = new Set(left);
  return right.some(value => values.has(value));
}

function sameMembers(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  const values = new Set(left);
  return right.every(value => values.has(value));
}

function ratioBps(errors: bigint, requests: bigint): number {
  if (requests < 1n) return 0;
  return Number(errors * 10_000n / requests);
}

const STATEFUL_SECTIONS = new Set<PackDiff["section"]>([
  "items",
  "rooms",
  "techniques",
  "martialArts",
  "quests",
  "recipes",
  "gatheringZones",
  "teamRaids",
  "worldBosses",
  "multiplayerEvents",
]);

export class ContentReleaseService {
  private lastLiveSignature = "";

  constructor(
    private readonly database: Database,
    private readonly content: ContentManager,
    private readonly runtime: ContentRolloutRuntime,
    private readonly admin: AdminService,
    private readonly serverId: string,
    private readonly defaultStagingDatabase: string,
    private readonly logger: AppLogger,
  ) {}

  async list(): Promise<Record<string, unknown>[]> {
    const rows = await ContentRollout.findAll({ order: [["createdAt", "DESC"]], limit: 200 });
    const totals = await this.observationTotals(rows.map(row => row.id));
    return rows.map(row => {
      const observed = totals.get(row.id);
      return {
        ...row.toJSON(),
        serverIds: parseStrings(row.serverIdsData),
        testAccounts: parseStrings(row.testAccountsData),
        dryRun: row.dryRunData ? JSON.parse(row.dryRunData) as unknown : null,
        diff: parseDiff(row.diffData),
        impact: row.impactData ? JSON.parse(row.impactData) as unknown : null,
        migrationCompatibility: row.migrationCheckData
          ? JSON.parse(row.migrationCheckData) as unknown
          : null,
        observations: observed
          ? {
              requests: observed.requests.toString(),
              errors: observed.errors.toString(),
              errorRateBps: observed.errorRateBps,
            }
          : { requests: "0", errors: "0", errorRateBps: 0 },
      };
    });
  }

  async create(input: {
    operator: AdminUser;
    packId: string;
    checksum: string;
    serverIds: string[];
    testAccountIds: string[];
    percentageBps: number;
    stagingDatabase?: string;
    rollbackStrategy: RollbackStrategy;
    errorThresholdBps: number;
    minimumSampleSize: number;
    requestId: string;
  }): Promise<ContentRollout> {
    const packId = input.packId.trim();
    const checksum = input.checksum.trim();
    if (!/^[a-z0-9][a-z0-9_.-]{1,95}$/u.test(packId)) {
      throw new CommandError("内容包 ID 无效。", "ROLLOUT_PACK_INVALID");
    }
    if (!/^sha256:[a-f0-9]{64}$/u.test(checksum)) {
      throw new CommandError("内容包 checksum 无效。", "ROLLOUT_CHECKSUM_INVALID");
    }
    const serverIds = unique(input.serverIds);
    if (!serverIds.length || serverIds.length > 50 || serverIds.some(id => !/^[A-Za-z0-9_-]{1,64}$/u.test(id))) {
      throw new CommandError("灰度必须指定 1 到 50 个合法服务器 ID。", "ROLLOUT_TARGET_INVALID");
    }
    const testAccounts = unique(input.testAccountIds);
    if (testAccounts.length > 100) {
      throw new CommandError("测试账号最多 100 个。", "ROLLOUT_TEST_ACCOUNT_LIMIT");
    }
    if (testAccounts.length) {
      const count = await Account.count({ where: { id: { [Op.in]: testAccounts } } });
      if (count !== testAccounts.length) {
        throw new CommandError("灰度包含不存在的测试账号。", "ROLLOUT_TEST_ACCOUNT_INVALID");
      }
    }
    if (!Number.isSafeInteger(input.percentageBps) || input.percentageBps < 0 || input.percentageBps > 10_000) {
      throw new CommandError("灰度比例必须是 0 到 10000 的万分比。", "ROLLOUT_PERCENTAGE_INVALID");
    }
    if (!testAccounts.length && input.percentageBps === 0) {
      throw new CommandError("灰度必须包含测试账号或非零稳定哈希比例。", "ROLLOUT_AUDIENCE_EMPTY");
    }
    if (!["QUARANTINE_NEW_STATE", "RETAIN_COMPATIBLE_STATE", "COMPENSATE_LEDGER_ONLY"].includes(input.rollbackStrategy)) {
      throw new CommandError("回滚数据策略无效。", "ROLLOUT_STRATEGY_INVALID");
    }
    if (!Number.isSafeInteger(input.errorThresholdBps) || input.errorThresholdBps < 1 || input.errorThresholdBps > 10_000) {
      throw new CommandError("错误率回滚阈值必须是 1 到 10000 的万分比。", "ROLLOUT_THRESHOLD_INVALID");
    }
    if (!Number.isSafeInteger(input.minimumSampleSize) || input.minimumSampleSize < 10 || input.minimumSampleSize > 1_000_000) {
      throw new CommandError("自动回滚最小样本数必须是 10 到 1000000。", "ROLLOUT_SAMPLE_INVALID");
    }
    const stagingDatabase = input.stagingDatabase?.trim() || this.defaultStagingDatabase;
    if (!/^[A-Za-z0-9_]{1,96}$/u.test(stagingDatabase)) {
      throw new CommandError("预演数据库名称无效。", "ROLLOUT_STAGING_DATABASE_INVALID");
    }
    const replay = await ContentRollout.findOne({ where: { requestId: input.requestId } });
    if (replay) {
      if (
        replay.createdByAdminId !== input.operator.id
        || replay.packId !== packId
        || replay.checksum !== checksum
        || !sameMembers(parseStrings(replay.serverIdsData), serverIds)
        || !sameMembers(parseStrings(replay.testAccountsData), testAccounts)
        || replay.percentageBps !== input.percentageBps
        || replay.stagingDatabase !== stagingDatabase
        || replay.rollbackStrategy !== input.rollbackStrategy
        || replay.errorThresholdBps !== input.errorThresholdBps
        || replay.minimumSampleSize !== input.minimumSampleSize
      ) {
        throw new CommandError("requestId 已用于不同的内容发布。", "IDEMPOTENCY_CONFLICT");
      }
      return replay;
    }
    await this.content.buildRolloutCandidate(packId, checksum);
    const prior = await this.content.installationSnapshot(packId);
    return this.database.transaction(async transaction => {
      const rollout = await ContentRollout.create({
        packId,
        checksum,
        stage: "DEVELOPMENT",
        approvalStatus: "DRAFT",
        serverIdsData: JSON.stringify(serverIds),
        testAccountsData: JSON.stringify(testAccounts),
        percentageBps: input.percentageBps,
        hashSalt: randomUUID(),
        stagingDatabase,
        dryRunData: null,
        diffData: null,
        impactData: null,
        migrationCheckData: null,
        rollbackStrategy: input.rollbackStrategy,
        priorChecksum: prior.checksum,
        priorEnabled: prior.enabled,
        errorThresholdBps: input.errorThresholdBps,
        minimumSampleSize: input.minimumSampleSize,
        createdByAdminId: input.operator.id,
        approvedByAdminId: null,
        approvedAt: null,
        activatedAt: null,
        rolledBackAt: null,
        lastError: null,
        requestId: input.requestId,
      }, { transaction });
      await this.admin.record({
        operator: input.operator,
        action: "CONTENT_ROLLOUT_CREATE",
        targetType: "CONTENT_ROLLOUT",
        targetId: rollout.id,
        reason: "创建内容灰度草稿",
        requestId: `${input.requestId}:audit`,
        metadata: { packId, checksum, serverIds },
      }, transaction);
      return rollout;
    });
  }

  async dryRun(rolloutId: string, operator: AdminUser, requestId: string): Promise<ContentRolloutPreflightReport> {
    const rollout = await ContentRollout.findByPk(rolloutId);
    if (!rollout) throw new CommandError("内容灰度不存在。", "ROLLOUT_NOT_FOUND");
    if (!["DEVELOPMENT", "STAGING"].includes(rollout.stage)) {
      throw new CommandError("当前阶段不能重新执行预演。", "ROLLOUT_STAGE_INVALID");
    }
    const report = await this.content.rolloutPreflight(
      rollout.packId,
      rollout.checksum,
      rollout.stagingDatabase,
    );
    if (!report.migrationCompatibility.compatible) {
      throw new CommandError(
        `预演数据库缺少 migration：${report.migrationCompatibility.missing.join("、")}`,
        "ROLLOUT_MIGRATION_INCOMPATIBLE",
      );
    }
    if (report.referenceImpact.blockingReferences > 0) {
      throw new CommandError(
        `内容差异仍有 ${report.referenceImpact.blockingReferences} 个活动存档引用。`,
        "ROLLOUT_REFERENCES_IN_USE",
      );
    }
    if (rollout.percentageBps < 10_000) {
      const candidate = await this.content.buildRolloutCandidate(
        rollout.packId,
        rollout.checksum,
      );
      const touched = (section: PackDiff["section"]): Set<string> => new Set(
        report.diff
          .filter(change => change.section === section)
          .flatMap(change => [...change.added, ...change.removed, ...change.changed]),
      );
      const questIds = new Set([
        ...touched("quests"),
        ...touched("questExtensions"),
      ]);
      const itemIds = new Set([
        ...touched("items"),
        ...touched("itemExtensions"),
      ]);
      const seasonIds = touched("seasons");
      const unsafe = candidate.quests.filter(quest =>
        quest.schedule && (
          questIds.has(quest.id) ||
          (quest.schedule.seasonId && seasonIds.has(quest.schedule.seasonId)) ||
          (quest.rewards.items ?? []).some(reward => itemIds.has(reward.itemId))
        ));
      if (unsafe.length) {
        throw new CommandError(
          `周期任务在当前期共享全服快照，不能灰度变更：${unsafe.map(quest => quest.id).join("、")}。请使用 100% 受众并在周期边界发布。`,
          "ROLLOUT_PERIODIC_QUEST_CANARY_UNSAFE",
        );
      }
    }
    const statefulAdds = report.diff.flatMap(change =>
      STATEFUL_SECTIONS.has(change.section) ? change.added : [],
    );
    if (statefulAdds.length && rollout.rollbackStrategy !== "QUARANTINE_NEW_STATE") {
      throw new CommandError(
        "包含持久化新定义的灰度必须选择 QUARANTINE_NEW_STATE 回滚策略。",
        "ROLLOUT_STRATEGY_INCOMPATIBLE",
      );
    }
    await this.database.transaction(async transaction => {
      const locked = await this.lockRollout(rolloutId, transaction);
      locked.stage = "STAGING";
      locked.dryRunData = JSON.stringify({
        valid: report.valid,
        pack: report.pack,
        loadOrder: report.loadOrder,
        loadMetrics: report.loadMetrics,
        diagnostics: report.diagnostics,
      });
      locked.diffData = JSON.stringify(report.diff);
      locked.impactData = JSON.stringify({
        catalog: report.impact,
        references: report.referenceImpact,
      });
      locked.migrationCheckData = JSON.stringify(report.migrationCompatibility);
      locked.lastError = null;
      await locked.save({ transaction });
      await this.admin.record({
        operator,
        action: "CONTENT_ROLLOUT_DRY_RUN",
        targetType: "CONTENT_ROLLOUT",
        targetId: locked.id,
        reason: `在预演数据库 ${locked.stagingDatabase} 完成 dry-run`,
        requestId,
      }, transaction);
    });
    return report;
  }

  async submit(rolloutId: string, operator: AdminUser, requestId: string): Promise<void> {
    await this.database.transaction(async transaction => {
      const rollout = await this.lockRollout(rolloutId, transaction);
      if (rollout.approvalStatus === "PENDING" || rollout.approvalStatus === "APPROVED") return;
      if (rollout.stage !== "STAGING" || !rollout.dryRunData) {
        throw new CommandError("内容灰度必须先通过预演。", "ROLLOUT_STAGE_INVALID");
      }
      rollout.approvalStatus = "PENDING";
      await rollout.save({ transaction });
      await this.admin.record({
        operator,
        action: "CONTENT_ROLLOUT_SUBMIT",
        targetType: "CONTENT_ROLLOUT",
        targetId: rollout.id,
        reason: "提交内容灰度审批",
        requestId,
      }, transaction);
    });
  }

  async approve(rolloutId: string, operator: AdminUser, reason: string, requestId: string): Promise<void> {
    if (reason.trim().length < 4) {
      throw new CommandError("审批原因至少 4 个字符。", "ADMIN_REASON_REQUIRED");
    }
    await this.database.transaction(async transaction => {
      const rollout = await this.lockRollout(rolloutId, transaction);
      if (rollout.approvalStatus === "APPROVED") return;
      if (rollout.stage !== "STAGING" || rollout.approvalStatus !== "PENDING") {
        throw new CommandError("内容灰度尚未进入待审批状态。", "ROLLOUT_STAGE_INVALID");
      }
      rollout.approvalStatus = "APPROVED";
      rollout.approvedByAdminId = operator.id;
      rollout.approvedAt = new Date();
      await rollout.save({ transaction });
      await this.admin.record({
        operator,
        action: "CONTENT_ROLLOUT_APPROVE",
        targetType: "CONTENT_ROLLOUT",
        targetId: rollout.id,
        reason,
        requestId,
      }, transaction);
    });
  }

  async promote(
    rolloutId: string,
    targetStage: "CANARY" | "LIVE",
    operator: AdminUser,
    reason: string,
    requestId: string,
  ): Promise<void> {
    if (reason.trim().length < 4) {
      throw new CommandError("发布原因至少 4 个字符。", "ADMIN_REASON_REQUIRED");
    }
    const rollout = await ContentRollout.findByPk(rolloutId);
    if (!rollout) throw new CommandError("内容灰度不存在。", "ROLLOUT_NOT_FOUND");
    await this.content.buildRolloutCandidate(rollout.packId, rollout.checksum);
    try {
      const persist = (transaction: Transaction) => this.persistPromotion(
        rolloutId,
        targetStage,
        operator,
        reason,
        requestId,
        transaction,
      );
      if (targetStage === "LIVE" && parseStrings(rollout.serverIdsData).includes(this.serverId)) {
        await this.content.activateVersion(rollout.packId, rollout.checksum, persist);
      } else {
        await this.database.transaction(persist);
      }
      await this.runtime.refresh();
    } catch (error) {
      await ContentRollout.update(
        { lastError: error instanceof Error ? error.message : String(error) },
        { where: { id: rolloutId } },
      );
      throw error;
    }
  }

  async rollback(
    rolloutId: string,
    operator: AdminUser,
    reason: string,
    requestId: string,
  ): Promise<void> {
    if (reason.trim().length < 4) {
      throw new CommandError("回滚原因至少 4 个字符。", "ADMIN_REASON_REQUIRED");
    }
    const rollout = await ContentRollout.findByPk(rolloutId);
    if (!rollout) throw new CommandError("内容灰度不存在。", "ROLLOUT_NOT_FOUND");
    if (rollout.stage === "ROLLED_BACK") return;
    if (!["CANARY", "LIVE"].includes(rollout.stage)) {
      throw new CommandError("只有灰度态或正式态可以回滚。", "ROLLOUT_STAGE_INVALID");
    }
    await this.rollbackRow(rollout, reason, requestId, operator);
  }

  async disable(
    rolloutId: string,
    operator: AdminUser,
    reason: string,
    requestId: string,
  ): Promise<void> {
    if (reason.trim().length < 4) {
      throw new CommandError("停用原因至少 4 个字符。", "ADMIN_REASON_REQUIRED");
    }
    await this.database.transaction(async transaction => {
      const rollout = await this.lockRollout(rolloutId, transaction);
      if (rollout.stage === "DISABLED") return;
      if (["CANARY", "LIVE"].includes(rollout.stage)) {
        throw new CommandError("活动发布必须先回滚，不能直接停用。", "ROLLOUT_ROLLBACK_REQUIRED");
      }
      rollout.stage = "DISABLED";
      await rollout.save({ transaction });
      await this.admin.record({
        operator,
        action: "CONTENT_ROLLOUT_DISABLE",
        targetType: "CONTENT_ROLLOUT",
        targetId: rollout.id,
        reason,
        requestId,
      }, transaction);
    });
    await this.runtime.refresh();
  }

  async reconcile(): Promise<void> {
    const active = await ContentRollout.findAll({
      where: {
        stage: { [Op.in]: ["CANARY", "LIVE"] },
        approvalStatus: "APPROVED",
      },
      order: [["updatedAt", "DESC"]],
    });
    const local = active.filter(row => parseStrings(row.serverIdsData).includes(this.serverId));
    const liveSignature = local
      .filter(row => row.stage === "LIVE")
      .map(row => `${row.id}:${row.checksum}`)
      .join("|");
    if (liveSignature !== this.lastLiveSignature) {
      await this.content.reload();
      this.lastLiveSignature = liveSignature;
    }
    await this.runtime.refresh();
    const totals = await this.observationTotals(local.map(row => row.id));
    for (const rollout of local) {
      const observed = totals.get(rollout.id);
      if (!observed || observed.requests < BigInt(rollout.minimumSampleSize)) continue;
      if (observed.errorRateBps <= rollout.errorThresholdBps) continue;
      await this.rollbackRow(
        rollout,
        `运行时错误率 ${observed.errorRateBps} bps 超过阈值 ${rollout.errorThresholdBps} bps`,
        `auto:${rollout.id}:${observed.requests}`,
      );
    }
  }

  async assignment(rolloutId: string, accountId: string): Promise<Record<string, unknown>> {
    const account = await Account.findByPk(accountId);
    if (!account) throw new CommandError("测试账号不存在。", "ACCOUNT_NOT_FOUND");
    return {
      rolloutId,
      accountId,
      ...await this.runtime.assignmentFor(rolloutId, accountId),
    };
  }

  async prometheusLines(): Promise<string[]> {
    const rows = await ContentRollout.findAll({
      where: { stage: { [Op.in]: ["CANARY", "LIVE"] } },
    });
    const totals = await this.observationTotals(rows.map(row => row.id));
    return [
      "# HELP mud_content_rollout_stage Active content rollout stage.",
      "# TYPE mud_content_rollout_stage gauge",
      ...rows.map(row =>
        `mud_content_rollout_stage{rollout="${row.id}",pack="${row.packId}",stage="${row.stage}"} 1`,
      ),
      "# HELP mud_content_rollout_error_ratio_bps Content rollout internal error ratio in basis points.",
      "# TYPE mud_content_rollout_error_ratio_bps gauge",
      ...rows.map(row =>
        `mud_content_rollout_error_ratio_bps{rollout="${row.id}",pack="${row.packId}"} ${totals.get(row.id)?.errorRateBps ?? 0}`,
      ),
    ];
  }

  private async rollbackRow(
    rollout: ContentRollout,
    reason: string,
    requestId: string,
    operator?: AdminUser,
  ): Promise<void> {
    const serverIds = parseStrings(rollout.serverIdsData).sort();
    if (rollout.rollbackStrategy === "QUARANTINE_NEW_STATE" && serverIds[0] === this.serverId) {
      await this.quarantineNewState(rollout);
    }
    if (serverIds.includes(this.serverId)) {
      const snapshot: ContentInstallationSnapshot = {
        packId: rollout.packId,
        enabled: rollout.priorEnabled,
        checksum: rollout.priorChecksum,
        version: null,
      };
      if (rollout.priorChecksum) {
        const prior = await this.content.installationSnapshot(rollout.packId);
        snapshot.version = prior.version;
      }
      await this.content.restoreInstallation(snapshot);
    }
    await this.database.transaction(async transaction => {
      const locked = await this.lockRollout(rollout.id, transaction);
      locked.stage = "ROLLED_BACK";
      locked.rolledBackAt = new Date();
      locked.lastError = reason;
      await locked.save({ transaction });
      if (operator) {
        await this.admin.record({
          operator,
          action: "CONTENT_ROLLOUT_ROLLBACK",
          targetType: "CONTENT_ROLLOUT",
          targetId: locked.id,
          reason,
          requestId,
        }, transaction);
      }
    });
    if (!operator) await this.systemAudit(rollout, "CONTENT_ROLLOUT_AUTO_ROLLBACK", reason, requestId);
    await this.runtime.refresh();
  }

  private async quarantineNewState(rollout: ContentRollout): Promise<void> {
    const diff = parseDiff(rollout.diffData);
    const added = new Map(diff.map(change => [change.section, new Set(change.added)]));
    const itemIds = added.get("items") ?? new Set<string>();
    const questIds = added.get("quests") ?? new Set<string>();
    const techniqueIds = added.get("techniques") ?? new Set<string>();
    const martialArtIds = added.get("martialArts") ?? new Set<string>();
    const roomIds = added.get("rooms") ?? new Set<string>();
    const recipeIds = added.get("recipes") ?? new Set<string>();
    const gatheringZoneIds = added.get("gatheringZones") ?? new Set<string>();
    const raidIds = added.get("teamRaids") ?? new Set<string>();
    const worldIds = new Set([
      ...(added.get("worldBosses") ?? []),
      ...(added.get("multiplayerEvents") ?? []),
    ]);
    await this.database.transaction(async transaction => {
      const quarantine: QuarantineRow[] = [];
      if (itemIds.size) {
        const characters = await Character.findAll({ transaction, lock: transaction.LOCK.UPDATE });
        for (const character of characters) {
          const inventory = parseJsonInventory(character.inventoryData);
          const removed = inventory.stacks.filter(stack => itemIds.has(stack.itemId));
          if (!removed.length) continue;
          for (const stack of removed) quarantine.push({
            rolloutId: rollout.id,
            ownerId: character.id,
            dataType: "INVENTORY_STACK",
            stableId: stack.itemId,
            payloadData: JSON.stringify(stack),
            status: "QUARANTINED",
          });
          inventory.stacks = inventory.stacks.filter(stack => !itemIds.has(stack.itemId));
          character.inventoryData = JSON.stringify(inventory);
          await character.save({ transaction });
        }
        const instances = await ItemInstance.findAll({
          where: { itemId: { [Op.in]: [...itemIds] }, state: { [Op.ne]: "CONSUMED" } },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        for (const instance of instances) {
          quarantine.push({
            rolloutId: rollout.id,
            ownerId: instance.characterId,
            dataType: "ITEM_INSTANCE",
            stableId: instance.id,
            payloadData: JSON.stringify(instance.toJSON()),
            status: "QUARANTINED",
          });
          instance.state = "QUARANTINED";
          await instance.save({ transaction });
        }
      }
      await this.quarantineModels({
        rollout,
        transaction,
        quarantine,
        questIds,
        techniqueIds,
        martialArtIds,
        roomIds,
        recipeIds,
        gatheringZoneIds,
        raidIds,
        worldIds,
      });
      if (quarantine.length) {
        for (const row of quarantine) {
          await ContentRollbackQuarantine.findOrCreate({
            where: {
              rolloutId: row.rolloutId,
              ownerId: row.ownerId,
              dataType: row.dataType,
              stableId: row.stableId,
            },
            defaults: {
              rolloutId: row.rolloutId,
              ownerId: row.ownerId,
              dataType: row.dataType,
              stableId: row.stableId,
              payloadData: row.payloadData,
              status: row.status,
            },
            transaction,
          });
        }
      }
    });
  }

  private async quarantineModels(input: {
    rollout: ContentRollout;
    transaction: Transaction;
    quarantine: QuarantineRow[];
    questIds: Set<string>;
    techniqueIds: Set<string>;
    martialArtIds: Set<string>;
    roomIds: Set<string>;
    recipeIds: Set<string>;
    gatheringZoneIds: Set<string>;
    raidIds: Set<string>;
    worldIds: Set<string>;
  }): Promise<void> {
    const push = (ownerId: string, dataType: string, stableId: string, payload: unknown) => {
      input.quarantine.push({
        rolloutId: input.rollout.id,
        ownerId,
        dataType,
        stableId,
        payloadData: JSON.stringify(payload),
        status: "QUARANTINED",
      });
    };
    if (input.questIds.size) {
      const rows = await QuestInstance.findAll({
        where: { questId: { [Op.in]: [...input.questIds] }, status: { [Op.in]: ["ACTIVE", "READY"] } },
        transaction: input.transaction,
        lock: input.transaction.LOCK.UPDATE,
      });
      for (const row of rows) {
        push(row.characterId, "QUEST_INSTANCE", row.id, row.toJSON());
        row.status = "ABANDONED";
        await row.save({ transaction: input.transaction });
      }
    }
    if (input.techniqueIds.size) {
      const rows = await CharacterTechnique.findAll({
        where: { techniqueId: { [Op.in]: [...input.techniqueIds] } },
        transaction: input.transaction,
        lock: input.transaction.LOCK.UPDATE,
      });
      for (const row of rows) {
        push(row.characterId, "TECHNIQUE", row.id, row.toJSON());
        await row.destroy({ transaction: input.transaction });
      }
    }
    if (input.martialArtIds.size) {
      const rows = await CharacterMartialArt.findAll({
        where: { martialArtId: { [Op.in]: [...input.martialArtIds] } },
        transaction: input.transaction,
        lock: input.transaction.LOCK.UPDATE,
      });
      for (const row of rows) {
        push(row.characterId, "MARTIAL_ART", row.id, row.toJSON());
        await row.destroy({ transaction: input.transaction });
      }
    }
    if (input.roomIds.size) {
      const rows = await CharacterProfile.findAll({
        where: { roomId: { [Op.in]: [...input.roomIds] } },
        transaction: input.transaction,
        lock: input.transaction.LOCK.UPDATE,
      });
      for (const row of rows) {
        push(row.characterId, "ROOM_LOCATION", row.roomId, row.toJSON());
        row.roomId = (await this.content.buildRolloutCandidate(
          input.rollout.packId,
          input.rollout.priorChecksum ?? input.rollout.checksum,
        )).defaultRoomId;
        await row.save({ transaction: input.transaction });
      }
    }
    if (input.recipeIds.size) {
      const rows = await CraftingJob.findAll({
        where: { recipeId: { [Op.in]: [...input.recipeIds] }, status: "ACTIVE" },
        transaction: input.transaction,
        lock: input.transaction.LOCK.UPDATE,
      });
      for (const row of rows) {
        push(row.characterId, "CRAFTING_JOB", row.id, row.toJSON());
        row.status = "FAILED";
        row.resultData = JSON.stringify({ reason: "CONTENT_ROLLBACK_QUARANTINE" });
        row.settledAt = new Date();
        await row.save({ transaction: input.transaction });
      }
    }
    if (input.gatheringZoneIds.size) {
      const rows = await GatheringJob.findAll({
        where: { zoneId: { [Op.in]: [...input.gatheringZoneIds] }, status: "ACTIVE" },
        transaction: input.transaction,
        lock: input.transaction.LOCK.UPDATE,
      });
      for (const row of rows) {
        push(row.characterId, "GATHERING_JOB", row.id, row.toJSON());
        row.status = "FAILED";
        row.resultData = JSON.stringify({ reason: "CONTENT_ROLLBACK_QUARANTINE" });
        row.settledAt = new Date();
        await row.save({ transaction: input.transaction });
      }
    }
    if (input.raidIds.size) {
      const rows = await RaidRun.findAll({
        where: {
          definitionId: { [Op.in]: [...input.raidIds] },
          status: { [Op.in]: ["ACTIVE", "WIPED"] },
        },
        transaction: input.transaction,
        lock: input.transaction.LOCK.UPDATE,
      });
      for (const row of rows) {
        push(row.partyId, "RAID_RUN", row.id, row.toJSON());
        row.status = "ABANDONED";
        row.settledAt = new Date();
        await row.save({ transaction: input.transaction });
      }
    }
    if (input.worldIds.size) {
      const rows = await MultiplayerWorldInstance.findAll({
        where: { definitionId: { [Op.in]: [...input.worldIds] }, status: "ACTIVE" },
        transaction: input.transaction,
        lock: input.transaction.LOCK.UPDATE,
      });
      for (const row of rows) {
        push("WORLD", "MULTIPLAYER_WORLD", row.id, row.toJSON());
        row.status = "CANCELLED";
        row.settledAt = new Date();
        row.resultData = JSON.stringify({ reason: "CONTENT_ROLLBACK_QUARANTINE" });
        await row.save({ transaction: input.transaction });
      }
    }
  }

  private async observationTotals(ids: readonly string[]): Promise<Map<string, ObservationTotals & {
    requests: bigint;
    errors: bigint;
  }>> {
    const output = new Map<string, ObservationTotals & { requests: bigint; errors: bigint }>();
    if (!ids.length) return output;
    const rows = await ContentRolloutObservation.findAll({
      where: { rolloutId: { [Op.in]: [...ids] } },
    });
    for (const row of rows) {
      const current = output.get(row.rolloutId) ?? { requests: 0n, errors: 0n, errorRateBps: 0 };
      current.requests += BigInt(row.requests);
      current.errors += BigInt(row.errors);
      current.errorRateBps = ratioBps(current.errors, current.requests);
      output.set(row.rolloutId, current);
    }
    return output;
  }

  private async persistPromotion(
    rolloutId: string,
    targetStage: "CANARY" | "LIVE",
    operator: AdminUser,
    reason: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<void> {
    const rollout = await this.lockRollout(rolloutId, transaction);
    if (rollout.stage === targetStage) return;
    if (rollout.approvalStatus !== "APPROVED") {
      throw new CommandError("内容灰度尚未审批。", "ROLLOUT_NOT_APPROVED");
    }
    if (targetStage === "CANARY" && rollout.stage !== "STAGING") {
      throw new CommandError("只有预演态可以进入灰度态。", "ROLLOUT_STAGE_INVALID");
    }
    if (targetStage === "LIVE" && !["STAGING", "CANARY"].includes(rollout.stage)) {
      throw new CommandError("只有预演态或灰度态可以进入正式态。", "ROLLOUT_STAGE_INVALID");
    }
    if (targetStage === "CANARY") await this.assertNoCanaryConflict(rollout, transaction);
    rollout.stage = targetStage;
    rollout.activatedAt ??= new Date();
    rollout.lastError = null;
    await rollout.save({ transaction });
    await this.admin.record({
      operator,
      action: `CONTENT_ROLLOUT_PROMOTE_${targetStage}`,
      targetType: "CONTENT_ROLLOUT",
      targetId: rollout.id,
      reason,
      requestId,
      metadata: { packId: rollout.packId, checksum: rollout.checksum },
    }, transaction);
  }

  private async assertNoCanaryConflict(
    rollout: ContentRollout,
    transaction: Transaction,
  ): Promise<void> {
    const rows = await ContentRollout.findAll({
      where: { id: { [Op.ne]: rollout.id }, stage: "CANARY" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const target = parseStrings(rollout.serverIdsData);
    const conflict = rows.find(row => overlap(target, parseStrings(row.serverIdsData)));
    if (conflict) {
      throw new CommandError(`服务器已有活动灰度：${conflict.id}`, "ROLLOUT_CANARY_CONFLICT");
    }
  }

  private async lockRollout(rolloutId: string, transaction: Transaction): Promise<ContentRollout> {
    const rollout = await ContentRollout.findByPk(rolloutId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!rollout) throw new CommandError("内容灰度不存在。", "ROLLOUT_NOT_FOUND");
    return rollout;
  }

  private async systemAudit(
    rollout: ContentRollout,
    action: string,
    reason: string,
    seed: string,
  ): Promise<void> {
    const requestId = `ops:${createHash("sha256").update(seed).digest("hex").slice(0, 60)}`;
    await AdminAuditLog.findOrCreate({
      where: { requestId },
      defaults: {
        adminUserId: rollout.approvedByAdminId ?? rollout.createdByAdminId,
        action,
        targetType: "CONTENT_ROLLOUT",
        targetId: rollout.id,
        reason,
        requestId,
        metadata: JSON.stringify({ serverId: this.serverId }),
      },
    });
  }
}

function parseJsonInventory(value: string): {
  version: 1;
  stacks: Array<{ itemId: string; quantity: number }>;
} {
  try {
    const parsed = JSON.parse(value) as {
      version?: unknown;
      stacks?: Array<{ itemId?: unknown; quantity?: unknown }>;
    };
    if (parsed.version !== 1 || !Array.isArray(parsed.stacks)) return { version: 1, stacks: [] };
    return {
      version: 1,
      stacks: parsed.stacks.flatMap(stack =>
        typeof stack.itemId === "string" && Number.isSafeInteger(stack.quantity) && Number(stack.quantity) > 0
          ? [{ itemId: stack.itemId, quantity: Number(stack.quantity) }]
          : [],
      ),
    };
  } catch {
    return { version: 1, stacks: [] };
  }
}

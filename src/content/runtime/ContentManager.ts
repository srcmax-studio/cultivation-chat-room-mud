import { Op, QueryTypes, type Transaction } from "sequelize";
import type { Database } from "../../infrastructure/database/Database.js";
import { createExpeditionSnapshot } from "../../domain/expedition/ExpeditionSnapshot.js";
import { resolveQuestPeriod } from "../../domain/quest/QuestPeriodPolicy.js";
import { ExpeditionInstance } from "../../infrastructure/database/models/ExpeditionInstance.js";
import { QuestPeriod } from "../../infrastructure/database/models/QuestPeriod.js";
import {
  ContentPackInstallation,
  ContentPackVersion,
} from "../../infrastructure/database/models/V1Models.js";
import type { AppLogger } from "../../infrastructure/logging/AppLogger.js";
import type { ContentCatalog } from "../catalog/ContentCatalog.js";
import { ContentLoader } from "../catalog/ContentLoader.js";
import { ContentValidationError } from "../catalog/ContentValidationError.js";
import {
  contentPackChecksum,
} from "../catalog/ContentPackResolver.js";
import type { ContentPackData } from "../catalog/ContentTypes.js";
import {
  ContentTooling,
  type PackDiff,
  type PackInspection,
} from "../tooling/ContentTooling.js";

export interface ContentPackStatus {
  packId: string;
  version: string | null;
  checksum: string | null;
  enabled: boolean;
  lastError: string | null;
}

export interface ContentPreflightReport {
  valid: true;
  pack: PackInspection;
  impact: Record<string, { before: number; after: number; delta: number }>;
  diagnostics: ContentCatalog["diagnostics"];
  loadOrder: string[];
  loadMetrics: ContentCatalog["loadMetrics"];
}

export interface ContentInstallationSnapshot {
  packId: string;
  enabled: boolean;
  checksum: string | null;
  version: string | null;
}

export interface ContentInstallationChange {
  packId: string;
  beforeChecksum: string | null;
  afterChecksum: string | null;
  beforeEnabled: boolean;
  afterEnabled: boolean;
}

export interface ContentActivationContext {
  changes: readonly ContentInstallationChange[];
  databaseNow: Date;
}

export type ContentStateReconciler = (
  candidate: ContentCatalog,
  context: ContentActivationContext,
  transaction: Transaction,
) => Promise<void>;

export interface ContentRolloutPreflightReport extends ContentPreflightReport {
  stagingDatabase: string;
  diff: PackDiff[];
  migrationCompatibility: {
    compatible: boolean;
    current: string[];
    staging: string[];
    missing: string[];
    contentMigrationsAllowed: false;
  };
  referenceImpact: {
    blockingReferences: number;
    checks: Array<{
      section: string;
      table: string;
      column: string;
      ids: string[];
      rows: number;
    }>;
    legacyJsonStatePolicy: "QUARANTINE_ON_ROLLBACK";
  };
}

function normalize(pack: ContentPackData): ContentPackData {
  const normalized = {
    ...pack,
    packVersion: pack.packVersion ?? "1.0.0",
    gameVersion: pack.gameVersion ?? "*",
  };
  return {
    ...normalized,
    checksum: `sha256:${contentPackChecksum(normalized)}`,
  };
}

export class ContentManager {
  private readonly loader = new ContentLoader();
  private readonly tooling = new ContentTooling();
  private stateReconciler: ContentStateReconciler | undefined;

  constructor(
    private readonly directory: string,
    private readonly catalog: ContentCatalog,
    private readonly database: Database,
    private readonly logger: AppLogger,
    private readonly gameVersion = "1.6.0",
  ) {}

  setStateReconciler(reconciler: ContentStateReconciler): void {
    this.stateReconciler = reconciler;
  }

  async initialize(): Promise<void> {
    const packs = this.loader
      .readPacks(this.directory)
      .map(normalize)
      .sort((left, right) => left.packId.localeCompare(right.packId, "en-US"));
    let candidate: ContentCatalog | undefined;
    await this.database.transaction(async transaction => {
      const changes: ContentInstallationChange[] = [];
      for (const pack of packs) {
        const [version] = await ContentPackVersion.findOrCreate({
          where: {
            packId: pack.packId,
            packVersion: pack.packVersion!,
            checksum: pack.checksum!,
          },
          defaults: {
            packId: pack.packId,
            packVersion: pack.packVersion!,
            checksum: pack.checksum!,
            payloadData: JSON.stringify(pack),
            installedByAdminId: null,
            installedAt: new Date(),
          },
          transaction,
        });
        const installation = await ContentPackInstallation.findByPk(pack.packId, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!installation) {
          await ContentPackInstallation.create({
            packId: pack.packId,
            currentVersion: pack.packVersion!,
            enabled: true,
            activeChecksum: pack.checksum!,
            lastError: null,
          }, { transaction });
          changes.push({
            packId: pack.packId,
            beforeChecksum: null,
            afterChecksum: version.checksum,
            beforeEnabled: false,
            afterEnabled: true,
          });
          continue;
        }
        const beforeChecksum = installation.activeChecksum;
        const beforeEnabled = installation.enabled;
        const active = installation.activeChecksum
          ? await ContentPackVersion.findOne({
              where: { packId: pack.packId, checksum: installation.activeChecksum },
              transaction,
            })
          : null;
        if (!active || active.installedByAdminId === null) {
          installation.currentVersion = pack.packVersion!;
          installation.activeChecksum = version.checksum;
          installation.lastError = null;
          await installation.save({ transaction });
        }
        if (
          beforeChecksum !== installation.activeChecksum ||
          beforeEnabled !== installation.enabled
        ) {
          changes.push({
            packId: pack.packId,
            beforeChecksum,
            afterChecksum: installation.activeChecksum,
            beforeEnabled,
            afterEnabled: installation.enabled,
          });
        }
      }
      candidate = this.buildCandidate(await this.activePackData(transaction));
      await this.reconcileCandidate(candidate, changes, transaction);
    });
    this.catalog.replaceWith(candidate!);
    this.logActivation(candidate!);
    await this.backfillActiveExpeditionSnapshots();
  }

  async list(): Promise<ContentPackStatus[]> {
    const installations = await ContentPackInstallation.findAll({
      order: [["packId", "ASC"]],
    });
    return installations.map(pack => ({
      packId: pack.packId,
      version: pack.currentVersion,
      checksum: pack.activeChecksum,
      enabled: pack.enabled,
      lastError: pack.lastError,
    }));
  }

  async versions(packId: string): Promise<ContentPackVersion[]> {
    return ContentPackVersion.findAll({
      where: { packId },
      order: [["installedAt", "DESC"]],
    });
  }

  async installationSnapshot(packId: string): Promise<ContentInstallationSnapshot> {
    const installation = await ContentPackInstallation.findByPk(packId);
    if (!installation) {
      throw new ContentValidationError([`内容包未安装：${packId}`]);
    }
    return {
      packId,
      enabled: installation.enabled,
      checksum: installation.activeChecksum,
      version: installation.currentVersion,
    };
  }

  async restoreInstallation(snapshot: ContentInstallationSnapshot): Promise<void> {
    await this.changeInstallation(snapshot.packId, async (installation, transaction) => {
      installation.enabled = snapshot.enabled;
      installation.activeChecksum = snapshot.checksum;
      if (snapshot.checksum) {
        const version = await ContentPackVersion.findOne({
          where: { packId: snapshot.packId, checksum: snapshot.checksum },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!version) {
          throw new ContentValidationError([
            `回滚目标版本不存在：${snapshot.packId}/${snapshot.checksum}`,
          ]);
        }
        installation.currentVersion = version.packVersion;
      } else {
        installation.currentVersion = snapshot.version;
      }
    });
  }

  async buildRolloutCandidate(packId: string, checksum: string): Promise<ContentCatalog> {
    const pack = await this.versionData(packId, checksum);
    const installed = await this.activePackData();
    return this.loader.loadData(
      this.loader.readBase(this.directory),
      [...installed.filter(item => item.packId !== packId), pack],
      { enforceReleaseQuotas: true, gameVersion: this.gameVersion },
    );
  }

  async rolloutPreflight(
    packId: string,
    checksum: string,
    stagingDatabase: string,
  ): Promise<ContentRolloutPreflightReport> {
    const candidatePack = await this.versionData(packId, checksum);
    const report = await this.preflight(candidatePack);
    const installation = await ContentPackInstallation.findByPk(packId);
    const currentPack = installation?.activeChecksum
      ? await this.versionData(packId, installation.activeChecksum)
      : {
          schemaVersion: candidatePack.schemaVersion,
          packId,
          packVersion: "0.0.0",
          gameVersion: candidatePack.gameVersion ?? "*",
          name: `${packId} empty baseline`,
        } satisfies ContentPackData;
    const diff = this.tooling.diff(
      currentPack,
      candidatePack,
      this.loader.readBase(this.directory),
      await this.activePackData(),
    );
    const migrationCompatibility = await this.stagingMigrationCompatibility(stagingDatabase);
    const checks = migrationCompatibility.compatible
      ? await this.referenceImpact(diff)
      : [];
    return {
      ...report,
      stagingDatabase,
      diff,
      migrationCompatibility,
      referenceImpact: {
        blockingReferences: checks.reduce((total, check) => total + check.rows, 0),
        checks,
        legacyJsonStatePolicy: "QUARANTINE_ON_ROLLBACK",
      },
    };
  }

  async upload(raw: unknown, adminUserId: string): Promise<ContentPackStatus> {
    await this.preflight(raw);
    const pack = normalize(this.loader.validatePack(raw));
    await this.database.transaction(async transaction => {
      await ContentPackVersion.findOrCreate({
        where: {
          packId: pack.packId,
          packVersion: pack.packVersion!,
          checksum: pack.checksum!,
        },
        defaults: {
          packId: pack.packId,
          packVersion: pack.packVersion!,
          checksum: pack.checksum!,
          payloadData: JSON.stringify(pack),
          installedByAdminId: adminUserId,
          installedAt: new Date(),
        },
        transaction,
      });
      await ContentPackInstallation.findOrCreate({
        where: { packId: pack.packId },
        defaults: {
          packId: pack.packId,
          currentVersion: pack.packVersion!,
          enabled: false,
          activeChecksum: pack.checksum!,
          lastError: null,
        },
        transaction,
      });
    });
    return {
      packId: pack.packId,
      version: pack.packVersion!,
      checksum: pack.checksum!,
      enabled: false,
      lastError: null,
    };
  }

  async preflight(raw: unknown): Promise<ContentPreflightReport> {
    const pack = normalize(this.loader.validatePack(raw));
    const installed = await this.activePackData();
    const replacementBase = installed.filter(item => item.packId !== pack.packId);
    const preview = this.tooling.preview(
      this.loader.readBase(this.directory),
      installed,
      pack,
      this.gameVersion,
    );
    const candidate = this.loader.loadData(
      this.loader.readBase(this.directory),
      [...replacementBase, pack],
      { enforceReleaseQuotas: true, gameVersion: this.gameVersion },
    );
    return {
      valid: true,
      pack: preview.pack,
      impact: preview.impact,
      diagnostics: candidate.diagnostics,
      loadOrder: candidate.loadedPacks.map(item => item.id),
      loadMetrics: candidate.loadMetrics,
    };
  }

  async enable(packId: string, checksum?: string): Promise<void> {
    await this.changeInstallation(packId, async (installation, transaction) => {
      if (checksum) {
        const version = await ContentPackVersion.findOne({
          where: { packId, checksum },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!version) throw new Error(`内容包版本不存在：${packId}/${checksum}`);
        installation.currentVersion = version.packVersion;
        installation.activeChecksum = version.checksum;
      }
      installation.enabled = true;
    });
  }

  async activateVersion(
    packId: string,
    checksum: string,
    persist: (transaction: Transaction) => void | Promise<void>,
  ): Promise<void> {
    await this.changeInstallation(packId, async (installation, transaction) => {
      const version = await ContentPackVersion.findOne({
        where: { packId, checksum },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!version) {
        throw new ContentValidationError([`内容包版本不存在：${packId}/${checksum}`]);
      }
      installation.currentVersion = version.packVersion;
      installation.activeChecksum = version.checksum;
      installation.enabled = true;
      await persist(transaction);
    });
  }

  async disable(packId: string): Promise<void> {
    await this.changeInstallation(packId, installation => {
      installation.enabled = false;
    });
  }

  async rollback(packId: string): Promise<void> {
    await this.changeInstallation(packId, async (installation, transaction) => {
      const candidates = await ContentPackVersion.findAll({
        where: { packId },
        order: [["installedAt", "DESC"]],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      const activeIndex = candidates.findIndex(
        version => version.checksum === installation.activeChecksum,
      );
      const target = activeIndex >= 0 ? candidates[activeIndex + 1] : undefined;
      if (!target) throw new Error(`内容包 ${packId} 没有可回滚版本。`);
      installation.currentVersion = target.packVersion;
      installation.activeChecksum = target.checksum;
      installation.enabled = true;
    });
  }

  async reload(): Promise<void> {
    try {
      const candidate = this.buildCandidate(await this.activePackData());
      this.catalog.replaceWith(candidate);
      await ContentPackInstallation.update(
        { lastError: null },
        { where: { enabled: true } },
      );
      this.logActivation(candidate);
    } catch (error) {
      await ContentPackInstallation.update(
        { lastError: error instanceof Error ? error.message : String(error) },
        { where: { enabled: true } },
      );
      throw error;
    }
  }

  private async backfillActiveExpeditionSnapshots(): Promise<void> {
    const updated = await this.database.transaction(async (transaction) => {
      const rows = await ExpeditionInstance.findAll({
        where: { status: "ACTIVE", definitionData: null },
        order: [["id", "ASC"]],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      for (const row of rows) {
        const definition = this.catalog.findExpedition(row.definitionId);
        if (!definition) {
          throw new ContentValidationError([
            `活动秘境 ${row.id} 引用了不存在的定义：${row.definitionId}`,
          ]);
        }
        try {
          row.definitionData = JSON.stringify(
            createExpeditionSnapshot(definition, this.catalog),
          );
        } catch (error) {
          throw new ContentValidationError([
            `活动秘境 ${row.id} 无法生成完整定义快照：${error instanceof Error ? error.message : String(error)}`,
          ]);
        }
        await row.save({ transaction });
      }
      return rows.length;
    });
    if (updated > 0) {
      this.logger.info("已固化旧活动秘境定义快照。", { count: updated });
    }
  }

  private async activePackData(transaction?: Transaction): Promise<ContentPackData[]> {
    const installations = await ContentPackInstallation.findAll({
      where: { enabled: true },
      order: [["packId", "ASC"]],
      transaction,
      ...(transaction ? { lock: transaction.LOCK.UPDATE } : {}),
    });
    const output: ContentPackData[] = [];
    for (const installation of installations) {
      if (!installation.activeChecksum) continue;
      const version = await ContentPackVersion.findOne({
        where: {
          packId: installation.packId,
          checksum: installation.activeChecksum,
        },
        transaction,
      });
      if (!version) throw new Error(`内容包 ${installation.packId} 的活动版本不存在。`);
      output.push(JSON.parse(version.payloadData) as ContentPackData);
    }
    return output;
  }

  private async versionData(packId: string, checksum: string): Promise<ContentPackData> {
    const version = await ContentPackVersion.findOne({ where: { packId, checksum } });
    if (!version) {
      throw new ContentValidationError([`内容包版本不存在：${packId}/${checksum}`]);
    }
    return JSON.parse(version.payloadData) as ContentPackData;
  }

  private databaseIdentifier(value: string): string {
    if (!/^[A-Za-z0-9_]{1,96}$/u.test(value)) {
      throw new ContentValidationError(["预演数据库名称只能包含 ASCII 字母、数字和下划线。"]);
    }
    const current = this.database.sequelize.getDatabaseName();
    if (value === current) {
      throw new ContentValidationError(["预演数据库必须与当前游戏数据库隔离。"]);
    }
    return `\`${value}\``;
  }

  private async stagingMigrationCompatibility(stagingDatabase: string): Promise<{
    compatible: boolean;
    current: string[];
    staging: string[];
    missing: string[];
    contentMigrationsAllowed: false;
  }> {
    const identifier = this.databaseIdentifier(stagingDatabase);
    const exists = await this.database.sequelize.query<{ present: number }>(
      "SELECT COUNT(*) AS present FROM information_schema.schemata WHERE schema_name = :database",
      { replacements: { database: stagingDatabase }, type: QueryTypes.SELECT, plain: true },
    );
    if (Number(exists?.present ?? 0) !== 1) {
      throw new ContentValidationError([`预演数据库不存在：${stagingDatabase}`]);
    }
    let staging: Array<{ name: string }>;
    try {
      staging = await this.database.sequelize.query<{ name: string }>(
        `SELECT name FROM ${identifier}.schema_migrations ORDER BY name`,
        { type: QueryTypes.SELECT },
      );
    } catch {
      throw new ContentValidationError([`预演数据库尚未完成版本化 migration：${stagingDatabase}`]);
    }
    const current = await this.database.sequelize.query<{ name: string }>(
      "SELECT name FROM schema_migrations ORDER BY name",
      { type: QueryTypes.SELECT },
    );
    const stagingNames = staging.map(item => item.name);
    const missing = current.map(item => item.name).filter(name => !stagingNames.includes(name));
    return {
      compatible: missing.length === 0,
      current: current.map(item => item.name),
      staging: stagingNames,
      missing,
      contentMigrationsAllowed: false,
    };
  }

  private async referenceImpact(diff: readonly PackDiff[]): Promise<Array<{
    section: string;
    table: string;
    column: string;
    ids: string[];
    rows: number;
  }>> {
    const removed = new Map(diff.map(change => [change.section, change.removed]));
    const definitions = [
      ["items", "item_instances", "item_id", "state IN ('ACTIVE', 'EQUIPPED', 'QUARANTINED')"],
      ["items", "character_equipment", "item_id", "1 = 1"],
      ["rooms", "character_profiles", "room_id", "1 = 1"],
      ["realms", "character_cultivations", "realm_id", "1 = 1"],
      ["techniques", "character_techniques", "technique_id", "1 = 1"],
      ["techniques", "character_cultivations", "active_technique_id", "active_technique_id IS NOT NULL"],
      ["techniques", "retreat_instances", "technique_id", "status = 'ACTIVE'"],
      ["martialArts", "character_martial_arts", "martial_art_id", "1 = 1"],
      ["martialArts", "character_cultivations", "active_martial_art_id", "active_martial_art_id IS NOT NULL"],
      ["quests", "quest_instances", "quest_id", "status IN ('ACTIVE', 'READY')"],
      ["recipes", "crafting_jobs", "recipe_id", "status = 'ACTIVE'"],
      ["gatheringZones", "gathering_jobs", "zone_id", "status = 'ACTIVE'"],
      ["expeditions", "expedition_instances", "definition_id", "status = 'ACTIVE'"],
      ["companyIndustries", "companies", "industry_id", "status = 'ACTIVE'"],
      ["dynamicEvents", "world_event_instances", "definition_id", "status = 'ACTIVE' AND scope = 'CHARACTER'"],
      ["worldEvents", "world_event_instances", "definition_id", "status = 'ACTIVE' AND scope IN ('WORLD', 'GROUP')"],
      ["tribulations", "world_event_instances", "definition_id", "status = 'ACTIVE' AND scope = 'TRIBULATION'"],
      ["caveDwellings", "character_caves", "definition_id", "1 = 1"],
      ["seasons", "ranked_profiles", "season_id", "1 = 1"],
      ["seasons", "season_runtime_states", "current_season_id", "1 = 1"],
      ["seasons", "season_runtime_states", "previous_season_id", "previous_season_id IS NOT NULL"],
      ["seasons", "season_settlements", "season_id", "1 = 1"],
      ["seasons", "season_compensations", "season_id", "1 = 1"],
      ["seasons", "season_switches", "from_season_id", "from_season_id IS NOT NULL"],
      ["seasons", "season_switches", "to_season_id", "1 = 1"],
      ["sectFacilities", "sect_queue_jobs", "definition_id", "status = 'ACTIVE'"],
      ["sectResearch", "sect_queue_jobs", "definition_id", "status = 'ACTIVE'"],
      ["sectTasks", "sect_task_progress", "task_id", "status = 'ACTIVE'"],
      ["teamRaids", "party_instances", "target_raid_id", "status IN ('OPEN', 'MATCHING', 'IN_RAID')"],
      ["teamRaids", "raid_runs", "definition_id", "status IN ('ACTIVE', 'WIPED')"],
      ["worldBosses", "multiplayer_world_instances", "definition_id", "status = 'ACTIVE'"],
      ["multiplayerEvents", "multiplayer_world_instances", "definition_id", "status = 'ACTIVE'"],
    ] as const;
    const checks: Array<{
      section: string;
      table: string;
      column: string;
      ids: string[];
      rows: number;
    }> = [];
    for (const [section, table, column, condition] of definitions) {
      const ids = removed.get(section as PackDiff["section"]) ?? [];
      if (!ids.length) continue;
      const count = await this.database.sequelize.query<{ total: number }>(
        `SELECT COUNT(*) AS total FROM \`${table}\` WHERE \`${column}\` IN (:ids) AND ${condition}`,
        { replacements: { ids }, type: QueryTypes.SELECT, plain: true },
      );
      checks.push({
        section,
        table,
        column,
        ids,
        rows: Number(count?.total ?? 0),
      });
    }
    const removedItemIds = removed.get("items") ?? [];
    if (removedItemIds.length) {
      const count = await this.database.sequelize.query<{ total: number }>(
        `SELECT COUNT(*) AS total
         FROM characters character_row
         JOIN JSON_TABLE(
           CASE
             WHEN JSON_VALID(character_row.inventory_data) THEN character_row.inventory_data
             ELSE '{"version":1,"stacks":[]}'
           END,
           '$.stacks[*]' COLUMNS(item_id VARCHAR(96) PATH '$.itemId')
         ) inventory_stack
         WHERE inventory_stack.item_id IN (:ids)`,
        { replacements: { ids: removedItemIds }, type: QueryTypes.SELECT, plain: true },
      );
      checks.push({
        section: "items",
        table: "characters",
        column: "inventory_data",
        ids: removedItemIds,
        rows: Number(count?.total ?? 0),
      });
      const warehouseCount = await this.database.sequelize.query<{ total: number }>(
        `SELECT COUNT(*) AS total
         FROM organizations organization_row
         JOIN JSON_TABLE(
           COALESCE(
             JSON_KEYS(
               CASE
                 WHEN JSON_VALID(organization_row.facilities_data) THEN organization_row.facilities_data
                 ELSE '{"warehouse":{}}'
               END,
               '$.warehouse'
             ),
             JSON_ARRAY()
           ),
           '$[*]' COLUMNS(item_id VARCHAR(96) PATH '$')
         ) warehouse_item
         WHERE warehouse_item.item_id IN (:ids)`,
        { replacements: { ids: removedItemIds }, type: QueryTypes.SELECT, plain: true },
      );
      checks.push({
        section: "items",
        table: "organizations",
        column: "facilities_data",
        ids: removedItemIds,
        rows: Number(warehouseCount?.total ?? 0),
      });
    }
    return checks;
  }

  private async changeInstallation(
    packId: string,
    change: (
      installation: ContentPackInstallation,
      transaction: Transaction,
    ) => void | Promise<void>,
  ): Promise<void> {
    let candidate: ContentCatalog | undefined;
    try {
      await this.database.transaction(async transaction => {
        const installation = await ContentPackInstallation.findByPk(packId, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!installation) throw new Error(`内容包未安装：${packId}`);
        const beforeChecksum = installation.activeChecksum;
        const beforeEnabled = installation.enabled;
        await change(installation, transaction);
        installation.lastError = null;
        await installation.save({ transaction });
        candidate = this.buildCandidate(await this.activePackData(transaction));
        const changes =
          beforeChecksum !== installation.activeChecksum ||
          beforeEnabled !== installation.enabled
            ? [{
                packId,
                beforeChecksum,
                afterChecksum: installation.activeChecksum,
                beforeEnabled,
                afterEnabled: installation.enabled,
              }]
            : [];
        await this.reconcileCandidate(candidate, changes, transaction);
      });
    } catch (error) {
      await ContentPackInstallation.update(
        { lastError: error instanceof Error ? error.message : String(error) },
        { where: { packId } },
      );
      throw error;
    }
    this.catalog.replaceWith(candidate!);
    this.logActivation(candidate!);
  }

  private buildCandidate(packs: readonly ContentPackData[]): ContentCatalog {
    return this.loader.loadData(
      this.loader.readBase(this.directory),
      packs,
      { enforceReleaseQuotas: true, gameVersion: this.gameVersion },
    );
  }

  private async reconcileCandidate(
    candidate: ContentCatalog,
    changes: readonly ContentInstallationChange[],
    transaction: Transaction,
  ): Promise<void> {
    if (!changes.length) return;
    this.assertRuntimePeriodicScheduleIdentity(candidate);
    const row = await this.database.sequelize.query<{ databaseNowMs: string | number }>(
      `SELECT CAST(
         ROUND(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3)) * 1000)
         AS UNSIGNED
       ) AS databaseNowMs`,
      { type: QueryTypes.SELECT, plain: true, transaction },
    );
    const databaseNowMs = Number(row?.databaseNowMs);
    if (!Number.isSafeInteger(databaseNowMs) || databaseNowMs <= 0) {
      throw new ContentValidationError(["无法读取可靠的数据库时间，内容状态迁移已中止。"]);
    }
    const context = {
      changes,
      databaseNow: new Date(databaseNowMs),
    } satisfies ContentActivationContext;
    if (!this.stateReconciler) {
      if (candidate.rooms.some(room => room.entryConditions?.length)) {
        throw new ContentValidationError([
          "内容目录包含房间准入条件，但未配置运行态状态协调器。",
        ]);
      }
    } else {
      // 先迁移角色房间状态，再锁任务周期；与赛季结算的 profile → period
      // 锁顺序保持一致，失败时两者仍由同一事务原子回滚。
      await this.stateReconciler(candidate, context, transaction);
    }
    await this.assertPeriodicQuestCompatibility(candidate, context.databaseNow, transaction);
  }

  private assertRuntimePeriodicScheduleIdentity(candidate: ContentCatalog): void {
    const errors: string[] = [];
    for (const current of this.catalog.quests) {
      const next = candidate.quests.find(quest => quest.id === current.id);
      if (!current.schedule && !next?.schedule) continue;
      const currentSeason = current.schedule?.seasonId
        ? this.catalog.findSeason(current.schedule.seasonId)
        : undefined;
      const nextSeason = next?.schedule?.seasonId
        ? candidate.findSeason(next.schedule.seasonId)
        : undefined;
      const currentIdentity = current.schedule ? JSON.stringify({
        period: current.schedule.period,
        timezone: current.schedule.timezone,
        seasonId: current.schedule.seasonId ?? null,
        seasonStartsAt: currentSeason?.startsAt ?? null,
        seasonEndsAt: currentSeason?.endsAt ?? null,
      }) : null;
      const nextIdentity = next?.schedule ? JSON.stringify({
        period: next.schedule.period,
        timezone: next.schedule.timezone,
        seasonId: next.schedule.seasonId ?? null,
        seasonStartsAt: nextSeason?.startsAt ?? null,
        seasonEndsAt: nextSeason?.endsAt ?? null,
      }) : null;
      if (currentIdentity !== nextIdentity) {
        errors.push(
          `任务 ${current.id} 的运行态周期定义不能改变；请在周期边界通过无玩家流量的版本启动完成切换。`,
        );
      }
    }
    if (errors.length) throw new ContentValidationError(errors);
  }

  private async assertPeriodicQuestCompatibility(
    candidate: ContentCatalog,
    databaseNow: Date,
    transaction: Transaction,
  ): Promise<void> {
    const periods = await QuestPeriod.findAll({
      where: {
        status: "OPEN",
        startsAt: { [Op.lte]: databaseNow },
        endsAt: { [Op.gt]: databaseNow },
      },
      order: [["questId", "ASC"], ["periodKey", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const errors: string[] = [];
    for (const period of periods) {
      const quest = candidate.quests.find(item => item.id === period.questId);
      if (!quest?.schedule) {
        errors.push(
          `任务 ${period.questId} 的活动周期 ${period.periodKey} 尚未结束，不能移除任务或周期定义。`,
        );
        continue;
      }
      try {
        const season = quest.schedule.seasonId
          ? candidate.findSeason(quest.schedule.seasonId)
          : undefined;
        const window = resolveQuestPeriod(quest.id, quest.schedule, databaseNow, season);
        if (
          !window.active ||
          window.periodKey !== period.periodKey ||
          window.period !== period.period ||
          window.timezone !== period.timezone ||
          window.seasonId !== period.seasonId ||
          window.seed !== period.seed ||
          window.startsAt.getTime() !== period.startsAt.getTime() ||
          window.endsAt.getTime() !== period.endsAt.getTime()
        ) {
          errors.push(
            `任务 ${period.questId} 的活动周期 ${period.periodKey} 已冻结，不能在 ${period.endsAt.toISOString()} 前改变周期、时区或赛季边界。`,
          );
        }
      } catch (error) {
        errors.push(
          `任务 ${period.questId} 的活动周期 ${period.periodKey} 与候选内容不兼容：${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    if (errors.length) throw new ContentValidationError(errors);
  }

  private logActivation(candidate: ContentCatalog): void {
    this.logger.info("内容目录已原子重载。", {
      packs: candidate.loadedPacks.length,
      definitions: candidate.loadMetrics.definitionCount,
      durationMs: candidate.loadMetrics.durationMs,
      diagnostics: candidate.diagnostics.length,
      items: candidate.items.length,
      rooms: candidate.rooms.length,
    });
  }
}

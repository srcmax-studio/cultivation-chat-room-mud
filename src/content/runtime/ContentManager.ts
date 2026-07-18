import type { Transaction } from "sequelize";
import type { Database } from "../../infrastructure/database/Database.js";
import {
  ContentPackInstallation,
  ContentPackVersion,
} from "../../infrastructure/database/models/V1Models.js";
import type { AppLogger } from "../../infrastructure/logging/AppLogger.js";
import type { ContentCatalog } from "../catalog/ContentCatalog.js";
import { ContentLoader } from "../catalog/ContentLoader.js";
import {
  contentPackChecksum,
} from "../catalog/ContentPackResolver.js";
import type { ContentPackData } from "../catalog/ContentTypes.js";
import { ContentTooling, type PackInspection } from "../tooling/ContentTooling.js";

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

  constructor(
    private readonly directory: string,
    private readonly catalog: ContentCatalog,
    private readonly database: Database,
    private readonly logger: AppLogger,
    private readonly gameVersion = "1.3.0",
  ) {}

  async initialize(): Promise<void> {
    for (const pack of this.loader.readPacks(this.directory).map(normalize)) {
      await this.database.transaction(async transaction => {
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
          return;
        }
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
      });
    }
    await this.reload();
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
        await change(installation, transaction);
        installation.lastError = null;
        await installation.save({ transaction });
        candidate = this.buildCandidate(await this.activePackData(transaction));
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

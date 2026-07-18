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

export interface ContentPackStatus {
  packId: string;
  version: string | null;
  checksum: string | null;
  enabled: boolean;
  lastError: string | null;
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

  constructor(
    private readonly directory: string,
    private readonly catalog: ContentCatalog,
    private readonly database: Database,
    private readonly logger: AppLogger,
    private readonly gameVersion = "1.1.0",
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
    const pack = normalize(raw as ContentPackData);
    const current = await this.activePackData();
    const byId = new Map(current.map(item => [item.packId, item]));
    byId.set(pack.packId, pack);
    this.loader.loadData(this.loader.readBase(this.directory), [...byId.values()], {
      enforceReleaseQuotas: true,
      gameVersion: this.gameVersion,
    });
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

  async enable(packId: string, checksum?: string): Promise<void> {
    await this.changeInstallation(packId, async installation => {
      if (checksum) {
        const version = await ContentPackVersion.findOne({ where: { packId, checksum } });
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
    const installation = await ContentPackInstallation.findByPk(packId);
    if (!installation) throw new Error(`内容包未安装：${packId}`);
    const previous = await ContentPackVersion.findOne({
      where: { packId },
      order: [["installedAt", "DESC"]],
    });
    const candidates = await this.versions(packId);
    const target = candidates.find(version => version.checksum !== installation.activeChecksum) ?? previous;
    if (!target || target.checksum === installation.activeChecksum) {
      throw new Error(`内容包 ${packId} 没有可回滚版本。`);
    }
    await this.enable(packId, target.checksum);
  }

  async reload(): Promise<void> {
    const candidate = this.loader.loadData(
      this.loader.readBase(this.directory),
      await this.activePackData(),
      { enforceReleaseQuotas: true, gameVersion: this.gameVersion },
    );
    this.catalog.replaceWith(candidate);
    await ContentPackInstallation.update(
      { lastError: null },
      { where: { enabled: true } },
    );
    this.logger.info("内容目录已原子重载。", {
      packs: candidate.loadedPacks.length,
      items: candidate.items.length,
      rooms: candidate.rooms.length,
    });
  }

  private async activePackData(): Promise<ContentPackData[]> {
    const installations = await ContentPackInstallation.findAll({
      where: { enabled: true },
    });
    const output: ContentPackData[] = [];
    for (const installation of installations) {
      if (!installation.activeChecksum) continue;
      const version = await ContentPackVersion.findOne({
        where: {
          packId: installation.packId,
          checksum: installation.activeChecksum,
        },
      });
      if (!version) throw new Error(`内容包 ${installation.packId} 的活动版本不存在。`);
      output.push(JSON.parse(version.payloadData) as ContentPackData);
    }
    return output;
  }

  private async changeInstallation(
    packId: string,
    change: (installation: ContentPackInstallation) => void | Promise<void>,
  ): Promise<void> {
    const installation = await ContentPackInstallation.findByPk(packId);
    if (!installation) throw new Error(`内容包未安装：${packId}`);
    const before = {
      enabled: installation.enabled,
      currentVersion: installation.currentVersion,
      activeChecksum: installation.activeChecksum,
    };
    await change(installation);
    await installation.save();
    try {
      await this.reload();
    } catch (error) {
      installation.enabled = before.enabled;
      installation.currentVersion = before.currentVersion;
      installation.activeChecksum = before.activeChecksum;
      installation.lastError = error instanceof Error ? error.message : String(error);
      await installation.save();
      throw error;
    }
  }
}

import { DataTypes, QueryTypes, type Sequelize } from "sequelize";
import { createRebornCoreMigration } from "./migrations/001-create-reborn-core.js";
import { createM2GameplayMigration } from "./migrations/002-create-m2-gameplay.js";
import { createM3SocialMigration } from "./migrations/003-create-m3-social.js";
import { createM4MvpMigration } from "./migrations/004-create-m4-mvp.js";
import { createEquipmentAndMartialArtsMigration } from "./migrations/005-create-equipment-and-martial-arts.js";
import { createExpeditionParticipantsMigration } from "./migrations/006-create-expedition-participants.js";
import { createV1PlatformMigration } from "./migrations/007-create-v1-platform.js";
import { createV1IntegrationAuditMigration } from "./migrations/008-create-v1-integration-audit.js";
import { createCavesMigration } from "./migrations/009-create-caves.js";
import { createPlayerSessionsMigration } from "./migrations/010-create-player-sessions.js";
import { createV12ProfessionsMigration } from "./migrations/011-create-v12-professions.js";
import { createV13MultiplayerMigration } from "./migrations/012-create-v13-multiplayer.js";
import { createV14OperationsMigration } from "./migrations/013-create-v14-operations.js";
import { createV15SeasonsMigration } from "./migrations/014-create-v15-seasons.js";
import { addExpeditionDefinitionSnapshotsMigration } from "./migrations/015-add-expedition-definition-snapshots.js";
import { createQuestPeriodsMigration } from "./migrations/016-create-quest-periods.js";
import { createGroupTaskClaimsMigration } from "./migrations/017-create-group-task-claims.js";
import type { Migration } from "./migrations/Migration.js";
import type { AppLogger } from "../logging/AppLogger.js";

interface AppliedMigration {
  name: string;
}

export class MigrationRunner {
  private readonly migrations: Migration[] = [
    createRebornCoreMigration,
    createM2GameplayMigration,
    createM3SocialMigration,
    createM4MvpMigration,
    createEquipmentAndMartialArtsMigration,
    createExpeditionParticipantsMigration,
    createV1PlatformMigration,
    createV1IntegrationAuditMigration,
    createCavesMigration,
    createPlayerSessionsMigration,
    createV12ProfessionsMigration,
    createV13MultiplayerMigration,
    createV14OperationsMigration,
    createV15SeasonsMigration,
    addExpeditionDefinitionSnapshotsMigration,
    createQuestPeriodsMigration,
    createGroupTaskClaimsMigration,
  ];

  constructor(
    private readonly sequelize: Sequelize,
    private readonly logger: AppLogger,
  ) {}

  async up(): Promise<void> {
    const queryInterface = this.sequelize.getQueryInterface();
    const tables = await queryInterface.showAllTables();
    if (!tables.map(String).includes("schema_migrations")) {
      await queryInterface.createTable("schema_migrations", {
        name: {
          type: DataTypes.STRING(128),
          primaryKey: true,
          allowNull: false,
        },
        applied_at: { type: DataTypes.DATE, allowNull: false },
      });
    }

    const applied = await this.sequelize.query<AppliedMigration>(
      "SELECT name FROM schema_migrations",
      { type: QueryTypes.SELECT },
    );
    const appliedNames = new Set(applied.map((migration) => migration.name));

    for (const migration of this.migrations) {
      if (appliedNames.has(migration.name)) {
        continue;
      }
      this.logger.info("正在执行数据库迁移。", { migration: migration.name });
      await migration.up(queryInterface);
      await queryInterface.bulkInsert("schema_migrations", [
        {
          name: migration.name,
          applied_at: new Date(),
        },
      ]);
    }
  }
}

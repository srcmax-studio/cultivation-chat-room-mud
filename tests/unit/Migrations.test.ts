import { describe, expect, it, vi } from "vitest";
import type { QueryInterface } from "sequelize";
import { createRebornCoreMigration } from "../../src/infrastructure/database/migrations/001-create-reborn-core.js";
import { createM2GameplayMigration } from "../../src/infrastructure/database/migrations/002-create-m2-gameplay.js";
import { createM3SocialMigration } from "../../src/infrastructure/database/migrations/003-create-m3-social.js";
import { createM4MvpMigration } from "../../src/infrastructure/database/migrations/004-create-m4-mvp.js";
import { createEquipmentAndMartialArtsMigration } from "../../src/infrastructure/database/migrations/005-create-equipment-and-martial-arts.js";
import { createExpeditionParticipantsMigration } from "../../src/infrastructure/database/migrations/006-create-expedition-participants.js";
import { createV1PlatformMigration } from "../../src/infrastructure/database/migrations/007-create-v1-platform.js";
import { createV1IntegrationAuditMigration } from "../../src/infrastructure/database/migrations/008-create-v1-integration-audit.js";
import { createCavesMigration } from "../../src/infrastructure/database/migrations/009-create-caves.js";
import { createPlayerSessionsMigration } from "../../src/infrastructure/database/migrations/010-create-player-sessions.js";
import { createV12ProfessionsMigration } from "../../src/infrastructure/database/migrations/011-create-v12-professions.js";
import { createV13MultiplayerMigration } from "../../src/infrastructure/database/migrations/012-create-v13-multiplayer.js";
import { createV14OperationsMigration } from "../../src/infrastructure/database/migrations/013-create-v14-operations.js";
import { createV15SeasonsMigration } from "../../src/infrastructure/database/migrations/014-create-v15-seasons.js";

const migrations = [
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
];

function queryInterface(): {
  query: QueryInterface;
  methods: Record<string, ReturnType<typeof vi.fn>>;
  sql: ReturnType<typeof vi.fn>;
} {
  const methods: Record<string, ReturnType<typeof vi.fn>> = {};
  const sql = vi.fn().mockResolvedValue([]);
  const target = { sequelize: { query: sql } };
  const query = new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as keyof typeof object];
      const name = String(property);
      methods[name] ??= vi.fn().mockResolvedValue(undefined);
      return methods[name];
    },
  }) as unknown as QueryInterface;
  return { query, methods, sql };
}

describe("database migrations", () => {
  it("每个版本都提供唯一名称并完整执行升级与回滚定义", async () => {
    expect(new Set(migrations.map(migration => migration.name)).size).toBe(migrations.length);
    const fake = queryInterface();

    for (const migration of migrations) {
      await migration.up(fake.query);
    }
    for (const migration of [...migrations].reverse()) {
      await migration.down(fake.query);
    }

    expect(fake.methods.createTable).toHaveBeenCalledTimes(85);
    expect(fake.methods.addIndex).toHaveBeenCalled();
    expect(fake.methods.addColumn).toHaveBeenCalled();
    expect(fake.methods.dropTable).toHaveBeenCalledTimes(85);
    expect(fake.methods.removeColumn).toHaveBeenCalled();
    expect(fake.sql).toHaveBeenCalledTimes(12);
  });
});

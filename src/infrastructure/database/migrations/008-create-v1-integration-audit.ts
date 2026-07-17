import { DataTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";

async function up(q: QueryInterface): Promise<void> {
  await q.addColumn("player_groups", "storage_data", {
    type: DataTypes.TEXT("long"),
    allowNull: false,
    defaultValue: "{}",
  });
  await q.addColumn("player_groups", "tasks_data", {
    type: DataTypes.TEXT("long"),
    allowNull: false,
    defaultValue: "[]",
  });
  await q.createTable("discord_binding_audits", {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    discord_user_id: { type: DataTypes.STRING(32), allowNull: false },
    account_id: { type: DataTypes.STRING(36), allowNull: false },
    character_id: { type: DataTypes.STRING(36), allowNull: false },
    action: { type: DataTypes.STRING(16), allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" });
  await q.addIndex("discord_binding_audits", ["discord_user_id", "created_at"]);
  await q.createTable("internal_api_requests", {
    request_id: { type: DataTypes.STRING(64), primaryKey: true, allowNull: false },
    operation: { type: DataTypes.STRING(64), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    response_data: { type: DataTypes.TEXT("long"), allowNull: false },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" });
  await q.addIndex("internal_api_requests", ["expires_at"]);
}

async function down(q: QueryInterface): Promise<void> {
  await q.dropTable("internal_api_requests");
  await q.dropTable("discord_binding_audits");
  await q.removeColumn("player_groups", "tasks_data");
  await q.removeColumn("player_groups", "storage_data");
}

export const createV1IntegrationAuditMigration: Migration = {
  name: "008-create-v1-integration-audit",
  up,
  down,
};

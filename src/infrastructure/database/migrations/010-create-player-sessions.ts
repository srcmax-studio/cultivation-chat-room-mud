import { DataTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";

const options = { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" };

async function up(q: QueryInterface): Promise<void> {
  await q.createTable(
    "player_sessions",
    {
      id: {
        type: DataTypes.STRING(36),
        primaryKey: true,
        allowNull: false,
      },
      family_id: { type: DataTypes.STRING(36), allowNull: false },
      account_id: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: "accounts", key: "id" },
        onDelete: "CASCADE",
      },
      character_id: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: "characters", key: "id" },
        onDelete: "CASCADE",
      },
      token_hash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      device_name: { type: DataTypes.STRING(128), allowNull: false },
      remote_address: { type: DataTypes.STRING(128), allowNull: false },
      expires_at: { type: DataTypes.DATE, allowNull: false },
      last_used_at: { type: DataTypes.DATE, allowNull: false },
      revoked_at: { type: DataTypes.DATE, allowNull: true },
      revoke_reason: { type: DataTypes.STRING(32), allowNull: true },
      rotated_to_id: { type: DataTypes.STRING(36), allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
    },
    options,
  );
  await q.addIndex("player_sessions", ["account_id", "expires_at"]);
  await q.addIndex("player_sessions", ["family_id", "created_at"]);
  await q.addIndex("player_sessions", ["token_hash"], { unique: true });
}

async function down(q: QueryInterface): Promise<void> {
  await q.dropTable("player_sessions");
}

export const createPlayerSessionsMigration: Migration = {
  name: "010-create-player-sessions",
  up,
  down,
};

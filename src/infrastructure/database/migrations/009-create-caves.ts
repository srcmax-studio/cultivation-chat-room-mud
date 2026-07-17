import { DataTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";

const options = { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" };

async function up(q: QueryInterface): Promise<void> {
  await q.createTable(
    "character_caves",
    {
      character_id: {
        type: DataTypes.STRING(36),
        primaryKey: true,
        allowNull: false,
        references: { model: "characters", key: "id" },
        onDelete: "CASCADE",
      },
      definition_id: { type: DataTypes.STRING(64), allowNull: false },
      level: { type: DataTypes.INTEGER, allowNull: false },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
    },
    options,
  );
  await q.createTable(
    "cave_operations",
    {
      id: {
        type: DataTypes.STRING(36),
        primaryKey: true,
        allowNull: false,
      },
      character_id: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: "characters", key: "id" },
        onDelete: "CASCADE",
      },
      request_id: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: true,
      },
      action: { type: DataTypes.STRING(16), allowNull: false },
      from_level: { type: DataTypes.INTEGER, allowNull: false },
      to_level: { type: DataTypes.INTEGER, allowNull: false },
      ledger_transaction_id: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: "ledger_transactions", key: "id" },
      },
      created_at: { type: DataTypes.DATE, allowNull: false },
    },
    options,
  );
  await q.addIndex("cave_operations", ["character_id", "created_at"]);
}

async function down(q: QueryInterface): Promise<void> {
  await q.dropTable("cave_operations");
  await q.dropTable("character_caves");
}

export const createCavesMigration: Migration = {
  name: "009-create-caves",
  up,
  down,
};

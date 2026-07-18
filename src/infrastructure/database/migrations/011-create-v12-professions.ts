import { DataTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";

const options = { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" };
const id = { type: DataTypes.STRING(36), primaryKey: true, allowNull: false };
const character = {
  type: DataTypes.STRING(36),
  allowNull: false,
  references: { model: "characters", key: "id" },
  onDelete: "CASCADE",
};
const timestamps = {
  created_at: { type: DataTypes.DATE, allowNull: false },
  updated_at: { type: DataTypes.DATE, allowNull: false },
};

async function up(q: QueryInterface): Promise<void> {
  await q.addColumn("crafting_jobs", "definition_data", {
    type: DataTypes.TEXT("long"),
    allowNull: true,
  });

  await q.createTable("gathering_jobs", {
    id,
    character_id: character,
    zone_id: { type: DataTypes.STRING(64), allowNull: false },
    node_id: { type: DataTypes.STRING(64), allowNull: false },
    profession_id: { type: DataTypes.STRING(64), allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    seed: { type: DataTypes.STRING(64), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    definition_data: { type: DataTypes.TEXT("long"), allowNull: false },
    result_data: { type: DataTypes.TEXT("long"), allowNull: true },
    started_at: { type: DataTypes.DATE, allowNull: false },
    completes_at: { type: DataTypes.DATE, allowNull: false },
    settled_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps,
  }, options);
  await q.addIndex("gathering_jobs", ["character_id", "status"]);
  await q.addIndex("gathering_jobs", ["status", "completes_at"]);

  await q.createTable("loot_rolls", {
    id,
    character_id: character,
    loot_table_id: { type: DataTypes.STRING(64), allowNull: false },
    context_type: { type: DataTypes.STRING(32), allowNull: false },
    context_id: { type: DataTypes.STRING(96), allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    seed: { type: DataTypes.STRING(64), allowNull: false },
    result_data: { type: DataTypes.TEXT("long"), allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, options);
  await q.addIndex("loot_rolls", ["character_id", "loot_table_id", "created_at"]);

  await q.createTable("loot_pity_counters", {
    id,
    character_id: character,
    loot_table_id: { type: DataTypes.STRING(64), allowNull: false },
    misses: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    ...timestamps,
  }, options);
  await q.addIndex("loot_pity_counters", ["character_id", "loot_table_id"], { unique: true });

  await q.createTable("production_order_claims", {
    id,
    character_id: character,
    order_id: { type: DataTypes.STRING(64), allowNull: false },
    period_key: { type: DataTypes.STRING(64), allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    input_data: { type: DataTypes.TEXT("long"), allowNull: false },
    reward_data: { type: DataTypes.TEXT("long"), allowNull: false },
    result_data: { type: DataTypes.TEXT("long"), allowNull: false },
    ledger_transaction_id: { type: DataTypes.STRING(36), allowNull: false },
    claimed_at: { type: DataTypes.DATE, allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, options);
  await q.addIndex("production_order_claims", ["character_id", "order_id", "period_key"], {
    unique: true,
  });
}

async function down(q: QueryInterface): Promise<void> {
  await q.dropTable("production_order_claims");
  await q.dropTable("loot_pity_counters");
  await q.dropTable("loot_rolls");
  await q.dropTable("gathering_jobs");
  await q.removeColumn("crafting_jobs", "definition_data");
}

export const createV12ProfessionsMigration: Migration = {
  name: "011-create-v12-professions",
  up,
  down,
};

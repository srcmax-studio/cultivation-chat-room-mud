import { DataTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";
const o = { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" },
  id = { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
  ch = {
    type: DataTypes.STRING(36),
    allowNull: false,
    references: { model: "characters", key: "id" },
    onDelete: "CASCADE",
  },
  ts = {
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  };
async function up(q: QueryInterface): Promise<void> {
  await q.createTable(
    "combat_instances",
    {
      id,
      type: { type: DataTypes.STRING(24), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      challenger_id: ch,
      opponent_id: { ...ch, allowNull: true },
      seed: { type: DataTypes.STRING(64), allowNull: false },
      challenger_tactic: { type: DataTypes.STRING(16), allowNull: false },
      opponent_tactic: { type: DataTypes.STRING(16), allowNull: false },
      snapshot_data: { type: DataTypes.TEXT("long"), allowNull: false },
      round_log_data: { type: DataTypes.TEXT("long"), allowNull: false },
      result_data: { type: DataTypes.TEXT, allowNull: true },
      resolved_at: { type: DataTypes.DATE, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
    },
    o,
  );
  await q.createTable(
    "ranked_profiles",
    {
      character_id: { ...ch, primaryKey: true },
      season_id: { type: DataTypes.STRING(32), allowNull: false },
      points: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1000 },
      wins: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      losses: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      tactic: { type: DataTypes.STRING(16), allowNull: false },
      ...ts,
    },
    o,
  );
  await q.createTable(
    "expedition_instances",
    {
      id,
      definition_id: { type: DataTypes.STRING(64), allowNull: false },
      character_id: ch,
      status: { type: DataTypes.STRING(16), allowNull: false },
      seed: { type: DataTypes.STRING(64), allowNull: false },
      party_data: { type: DataTypes.TEXT, allowNull: false },
      explored_data: { type: DataTypes.TEXT("long"), allowNull: false },
      started_at: { type: DataTypes.DATE, allowNull: false },
      deadline_at: { type: DataTypes.DATE, allowNull: false },
      settled_at: { type: DataTypes.DATE, allowNull: true },
      result_data: { type: DataTypes.TEXT, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
    },
    o,
  );
  await q.createTable(
    "server_history",
    {
      id,
      event_type: { type: DataTypes.STRING(32), allowNull: false },
      actor_character_id: { ...ch, allowNull: true },
      reference_id: { type: DataTypes.STRING(64), allowNull: false },
      summary: { type: DataTypes.TEXT, allowNull: false },
      metadata: { type: DataTypes.TEXT, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
    },
    o,
  );
  await q.addIndex("server_history", ["event_type", "reference_id"], {
    unique: true,
  });
  await q.createTable(
    "companies",
    {
      id,
      name: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      founder_id: ch,
      industry_id: { type: DataTypes.STRING(64), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      ...ts,
    },
    o,
  );
  await q.createTable(
    "company_members",
    {
      id,
      company_id: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: "companies", key: "id" },
        onDelete: "CASCADE",
      },
      character_id: ch,
      role: { type: DataTypes.STRING(16), allowNull: false },
      ...ts,
    },
    o,
  );
  await q.addIndex("company_members", ["character_id"], {
    unique: true,
  });
  await q.createTable(
    "company_investments",
    {
      id,
      company_id: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: "companies", key: "id" },
      },
      character_id: ch,
      amount: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
      ledger_transaction_id: {
        type: DataTypes.STRING(36),
        allowNull: false,
        unique: true,
      },
      created_at: { type: DataTypes.DATE, allowNull: false },
    },
    o,
  );
  await q.createTable(
    "company_orders",
    {
      id,
      company_id: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: "companies", key: "id" },
      },
      character_id: ch,
      amount: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
      request_id: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: true,
      },
      seed: { type: DataTypes.STRING(64), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      completes_at: { type: DataTypes.DATE, allowNull: false },
      result_amount: { type: DataTypes.DECIMAL(65, 0), allowNull: true },
      settled_at: { type: DataTypes.DATE, allowNull: true },
      ...ts,
    },
    o,
  );
}
async function down(q: QueryInterface): Promise<void> {
  for (const t of [
    "company_orders",
    "company_investments",
    "company_members",
    "companies",
    "server_history",
    "expedition_instances",
    "ranked_profiles",
    "combat_instances",
  ])
    await q.dropTable(t);
}
export const createM4MvpMigration: Migration = {
  name: "004-create-m4-mvp",
  up,
  down,
};

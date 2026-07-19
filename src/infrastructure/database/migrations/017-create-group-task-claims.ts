import { DataTypes, QueryTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";

interface IndexField {
  attribute?: string;
  name?: string;
}

interface IndexDescription {
  name?: string;
  unique?: boolean;
  fields?: IndexField[];
}

const COLUMNS = {
  id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
  run_id: { type: DataTypes.STRING(64), allowNull: false },
  group_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
    references: { model: "player_groups", key: "id" },
    onUpdate: "CASCADE",
    onDelete: "RESTRICT",
  },
  quest_id: { type: DataTypes.STRING(64), allowNull: false },
  character_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
    references: { model: "characters", key: "id" },
    onUpdate: "CASCADE",
    onDelete: "RESTRICT",
  },
  quest_instance_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
    references: { model: "quest_instances", key: "id" },
    onUpdate: "CASCADE",
    onDelete: "RESTRICT",
  },
  ledger_transaction_id: {
    type: DataTypes.STRING(36),
    allowNull: true,
    references: { model: "ledger_transactions", key: "id" },
    onUpdate: "CASCADE",
    onDelete: "RESTRICT",
  },
  request_id: { type: DataTypes.STRING(64), allowNull: false },
  claimed_at: { type: DataTypes.DATE, allowNull: false },
};

function tableName(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "tableName" in value) {
    return String((value as { tableName: unknown }).tableName);
  }
  return String(value);
}

async function hasTable(query: QueryInterface): Promise<boolean> {
  const tables = await query.showAllTables() as unknown;
  return Array.isArray(tables) && tables.map(tableName).includes("group_task_claims");
}

function indexFields(index: IndexDescription): string[] {
  return (index.fields ?? []).map(field => String(field.attribute ?? field.name ?? ""));
}

async function ensureIndex(
  query: QueryInterface,
  fields: string[],
  name: string,
  unique = false,
): Promise<void> {
  const raw = await query.showIndex("group_task_claims") as unknown;
  const indexes = Array.isArray(raw) ? raw as IndexDescription[] : [];
  const existing = indexes.find(index => index.name === name);
  if (existing) {
    if (Boolean(existing.unique) !== unique || indexFields(existing).join("|") !== fields.join("|")) {
      throw new Error(`索引 ${name} 已存在但定义不兼容，无法安全续跑 migration 017。`);
    }
    return;
  }
  await query.addIndex("group_task_claims", fields, { name, unique });
}

async function up(query: QueryInterface): Promise<void> {
  if (!(await hasTable(query))) {
    await query.createTable(
      "group_task_claims",
      COLUMNS,
      { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" },
    );
  } else {
    const columns = await query.describeTable("group_task_claims");
    const missing = Object.keys(COLUMNS).filter(column => !columns[column]);
    if (missing.length) {
      throw new Error(
        `group_task_claims 已存在但缺少列 ${missing.join("、")}，无法安全续跑 migration 017。`,
      );
    }
  }
  await ensureIndex(query, ["run_id", "character_id"], "uq_group_task_claims_run_character", true);
  await ensureIndex(query, ["quest_instance_id"], "uq_group_task_claims_quest_instance", true);
  await ensureIndex(query, ["request_id"], "uq_group_task_claims_request", true);
  await ensureIndex(query, ["group_id", "quest_id"], "idx_group_task_claims_group_quest");
}

async function down(query: QueryInterface): Promise<void> {
  if (!(await hasTable(query))) return;
  const row = await query.sequelize.query<{ total: string | number }>(
    "SELECT COUNT(*) AS total FROM `group_task_claims`",
    { type: QueryTypes.SELECT, plain: true },
  );
  if (Number(row?.total ?? 0) > 0) {
    throw new Error("migration 017 已存在群任务领取凭据，拒绝破坏性降级。");
  }
  await query.dropTable("group_task_claims");
}

export const createGroupTaskClaimsMigration: Migration = {
  name: "017-create-group-task-claims",
  up,
  down,
};

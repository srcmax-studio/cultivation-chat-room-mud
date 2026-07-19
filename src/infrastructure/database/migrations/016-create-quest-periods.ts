import {
  DataTypes,
  QueryTypes,
  type QueryInterface,
} from "sequelize";
import type { Migration } from "./Migration.js";

interface DescribedColumn {
  type?: string;
  allowNull?: boolean;
  defaultValue?: unknown;
  primaryKey?: boolean;
}

interface IndexField {
  attribute?: string;
  name?: string;
}

interface IndexDescription {
  name?: string;
  unique?: boolean;
  fields?: IndexField[];
}

interface ForeignKeyDescription {
  constraintName?: string;
  columnName?: string;
  referencedTableName?: string;
  referencedColumnName?: string;
}

const options = { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" };

interface ColumnDefinition {
  type: unknown;
  allowNull?: boolean;
  defaultValue?: unknown;
  primaryKey?: boolean;
}

function compatibleType(actualValue: unknown, expectedValue: unknown): boolean {
  const actual = String(actualValue ?? "").toUpperCase().replaceAll(" ", "");
  const expected = String(expectedValue ?? "").toUpperCase().replaceAll(" ", "");
  if (expected.startsWith("VARCHAR")) return actual.startsWith(expected);
  if (expected.includes("LONGTEXT")) return actual.includes("LONGTEXT");
  if (expected.includes("DATETIME")) return actual.includes("DATETIME");
  if (expected.includes("INTEGER")) return actual.includes("INT");
  return actual.includes(expected);
}

function assertColumnCompatible(
  table: string,
  name: string,
  existing: DescribedColumn,
  definition: ColumnDefinition,
  options: { allowNullableDuringBackfill?: boolean } = {},
): void {
  const expected = definition as {
    type?: unknown;
    allowNull?: boolean;
    defaultValue?: unknown;
    primaryKey?: boolean;
  };
  const nullCompatible = existing.allowNull === expected.allowNull ||
    (options.allowNullableDuringBackfill && existing.allowNull === true && expected.allowNull === false);
  const defaultCompatible = expected.defaultValue === undefined ||
    String(existing.defaultValue ?? "") === String(expected.defaultValue);
  const primaryKeyCompatible = expected.primaryKey !== true || existing.primaryKey === true;
  if (
    !compatibleType(existing.type, expected.type) ||
    !nullCompatible ||
    !defaultCompatible ||
    !primaryKeyCompatible
  ) {
    throw new Error(
      `${table}.${name} 已存在但类型、可空性或默认值不兼容，无法安全续跑 migration 016。`,
    );
  }
}

const QUEST_PERIOD_COLUMNS: Record<string, ColumnDefinition> = {
  id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
  quest_id: { type: DataTypes.STRING(64), allowNull: false },
  period_key: { type: DataTypes.STRING(128), allowNull: false },
  period: { type: DataTypes.STRING(16), allowNull: false },
  timezone: { type: DataTypes.STRING(64), allowNull: false },
  season_id: { type: DataTypes.STRING(64), allowNull: true },
  seed: { type: DataTypes.STRING(64), allowNull: false },
  starts_at: { type: DataTypes.DATE, allowNull: false },
  ends_at: { type: DataTypes.DATE, allowNull: false },
  definition_data: { type: DataTypes.TEXT("long"), allowNull: false },
  status: { type: DataTypes.STRING(16), allowNull: false },
  closed_at: { type: DataTypes.DATE, allowNull: true },
  closed_by_operation_id: { type: DataTypes.STRING(36), allowNull: true },
  created_at: { type: DataTypes.DATE, allowNull: false },
  updated_at: { type: DataTypes.DATE, allowNull: false },
};

const QUEST_INSTANCE_PERIOD_COLUMNS = [
  "period_id",
  "period_key",
  "seed",
  "definition_data",
  "result_data",
  "submit_request_id",
  "submit_attempts",
  "expired_at",
  "expired_by_operation_id",
  "status_before_expiry",
  "restored_at",
] as const;

function tableName(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const candidate = value as { tableName?: unknown };
    if (typeof candidate.tableName === "string") return candidate.tableName;
  }
  return String(value);
}

async function hasTable(q: QueryInterface, name: string): Promise<boolean> {
  const tables = await q.showAllTables() as unknown;
  return Array.isArray(tables) && tables.map(tableName).includes(name);
}

async function columns(q: QueryInterface, table: string): Promise<Record<string, DescribedColumn>> {
  return await q.describeTable(table) as Record<string, DescribedColumn>;
}

async function indexes(q: QueryInterface, table: string): Promise<IndexDescription[]> {
  const found = await q.showIndex(table) as unknown;
  return Array.isArray(found) ? found as IndexDescription[] : [];
}

function indexFields(index: IndexDescription): string[] {
  return (index.fields ?? []).map(field => String(field.attribute ?? field.name ?? ""));
}

async function ensureIndex(
  q: QueryInterface,
  table: string,
  fields: string[],
  name: string,
  unique = false,
): Promise<void> {
  const found = await indexes(q, table);
  const named = found.find(index => index.name === name);
  if (named) {
    if (Boolean(named.unique) !== unique || indexFields(named).join("|") !== fields.join("|")) {
      throw new Error(`索引 ${name} 已存在但定义不兼容，无法安全续跑 migration 016。`);
    }
    return;
  }
  await q.addIndex(table, fields, { name, unique });
}

async function ensureColumn(
  q: QueryInterface,
  table: string,
  name: string,
  definition: ColumnDefinition,
): Promise<void> {
  const described = await columns(q, table);
  if (described[name]) {
    assertColumnCompatible(table, name, described[name], definition);
    return;
  }
  await q.addColumn(table, name, definition as never);
}

async function ensureQuestPeriodTable(q: QueryInterface): Promise<void> {
  if (!(await hasTable(q, "quest_periods"))) {
    await q.createTable("quest_periods", QUEST_PERIOD_COLUMNS as never, options);
  } else {
    const described = await columns(q, "quest_periods");
    const required = Object.keys(QUEST_PERIOD_COLUMNS);
    const missing = required.filter(name => !described[name]);
    if (missing.length) {
      throw new Error(
        `quest_periods 已存在但缺少列 ${missing.join(", ")}，无法安全续跑 migration 016。`,
      );
    }
    for (const [name, definition] of Object.entries(QUEST_PERIOD_COLUMNS)) {
      assertColumnCompatible("quest_periods", name, described[name]!, definition);
    }
  }
  await ensureIndex(q, "quest_periods", ["quest_id", "period_key"], "uq_quest_periods_quest_period", true);
  await ensureIndex(q, "quest_periods", ["status", "ends_at"], "idx_quest_periods_status_end");
  await ensureIndex(q, "quest_periods", ["season_id", "status"], "idx_quest_periods_season_status");
}

async function ensureInstanceColumns(q: QueryInterface): Promise<void> {
  await ensureColumn(q, "quest_instances", "period_id", {
    type: DataTypes.STRING(36), allowNull: true,
  });
  const beforePeriodKey = await columns(q, "quest_instances");
  if (!beforePeriodKey.period_key) {
    await q.addColumn("quest_instances", "period_key", {
      type: DataTypes.STRING(128), allowNull: true, defaultValue: "LEGACY",
    });
  } else {
    assertColumnCompatible(
      "quest_instances",
      "period_key",
      beforePeriodKey.period_key,
      { type: DataTypes.STRING(128), allowNull: false },
      { allowNullableDuringBackfill: true },
    );
  }
  await q.sequelize.query(
    "UPDATE `quest_instances` SET `period_key` = 'LEGACY' WHERE `period_key` IS NULL",
  );
  await q.changeColumn("quest_instances", "period_key", {
    type: DataTypes.STRING(128), allowNull: false,
  });
  await ensureColumn(q, "quest_instances", "seed", {
    type: DataTypes.STRING(64), allowNull: true,
  });
  await ensureColumn(q, "quest_instances", "definition_data", {
    type: DataTypes.TEXT("long"), allowNull: true,
  });
  await ensureColumn(q, "quest_instances", "result_data", {
    type: DataTypes.TEXT("long"), allowNull: true,
  });
  await ensureColumn(q, "quest_instances", "submit_request_id", {
    type: DataTypes.STRING(64), allowNull: true,
  });
  await ensureColumn(q, "quest_instances", "submit_attempts", {
    type: DataTypes.INTEGER, allowNull: false, defaultValue: 0,
  });
  await ensureColumn(q, "quest_instances", "expired_at", {
    type: DataTypes.DATE, allowNull: true,
  });
  await ensureColumn(q, "quest_instances", "expired_by_operation_id", {
    type: DataTypes.STRING(36), allowNull: true,
  });
  await ensureColumn(q, "quest_instances", "status_before_expiry", {
    type: DataTypes.STRING(16), allowNull: true,
  });
  await ensureColumn(q, "quest_instances", "restored_at", {
    type: DataTypes.DATE, allowNull: true,
  });
}

async function ensureInstanceForeignKey(q: QueryInterface): Promise<void> {
  const raw = await q.getForeignKeyReferencesForTable("quest_instances") as unknown;
  const references = Array.isArray(raw) ? raw as ForeignKeyDescription[] : [];
  const named = references.find(reference =>
    reference.constraintName === "fk_quest_instances_period");
  if (named && !(
    named.columnName === "period_id" &&
    named.referencedTableName === "quest_periods" &&
    named.referencedColumnName === "id"
  )) {
    throw new Error(
      "外键 fk_quest_instances_period 已存在但目标不兼容，无法安全续跑 migration 016。",
    );
  }
  const matching = named ?? references.find(reference =>
    reference.columnName === "period_id" &&
    reference.referencedTableName === "quest_periods" &&
    reference.referencedColumnName === "id");
  if (matching) return;
  await q.addConstraint("quest_instances", {
    name: "fk_quest_instances_period",
    type: "foreign key",
    fields: ["period_id"],
    references: { table: "quest_periods", field: "id" },
    onDelete: "RESTRICT",
    onUpdate: "CASCADE",
  });
}

async function up(q: QueryInterface): Promise<void> {
  await ensureQuestPeriodTable(q);
  await ensureInstanceColumns(q);

  // 先建立三列唯一保护，再移除旧两列唯一键，避免 DDL 自动提交造成无保护窗口。
  await ensureIndex(
    q,
    "quest_instances",
    ["character_id", "quest_id", "period_key"],
    "uq_quest_instances_character_quest_period",
    true,
  );
  const found = await indexes(q, "quest_instances");
  for (const index of found) {
    if (
      index.name &&
      index.name !== "PRIMARY" &&
      index.name !== "uq_quest_instances_character_quest_period" &&
      Boolean(index.unique) &&
      indexFields(index).join("|") === "character_id|quest_id"
    ) await q.removeIndex("quest_instances", index.name);
  }

  await ensureIndex(q, "quest_instances", ["submit_request_id"], "uq_quest_instances_submit_request", true);
  await ensureIndex(q, "quest_instances", ["character_id", "status"], "idx_quest_instances_character_status");
  await ensureIndex(q, "quest_instances", ["period_id", "status"], "idx_quest_instances_period_status");
  await ensureIndex(
    q,
    "quest_instances",
    ["status", "character_id", "quest_id"],
    "idx_quest_instances_status_character_quest",
  );
  await ensureInstanceForeignKey(q);
}

async function scalar(q: QueryInterface, sql: string, field: string): Promise<number> {
  const rows = await q.sequelize.query<Record<string, string | number>>(
    sql,
    { type: QueryTypes.SELECT },
  );
  return Number(rows[0]?.[field] ?? 0);
}

async function assertDownSafe(q: QueryInterface): Promise<void> {
  if (await hasTable(q, "quest_periods")) {
    const total = await scalar(q, "SELECT COUNT(*) AS total FROM `quest_periods`", "total");
    if (total > 0) throw new Error("migration 016 已存在任务周期历史，拒绝破坏性降级。");
  }
  const described = await columns(q, "quest_instances");
  const predicates: string[] = [];
  if (described.period_key) {
    predicates.push("`period_key` IS NULL", "`period_key` <> 'LEGACY'");
  }
  for (const column of [
    "period_id", "seed", "definition_data", "result_data", "submit_request_id",
    "expired_at", "expired_by_operation_id", "status_before_expiry", "restored_at",
  ]) if (described[column]) predicates.push(`\`${column}\` IS NOT NULL`);
  if (described.submit_attempts) predicates.push("`submit_attempts` <> 0");
  const adopted = predicates.length
    ? await scalar(
        q,
        `SELECT COUNT(*) AS total FROM \`quest_instances\` WHERE ${predicates.join(" OR ")}`,
        "total",
      )
    : 0;
  if (adopted > 0) {
    throw new Error("migration 016 已有采用、幂等或过期状态，拒绝破坏性降级。");
  }
  const histories = await scalar(
    q,
    "SELECT COUNT(*) AS total FROM (SELECT 1 FROM `quest_instances` GROUP BY `character_id`, `quest_id` HAVING COUNT(*) > 1) AS histories",
    "total",
  );
  if (histories > 0) throw new Error("migration 016 已存在多周期任务实例，拒绝破坏性降级。");
}

async function removeNamedIndex(q: QueryInterface, table: string, name: string): Promise<void> {
  if ((await indexes(q, table)).some(index => index.name === name)) {
    await q.removeIndex(table, name);
  }
}

async function down(q: QueryInterface): Promise<void> {
  const described = await columns(q, "quest_instances");
  const hasNewColumns = QUEST_INSTANCE_PERIOD_COLUMNS.some(column => described[column]);
  if (hasNewColumns || await hasTable(q, "quest_periods")) await assertDownSafe(q);
  if (!hasNewColumns) {
    if (await hasTable(q, "quest_periods")) await q.dropTable("quest_periods");
    return;
  }

  const found = await indexes(q, "quest_instances");
  const hasLegacyUnique = found.some(index =>
    Boolean(index.unique) && indexFields(index).join("|") === "character_id|quest_id");
  if (!hasLegacyUnique) {
    await q.addIndex("quest_instances", ["character_id", "quest_id"], {
      name: "uq_quest_instances_character_quest_legacy",
      unique: true,
    });
  }

  const rawReferences = await q.getForeignKeyReferencesForTable("quest_instances") as unknown;
  const references = Array.isArray(rawReferences)
    ? rawReferences as ForeignKeyDescription[]
    : [];
  const foreignKey = references.find(reference =>
    reference.constraintName === "fk_quest_instances_period" ||
    reference.columnName === "period_id");
  if (foreignKey?.constraintName) {
    await q.removeConstraint("quest_instances", foreignKey.constraintName);
  }
  for (const name of [
    "uq_quest_instances_character_quest_period",
    "uq_quest_instances_submit_request",
    "idx_quest_instances_character_status",
    "idx_quest_instances_period_status",
    "idx_quest_instances_status_character_quest",
  ]) await removeNamedIndex(q, "quest_instances", name);

  for (const column of [...QUEST_INSTANCE_PERIOD_COLUMNS].reverse()) {
    if ((await columns(q, "quest_instances"))[column]) {
      await q.removeColumn("quest_instances", column);
    }
  }
  if (await hasTable(q, "quest_periods")) await q.dropTable("quest_periods");
}

export const createQuestPeriodsMigration: Migration = {
  name: "016-create-quest-periods",
  up,
  down,
};

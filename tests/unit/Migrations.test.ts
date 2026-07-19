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
import { addExpeditionDefinitionSnapshotsMigration } from "../../src/infrastructure/database/migrations/015-add-expedition-definition-snapshots.js";
import { createQuestPeriodsMigration } from "../../src/infrastructure/database/migrations/016-create-quest-periods.js";
import { createGroupTaskClaimsMigration } from "../../src/infrastructure/database/migrations/017-create-group-task-claims.js";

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
  addExpeditionDefinitionSnapshotsMigration,
  createQuestPeriodsMigration,
  createGroupTaskClaimsMigration,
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
      methods[name] ??= vi.fn().mockResolvedValue(
        name === "describeTable" ? {} : undefined,
      );
      return methods[name];
    },
  }) as unknown as QueryInterface;
  return { query, methods, sql };
}

function statefulQuestMigration(options: {
  periodRows?: number;
  adoptedRows?: number;
  historyGroups?: number;
} = {}): {
  query: QueryInterface;
  methods: Record<string, ReturnType<typeof vi.fn>>;
  columns: Map<string, Record<string, { type: string; allowNull?: boolean; defaultValue?: unknown; primaryKey?: boolean }>>;
  indexes: Map<string, Array<{ name: string; unique: boolean; fields: Array<{ attribute: string }> }>>;
  foreignKeys: Array<{
    constraintName: string;
    columnName: string;
    referencedTableName: string;
    referencedColumnName: string;
  }>;
} {
  const methods: Record<string, ReturnType<typeof vi.fn>> = {};
  const tables = new Set(["quest_instances"]);
  const columns = new Map<string, Record<string, {
    type: string;
    allowNull?: boolean;
    defaultValue?: unknown;
    primaryKey?: boolean;
  }>>([["quest_instances", {
    id: { type: "VARCHAR(36)", allowNull: false },
    character_id: { type: "VARCHAR(36)", allowNull: false },
    quest_id: { type: "VARCHAR(64)", allowNull: false },
    status: { type: "VARCHAR(16)", allowNull: false },
  }]]);
  const indexes = new Map<string, Array<{
    name: string;
    unique: boolean;
    fields: Array<{ attribute: string }>;
  }>>([["quest_instances", [{
    name: "generated_old_quest_unique",
    unique: true,
    fields: [{ attribute: "character_id" }, { attribute: "quest_id" }],
  }]]]);
  const foreignKeys: Array<{
    constraintName: string;
    columnName: string;
    referencedTableName: string;
    referencedColumnName: string;
  }> = [];
  const describe = (definition: Record<string, unknown>) => ({
    type: String(definition.type),
    allowNull: definition.allowNull as boolean | undefined,
    defaultValue: definition.defaultValue,
    primaryKey: definition.primaryKey as boolean | undefined,
  });
  const method = (name: string, implementation: (...args: any[]) => unknown) =>
    methods[name] ??= vi.fn(implementation);
  const sql = vi.fn(async (statement: string) => {
    if (statement.includes("FROM `quest_periods`")) {
      return [{ total: options.periodRows ?? 0 }];
    }
    if (statement.includes("AS histories")) {
      return [{ total: options.historyGroups ?? 0 }];
    }
    if (statement.includes("FROM `quest_instances` WHERE")) {
      return [{ total: options.adoptedRows ?? 0 }];
    }
    return [];
  });
  const target = { sequelize: { query: sql } };
  const query = new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as keyof typeof object];
      switch (String(property)) {
        case "showAllTables": return method("showAllTables", async () => [...tables]);
        case "describeTable": return method("describeTable", async (table: string) => columns.get(table) ?? {});
        case "createTable": return method("createTable", async (table: string, definitions: Record<string, Record<string, unknown>>) => {
          tables.add(table);
          columns.set(table, Object.fromEntries(
            Object.entries(definitions).map(([name, definition]) => [name, describe(definition)]),
          ));
          indexes.set(table, []);
        });
        case "dropTable": return method("dropTable", async (table: string) => {
          tables.delete(table);
          columns.delete(table);
          indexes.delete(table);
        });
        case "addColumn": return method("addColumn", async (table: string, name: string, definition: Record<string, unknown>) => {
          const values = columns.get(table) ?? {};
          values[name] = describe(definition);
          columns.set(table, values);
        });
        case "changeColumn": return method("changeColumn", async (table: string, name: string, definition: Record<string, unknown>) => {
          const values = columns.get(table) ?? {};
          values[name] = describe(definition);
          columns.set(table, values);
        });
        case "removeColumn": return method("removeColumn", async (table: string, name: string) => {
          delete (columns.get(table) ?? {})[name];
        });
        case "showIndex": return method("showIndex", async (table: string) => indexes.get(table) ?? []);
        case "addIndex": return method("addIndex", async (table: string, fields: string[], input: { name: string; unique?: boolean }) => {
          const values = indexes.get(table) ?? [];
          values.push({
            name: input.name,
            unique: Boolean(input.unique),
            fields: fields.map(attribute => ({ attribute })),
          });
          indexes.set(table, values);
        });
        case "removeIndex": return method("removeIndex", async (table: string, name: string) => {
          indexes.set(table, (indexes.get(table) ?? []).filter(index => index.name !== name));
        });
        case "getForeignKeyReferencesForTable": return method("getForeignKeyReferencesForTable", async () => foreignKeys);
        case "addConstraint": return method("addConstraint", async (_table: string, input: {
          name: string;
          fields: string[];
          references: { table: string; field: string };
        }) => {
          foreignKeys.push({
            constraintName: input.name,
            columnName: input.fields[0]!,
            referencedTableName: input.references.table,
            referencedColumnName: input.references.field,
          });
        });
        case "removeConstraint": return method("removeConstraint", async (_table: string, name: string) => {
          const index = foreignKeys.findIndex(key => key.constraintName === name);
          if (index >= 0) foreignKeys.splice(index, 1);
        });
        default: return method(String(property), async () => undefined);
      }
    },
  }) as unknown as QueryInterface;
  return { query, methods, columns, indexes, foreignKeys };
}

describe("database migrations", () => {
  it("每个版本都提供唯一名称并完整执行升级与回滚定义", async () => {
    expect(new Set(migrations.map(migration => migration.name)).size).toBe(migrations.length);
    const fake = queryInterface();

    for (const migration of migrations) {
      await migration.up(fake.query);
    }
    fake.methods.describeTable.mockResolvedValue({
      definition_data: { type: "LONGTEXT", allowNull: true },
    });
    for (const migration of [...migrations].reverse()) {
      await migration.down(fake.query);
    }

    expect(fake.methods.createTable).toHaveBeenCalledTimes(87);
    expect(fake.methods.addIndex).toHaveBeenCalled();
    expect(fake.methods.addColumn).toHaveBeenCalled();
    expect(fake.methods.dropTable).toHaveBeenCalledTimes(85);
    expect(fake.methods.removeColumn).toHaveBeenCalled();
    expect(fake.sql).toHaveBeenCalledTimes(15);
  });

  it("015 在 DDL 已提交但版本记录未写入后可安全重跑", async () => {
    const fake = queryInterface();
    fake.methods.describeTable = vi.fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        definition_data: { type: "LONGTEXT", allowNull: true },
      });

    await addExpeditionDefinitionSnapshotsMigration.up(fake.query);
    await addExpeditionDefinitionSnapshotsMigration.up(fake.query);

    expect(fake.methods.describeTable).toHaveBeenNthCalledWith(
      1,
      "expedition_instances",
    );
    expect(fake.methods.describeTable).toHaveBeenNthCalledWith(
      2,
      "expedition_instances",
    );
    expect(fake.methods.addColumn).toHaveBeenCalledTimes(1);
    const [table, column, definition] = fake.methods.addColumn.mock.calls[0]!;
    expect(table).toBe("expedition_instances");
    expect(column).toBe("definition_data");
    expect(String((definition as { type: unknown }).type)).toBe("LONGTEXT");
    expect(definition).toMatchObject({ allowNull: true });
  });

  it("015 拒绝复用不兼容列并让 down 本身可重入", async () => {
    const incompatible = queryInterface();
    incompatible.methods.describeTable = vi.fn().mockResolvedValue({
      definition_data: { type: "TEXT", allowNull: false },
    });
    incompatible.methods.addColumn = vi.fn();
    await expect(
      addExpeditionDefinitionSnapshotsMigration.up(incompatible.query),
    ).rejects.toThrow(/可空 LONGTEXT/u);
    expect(incompatible.methods.addColumn).not.toHaveBeenCalled();

    const fake = queryInterface();
    fake.methods.describeTable = vi.fn()
      .mockResolvedValueOnce({
        definition_data: { type: "LONGTEXT", allowNull: true },
      })
      .mockResolvedValueOnce({});
    await addExpeditionDefinitionSnapshotsMigration.down(fake.query);
    await addExpeditionDefinitionSnapshotsMigration.down(fake.query);
    expect(fake.methods.removeColumn).toHaveBeenCalledTimes(1);
    expect(fake.methods.removeColumn).toHaveBeenCalledWith(
      "expedition_instances",
      "definition_data",
    );
  });

  it("016 在 MariaDB DDL 任一步骤提交后都可重入并按字段移除旧唯一键", async () => {
    const fake = statefulQuestMigration();
    await createQuestPeriodsMigration.up(fake.query);
    const createCalls = fake.methods.createTable.mock.calls.length;
    const columnCalls = fake.methods.addColumn.mock.calls.length;
    const indexCalls = fake.methods.addIndex.mock.calls.length;
    const constraintCalls = fake.methods.addConstraint.mock.calls.length;

    await createQuestPeriodsMigration.up(fake.query);

    expect(fake.methods.createTable).toHaveBeenCalledTimes(createCalls);
    expect(fake.methods.addColumn).toHaveBeenCalledTimes(columnCalls);
    expect(fake.methods.addIndex).toHaveBeenCalledTimes(indexCalls);
    expect(fake.methods.addConstraint).toHaveBeenCalledTimes(constraintCalls);
    expect(fake.columns.get("quest_instances")?.period_key).toMatchObject({
      type: "VARCHAR(128)",
      allowNull: false,
      defaultValue: undefined,
    });
    expect(fake.indexes.get("quest_instances")?.map(index => index.name)).toEqual(
      expect.arrayContaining([
        "uq_quest_instances_character_quest_period",
        "uq_quest_instances_submit_request",
        "idx_quest_instances_character_status",
        "idx_quest_instances_period_status",
        "idx_quest_instances_status_character_quest",
      ]),
    );
    expect(fake.indexes.get("quest_instances")?.some(index =>
      index.name === "generated_old_quest_unique")).toBe(false);
    expect(fake.foreignKeys).toEqual([expect.objectContaining({
      constraintName: "fk_quest_instances_period",
      columnName: "period_id",
      referencedTableName: "quest_periods",
    })]);
  });

  it("016 拒绝复用不兼容列或同名错误外键", async () => {
    const incompatible = statefulQuestMigration();
    await createQuestPeriodsMigration.up(incompatible.query);
    incompatible.columns.get("quest_instances")!.definition_data!.type = "TEXT";
    await expect(createQuestPeriodsMigration.up(incompatible.query))
      .rejects.toThrow(/definition_data.*不兼容/u);

    const wrongForeignKey = statefulQuestMigration();
    wrongForeignKey.foreignKeys.push({
      constraintName: "fk_quest_instances_period",
      columnName: "quest_id",
      referencedTableName: "quest_periods",
      referencedColumnName: "id",
    });
    await expect(createQuestPeriodsMigration.up(wrongForeignKey.query))
      .rejects.toThrow(/外键.*目标不兼容/u);
  });

  it("016 down 在无状态时可重入，但拒绝删除周期、采用或多历史数据", async () => {
    const clean = statefulQuestMigration();
    await createQuestPeriodsMigration.up(clean.query);
    await createQuestPeriodsMigration.down(clean.query);
    await createQuestPeriodsMigration.down(clean.query);
    expect(clean.columns.get("quest_instances")?.period_key).toBeUndefined();
    expect(clean.indexes.get("quest_instances")?.some(index =>
      index.unique && index.fields.map(field => field.attribute).join("|") === "character_id|quest_id"))
      .toBe(true);

    const interrupted = statefulQuestMigration();
    await createQuestPeriodsMigration.up(interrupted.query);
    delete interrupted.columns.get("quest_instances")!.period_key;
    await createQuestPeriodsMigration.down(interrupted.query);
    expect(interrupted.columns.get("quest_instances")?.period_id).toBeUndefined();
    expect(interrupted.columns.has("quest_periods")).toBe(false);

    for (const input of [
      { periodRows: 1 },
      { adoptedRows: 1 },
      { historyGroups: 1 },
    ]) {
      const unsafe = statefulQuestMigration(input);
      await createQuestPeriodsMigration.up(unsafe.query);
      await expect(createQuestPeriodsMigration.down(unsafe.query))
        .rejects.toThrow(/拒绝破坏性降级/u);
    }
  });

  it("017 可在建表后中断续跑，并拒绝删除已有领取凭据", async () => {
    const fake = queryInterface();
    const tables = new Set<string>();
    let columns: Record<string, unknown> = {};
    const indexes: Array<{
      name: string;
      unique: boolean;
      fields: Array<{ attribute: string }>;
    }> = [];
    fake.methods.showAllTables = vi.fn(async () => [...tables]);
    fake.methods.createTable = vi.fn(async (
      table: string,
      definitions: Record<string, unknown>,
    ) => {
      tables.add(table);
      columns = definitions;
    });
    fake.methods.describeTable = vi.fn(async () => columns);
    fake.methods.showIndex = vi.fn(async () => indexes);
    fake.methods.addIndex = vi.fn(async (
      _table: string,
      fields: string[],
      options: { name: string; unique?: boolean },
    ) => {
      indexes.push({
        name: options.name,
        unique: Boolean(options.unique),
        fields: fields.map(attribute => ({ attribute })),
      });
    });
    fake.methods.dropTable = vi.fn(async (table: string) => {
      tables.delete(table);
    });

    await createGroupTaskClaimsMigration.up(fake.query);
    await createGroupTaskClaimsMigration.up(fake.query);
    expect(fake.methods.createTable).toHaveBeenCalledTimes(1);
    expect(fake.methods.addIndex).toHaveBeenCalledTimes(4);

    fake.sql.mockResolvedValueOnce({ total: 1 });
    await expect(createGroupTaskClaimsMigration.down(fake.query))
      .rejects.toThrow(/领取凭据.*拒绝破坏性降级/u);
    fake.sql.mockResolvedValueOnce({ total: 0 });
    await createGroupTaskClaimsMigration.down(fake.query);
    await createGroupTaskClaimsMigration.down(fake.query);
    expect(fake.methods.dropTable).toHaveBeenCalledTimes(1);
  });
});

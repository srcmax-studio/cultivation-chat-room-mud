import { DataTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";

interface DescribedColumn {
  type?: string;
  allowNull?: boolean;
}

async function up(queryInterface: QueryInterface): Promise<void> {
  const columns = await queryInterface.describeTable(
    "expedition_instances",
  ) as Record<string, DescribedColumn>;
  const existing = columns.definition_data;
  if (existing) {
    if (
      !String(existing.type ?? "").toUpperCase().includes("LONGTEXT") ||
      existing.allowNull !== true
    ) {
      throw new Error(
        "expedition_instances.definition_data 已存在但不是可空 LONGTEXT，无法安全续跑 migration 015。",
      );
    }
    return;
  }
  await queryInterface.addColumn("expedition_instances", "definition_data", {
    type: DataTypes.TEXT("long"),
    allowNull: true,
  });
}

async function down(queryInterface: QueryInterface): Promise<void> {
  const columns = await queryInterface.describeTable(
    "expedition_instances",
  ) as Record<string, DescribedColumn>;
  if (!columns.definition_data) return;
  await queryInterface.removeColumn("expedition_instances", "definition_data");
}

export const addExpeditionDefinitionSnapshotsMigration: Migration = {
  name: "015-add-expedition-definition-snapshots",
  up,
  down,
};

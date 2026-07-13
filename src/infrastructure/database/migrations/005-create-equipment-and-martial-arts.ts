import { DataTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";

const options = { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" };
const characterReference = {
  type: DataTypes.STRING(36),
  allowNull: false,
  references: { model: "characters", key: "id" },
  onDelete: "CASCADE",
};

async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.addColumn(
    "character_cultivations",
    "active_martial_art_id",
    { type: DataTypes.STRING(64), allowNull: true },
  );
  await queryInterface.createTable(
    "character_martial_arts",
    {
      id: {
        type: DataTypes.STRING(36),
        primaryKey: true,
        allowNull: false,
      },
      character_id: characterReference,
      martial_art_id: { type: DataTypes.STRING(64), allowNull: false },
      proficiency: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
    },
    options,
  );
  await queryInterface.addIndex(
    "character_martial_arts",
    ["character_id", "martial_art_id"],
    { unique: true },
  );
  await queryInterface.createTable(
    "character_equipment",
    {
      id: {
        type: DataTypes.STRING(36),
        primaryKey: true,
        allowNull: false,
      },
      character_id: characterReference,
      slot: { type: DataTypes.STRING(16), allowNull: false },
      item_id: { type: DataTypes.STRING(64), allowNull: false },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
    },
    options,
  );
  await queryInterface.addIndex(
    "character_equipment",
    ["character_id", "slot"],
    { unique: true },
  );
}

async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.dropTable("character_equipment");
  await queryInterface.dropTable("character_martial_arts");
  await queryInterface.removeColumn(
    "character_cultivations",
    "active_martial_art_id",
  );
}

export const createEquipmentAndMartialArtsMigration: Migration = {
  name: "005-create-equipment-and-martial-arts",
  up,
  down,
};

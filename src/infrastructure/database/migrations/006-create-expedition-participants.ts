import { DataTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";

async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.createTable(
    "expedition_participants",
    {
      id: {
        type: DataTypes.STRING(36),
        primaryKey: true,
        allowNull: false,
      },
      expedition_id: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: "expedition_instances", key: "id" },
        onDelete: "CASCADE",
      },
      character_id: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: "characters", key: "id" },
        onDelete: "CASCADE",
      },
      role: { type: DataTypes.STRING(16), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      reward_data: { type: DataTypes.TEXT, allowNull: true },
      settled_at: { type: DataTypes.DATE, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
    },
    { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" },
  );
  await queryInterface.addIndex(
    "expedition_participants",
    ["expedition_id", "character_id"],
    { unique: true },
  );
  await queryInterface.addIndex(
    "expedition_participants",
    ["character_id", "status"],
  );
  await queryInterface.sequelize.query(`
    INSERT INTO expedition_participants
      (id, expedition_id, character_id, role, status, reward_data, settled_at, created_at, updated_at)
    SELECT UUID(), id, character_id, 'LEADER', status, result_data, settled_at, started_at, started_at
    FROM expedition_instances
  `);
}

async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.dropTable("expedition_participants");
}

export const createExpeditionParticipantsMigration: Migration = {
  name: "006-create-expedition-participants",
  up,
  down,
};

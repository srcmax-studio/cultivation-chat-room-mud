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
  await q.addColumn("accounts", "muted_until", {
    type: DataTypes.DATE,
    allowNull: true,
  });
  await q.createTable(
    "chat_messages",
    {
      id,
      channel_type: { type: DataTypes.STRING(16), allowNull: false },
      channel_id: { type: DataTypes.STRING(64), allowNull: false },
      sender_character_id: { ...character, allowNull: true },
      recipient_character_id: { ...character, allowNull: true },
      body: { type: DataTypes.TEXT, allowNull: false },
      metadata: { type: DataTypes.TEXT, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
    },
    options,
  );
  await q.addIndex("chat_messages", [
    "channel_type",
    "channel_id",
    "created_at",
  ]);
  await q.createTable(
    "social_relations",
    {
      id,
      requester_id: character,
      addressee_id: character,
      type: { type: DataTypes.STRING(16), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      ...timestamps,
    },
    options,
  );
  await q.addIndex(
    "social_relations",
    ["requester_id", "addressee_id", "type"],
    { unique: true },
  );
  await q.createTable(
    "contracts",
    {
      id,
      initiator_id: character,
      recipient_id: character,
      status: { type: DataTypes.STRING(16), allowNull: false },
      terms_data: { type: DataTypes.TEXT, allowNull: false },
      responded_at: { type: DataTypes.DATE, allowNull: true },
      ...timestamps,
    },
    options,
  );
  await q.createTable(
    "player_groups",
    {
      id,
      name: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      owner_id: character,
      announcement: { type: DataTypes.TEXT, allowNull: false },
      ...timestamps,
    },
    options,
  );
  await q.createTable(
    "group_members",
    {
      id,
      group_id: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: "player_groups", key: "id" },
        onDelete: "CASCADE",
      },
      character_id: character,
      role: { type: DataTypes.STRING(16), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      ...timestamps,
    },
    options,
  );
  await q.addIndex("group_members", ["character_id"], {
    unique: true,
  });
  await q.createTable(
    "player_reports",
    {
      id,
      reporter_id: character,
      target_id: character,
      reason: { type: DataTypes.TEXT, allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      resolved_by_account_id: { type: DataTypes.STRING(36), allowNull: true },
      resolution: { type: DataTypes.TEXT, allowNull: true },
      ...timestamps,
    },
    options,
  );
  await q.createTable(
    "moderation_actions",
    {
      id,
      operator_account_id: { type: DataTypes.STRING(36), allowNull: false },
      target_account_id: { type: DataTypes.STRING(36), allowNull: false },
      type: { type: DataTypes.STRING(16), allowNull: false },
      reason: { type: DataTypes.TEXT, allowNull: false },
      request_id: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: true,
      },
      expires_at: { type: DataTypes.DATE, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
    },
    options,
  );
  await q.createTable(
    "moderation_appeals",
    {
      id,
      account_id: { type: DataTypes.STRING(36), allowNull: false },
      reason: { type: DataTypes.TEXT, allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      resolution: { type: DataTypes.TEXT, allowNull: true },
      ...timestamps,
    },
    options,
  );
}
async function down(q: QueryInterface): Promise<void> {
  for (const table of [
    "moderation_appeals",
    "moderation_actions",
    "player_reports",
    "group_members",
    "player_groups",
    "contracts",
    "social_relations",
    "chat_messages",
  ])
    await q.dropTable(table);
  await q.removeColumn("accounts", "muted_until");
}
export const createM3SocialMigration: Migration = {
  name: "003-create-m3-social",
  up,
  down,
};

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
  await q.createTable("character_progress", {
    character_id: { ...character, primaryKey: true },
    tutorial_step: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    hunger: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 100 },
    spiritual_power: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 100 },
    daoheart_data: { type: DataTypes.TEXT, allowNull: false },
    status_effects_data: { type: DataTypes.TEXT, allowNull: false },
    cooldowns_data: { type: DataTypes.TEXT, allowNull: false },
    professions_data: { type: DataTypes.TEXT, allowNull: false },
    achievements_data: { type: DataTypes.TEXT, allowNull: false },
    last_recovered_at: { type: DataTypes.DATE, allowNull: false },
    ...timestamps,
  }, options);

  await q.createTable("mail_messages", {
    id,
    character_id: character,
    subject: { type: DataTypes.STRING(160), allowNull: false },
    body: { type: DataTypes.TEXT, allowNull: false },
    rewards_data: { type: DataTypes.TEXT, allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    claim_request_id: { type: DataTypes.STRING(64), allowNull: true, unique: true },
    expires_at: { type: DataTypes.DATE, allowNull: true },
    claimed_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps,
  }, options);
  await q.addIndex("mail_messages", ["character_id", "status", "created_at"]);

  await q.createTable("item_instances", {
    id,
    character_id: character,
    item_id: { type: DataTypes.STRING(64), allowNull: false },
    bound: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    expires_at: { type: DataTypes.DATE, allowNull: true },
    state: { type: DataTypes.STRING(16), allowNull: false },
    properties_data: { type: DataTypes.TEXT, allowNull: false },
    ...timestamps,
  }, options);
  await q.addIndex("item_instances", ["character_id", "state"]);

  await q.createTable("crafting_jobs", {
    id,
    character_id: character,
    recipe_id: { type: DataTypes.STRING(64), allowNull: false },
    profession_id: { type: DataTypes.STRING(64), allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    seed: { type: DataTypes.STRING(64), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    input_data: { type: DataTypes.TEXT, allowNull: false },
    result_data: { type: DataTypes.TEXT, allowNull: true },
    started_at: { type: DataTypes.DATE, allowNull: false },
    completes_at: { type: DataTypes.DATE, allowNull: false },
    settled_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps,
  }, options);
  await q.addIndex("crafting_jobs", ["character_id", "status"]);

  await q.createTable("world_event_instances", {
    id,
    definition_id: { type: DataTypes.STRING(64), allowNull: false },
    scope: { type: DataTypes.STRING(16), allowNull: false },
    scope_id: { type: DataTypes.STRING(64), allowNull: false },
    seed: { type: DataTypes.STRING(64), allowNull: false },
    phase: { type: DataTypes.STRING(32), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    state_data: { type: DataTypes.TEXT("long"), allowNull: false },
    starts_at: { type: DataTypes.DATE, allowNull: false },
    ends_at: { type: DataTypes.DATE, allowNull: false },
    settled_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps,
  }, options);
  await q.addIndex("world_event_instances", ["status", "ends_at"]);

  await q.createTable("organizations", {
    id,
    type: { type: DataTypes.STRING(16), allowNull: false },
    name: { type: DataTypes.STRING(96), allowNull: false, unique: true },
    owner_character_id: character,
    announcement: { type: DataTypes.TEXT, allowNull: false },
    facilities_data: { type: DataTypes.TEXT, allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    ...timestamps,
  }, options);
  await q.createTable("organization_members", {
    id,
    organization_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "organizations", key: "id" },
      onDelete: "CASCADE",
    },
    character_id: character,
    role: { type: DataTypes.STRING(24), allowNull: false },
    contribution: { type: DataTypes.DECIMAL(65, 0), allowNull: false, defaultValue: "0" },
    ...timestamps,
  }, options);
  await q.addIndex("organization_members", ["organization_id", "character_id"], { unique: true });
  await q.addIndex("organization_members", ["character_id"]);

  await q.createTable("mentor_relations", {
    id,
    mentor_id: character,
    apprentice_id: character,
    status: { type: DataTypes.STRING(16), allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    accepted_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps,
  }, options);
  await q.addIndex("mentor_relations", ["mentor_id", "apprentice_id"], { unique: true });

  await q.createTable("player_trade_offers", {
    id,
    proposer_id: character,
    recipient_id: character,
    offered_data: { type: DataTypes.TEXT, allowNull: false },
    requested_data: { type: DataTypes.TEXT, allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    settled_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps,
  }, options);
  await q.createTable("auction_orders", {
    id,
    seller_id: character,
    buyer_id: { ...character, allowNull: true },
    item_data: { type: DataTypes.TEXT, allowNull: false },
    currency: { type: DataTypes.STRING(32), allowNull: false },
    price: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    ledger_transaction_id: { type: DataTypes.STRING(36), allowNull: true },
    settled_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps,
  }, options);
  await q.addIndex("auction_orders", ["status", "expires_at"]);

  await q.createTable("discord_binding_codes", {
    id,
    account_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "accounts", key: "id" },
      onDelete: "CASCADE",
    },
    character_id: character,
    code_hash: { type: DataTypes.STRING(128), allowNull: false, unique: true },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    consumed_at: { type: DataTypes.DATE, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, options);
  await q.createTable("discord_bindings", {
    id,
    discord_user_id: { type: DataTypes.STRING(32), allowNull: false, unique: true },
    account_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      unique: true,
      references: { model: "accounts", key: "id" },
      onDelete: "CASCADE",
    },
    character_id: { ...character, unique: true },
    revoked_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps,
  }, options);

  await q.createTable("admin_users", {
    id,
    username: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    password_hash: { type: DataTypes.STRING(255), allowNull: false },
    role: { type: DataTypes.STRING(24), allowNull: false },
    active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    last_login_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps,
  }, options);
  await q.createTable("admin_sessions", {
    id,
    admin_user_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "admin_users", key: "id" },
      onDelete: "CASCADE",
    },
    token_hash: { type: DataTypes.STRING(128), allowNull: false, unique: true },
    remote_ip: { type: DataTypes.STRING(64), allowNull: false },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    last_used_at: { type: DataTypes.DATE, allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, options);
  await q.createTable("admin_audit_logs", {
    id,
    admin_user_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "admin_users", key: "id" },
    },
    action: { type: DataTypes.STRING(64), allowNull: false },
    target_type: { type: DataTypes.STRING(32), allowNull: false },
    target_id: { type: DataTypes.STRING(64), allowNull: false },
    reason: { type: DataTypes.TEXT, allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    metadata: { type: DataTypes.TEXT, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, options);

  await q.createTable("content_pack_installations", {
    pack_id: { type: DataTypes.STRING(96), primaryKey: true, allowNull: false },
    current_version: { type: DataTypes.STRING(32), allowNull: true },
    enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    active_checksum: { type: DataTypes.STRING(128), allowNull: true },
    last_error: { type: DataTypes.TEXT, allowNull: true },
    ...timestamps,
  }, options);
  await q.createTable("content_pack_versions", {
    id,
    pack_id: { type: DataTypes.STRING(96), allowNull: false },
    pack_version: { type: DataTypes.STRING(32), allowNull: false },
    checksum: { type: DataTypes.STRING(128), allowNull: false },
    payload_data: { type: DataTypes.TEXT("long"), allowNull: false },
    installed_by_admin_id: { type: DataTypes.STRING(36), allowNull: true },
    installed_at: { type: DataTypes.DATE, allowNull: false },
  }, options);
  await q.addIndex("content_pack_versions", ["pack_id", "pack_version", "checksum"], { unique: true });

  await q.sequelize.query(`
    INSERT INTO character_progress
      (character_id, tutorial_step, hunger, spiritual_power, daoheart_data,
       status_effects_data, cooldowns_data, professions_data, achievements_data,
       last_recovered_at, created_at, updated_at)
    SELECT id, 0, 100, 100, '{}', '[]', '{}', '{}', '[]', NOW(), NOW(), NOW()
    FROM characters
  `);
  for (const currency of ["NETWORK_CREDIT", "SECT_CONTRIBUTION", "MERIT", "INSPIRATION"]) {
    await q.sequelize.query(`
      INSERT IGNORE INTO wallet_accounts
        (id, owner_type, owner_id, currency, balance, allow_negative, created_at, updated_at)
      SELECT UUID(), 'CHARACTER', id, '${currency}', 0, 0, NOW(), NOW() FROM characters
    `);
    await q.sequelize.query(`
      INSERT IGNORE INTO wallet_accounts
        (id, owner_type, owner_id, currency, balance, allow_negative, created_at, updated_at)
      VALUES (UUID(), 'SYSTEM', 'SYSTEM_TREASURY', '${currency}', 0, 1, NOW(), NOW())
    `);
  }
}

async function down(q: QueryInterface): Promise<void> {
  for (const table of [
    "content_pack_versions",
    "content_pack_installations",
    "admin_audit_logs",
    "admin_sessions",
    "admin_users",
    "discord_bindings",
    "discord_binding_codes",
    "auction_orders",
    "player_trade_offers",
    "mentor_relations",
    "organization_members",
    "organizations",
    "world_event_instances",
    "crafting_jobs",
    "item_instances",
    "mail_messages",
    "character_progress",
  ]) await q.dropTable(table);
}

export const createV1PlatformMigration: Migration = {
  name: "007-create-v1-platform",
  up,
  down,
};

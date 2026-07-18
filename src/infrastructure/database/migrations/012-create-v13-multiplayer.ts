import { DataTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";

const options = { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" };
const uuid = () => ({ type: DataTypes.STRING(36), primaryKey: true, allowNull: false });
const character = () => ({
  type: DataTypes.STRING(36),
  allowNull: false,
  references: { model: "characters", key: "id" },
  onDelete: "CASCADE",
});
const organization = () => ({
  type: DataTypes.STRING(36),
  allowNull: false,
  references: { model: "organizations", key: "id" },
  onDelete: "CASCADE",
});
const timestamps = () => ({
  created_at: { type: DataTypes.DATE, allowNull: false },
  updated_at: { type: DataTypes.DATE, allowNull: false },
});

async function up(q: QueryInterface): Promise<void> {
  await q.createTable("sect_applications", {
    id: uuid(),
    organization_id: organization(),
    character_id: character(),
    status: { type: DataTypes.STRING(16), allowNull: false },
    message: { type: DataTypes.STRING(500), allowNull: false },
    reviewed_by: { type: DataTypes.STRING(36), allowNull: true },
    reviewed_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps(),
  }, options);
  await q.addIndex("sect_applications", ["organization_id", "character_id"], { unique: true });

  await q.createTable("sect_audit_logs", {
    id: uuid(),
    organization_id: organization(),
    actor_character_id: { type: DataTypes.STRING(36), allowNull: true },
    action: { type: DataTypes.STRING(40), allowNull: false },
    target_id: { type: DataTypes.STRING(96), allowNull: true },
    request_id: { type: DataTypes.STRING(96), allowNull: true, unique: true },
    data: { type: DataTypes.TEXT("long"), allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, options);
  await q.addIndex("sect_audit_logs", ["organization_id", "created_at"]);

  await q.createTable("sect_warehouse_entries", {
    id: uuid(),
    organization_id: organization(),
    character_id: character(),
    action: { type: DataTypes.STRING(16), allowNull: false },
    item_id: { type: DataTypes.STRING(64), allowNull: false },
    quantity: { type: DataTypes.INTEGER, allowNull: false },
    balance_after: { type: DataTypes.INTEGER, allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, options);
  await q.addIndex("sect_warehouse_entries", ["organization_id", "created_at"]);

  await q.createTable("sect_queue_jobs", {
    id: uuid(),
    organization_id: organization(),
    kind: { type: DataTypes.STRING(16), allowNull: false },
    definition_id: { type: DataTypes.STRING(64), allowNull: false },
    request_id: { type: DataTypes.STRING(96), allowNull: false, unique: true },
    status: { type: DataTypes.STRING(16), allowNull: false },
    snapshot_data: { type: DataTypes.TEXT("long"), allowNull: false },
    result_data: { type: DataTypes.TEXT("long"), allowNull: true },
    started_at: { type: DataTypes.DATE, allowNull: false },
    completes_at: { type: DataTypes.DATE, allowNull: false },
    settled_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps(),
  }, options);
  await q.addIndex("sect_queue_jobs", ["organization_id", "status", "completes_at"]);

  await q.createTable("sect_diplomacy", {
    id: uuid(),
    left_organization_id: organization(),
    right_organization_id: organization(),
    relation: { type: DataTypes.STRING(16), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    initiated_by: organization(),
    request_id: { type: DataTypes.STRING(96), allowNull: false, unique: true },
    ...timestamps(),
  }, options);
  await q.addIndex("sect_diplomacy", ["left_organization_id", "right_organization_id"], { unique: true });

  await q.createTable("sect_task_progress", {
    id: uuid(),
    organization_id: organization(),
    task_id: { type: DataTypes.STRING(64), allowNull: false },
    period_key: { type: DataTypes.STRING(32), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    progress: { type: DataTypes.INTEGER, allowNull: false },
    contributors_data: { type: DataTypes.TEXT("long"), allowNull: false },
    reward_data: { type: DataTypes.TEXT("long"), allowNull: true },
    started_at: { type: DataTypes.DATE, allowNull: false },
    completed_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps(),
  }, options);
  await q.addIndex("sect_task_progress", ["organization_id", "task_id", "period_key"], { unique: true });

  await q.createTable("party_instances", {
    id: uuid(),
    leader_character_id: character(),
    target_raid_id: { type: DataTypes.STRING(64), allowNull: true },
    status: { type: DataTypes.STRING(16), allowNull: false },
    max_members: { type: DataTypes.INTEGER, allowNull: false },
    settings_data: { type: DataTypes.TEXT, allowNull: false },
    ...timestamps(),
  }, options);

  await q.createTable("party_members_v13", {
    id: uuid(),
    party_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "party_instances", key: "id" },
      onDelete: "CASCADE",
    },
    character_id: character(),
    role: { type: DataTypes.STRING(16), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    ready: { type: DataTypes.BOOLEAN, allowNull: false },
    contribution: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
    joined_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps(),
  }, options);
  await q.addIndex("party_members_v13", ["party_id", "character_id"], { unique: true });
  await q.addIndex("party_members_v13", ["character_id", "status"]);

  await q.createTable("raid_runs", {
    id: uuid(),
    party_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "party_instances", key: "id" },
      onDelete: "CASCADE",
    },
    definition_id: { type: DataTypes.STRING(64), allowNull: false },
    request_id: { type: DataTypes.STRING(96), allowNull: false, unique: true },
    seed: { type: DataTypes.STRING(64), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    snapshot_data: { type: DataTypes.TEXT("long"), allowNull: false },
    state_data: { type: DataTypes.TEXT("long"), allowNull: false },
    loot_data: { type: DataTypes.TEXT("long"), allowNull: true },
    started_at: { type: DataTypes.DATE, allowNull: false },
    deadline_at: { type: DataTypes.DATE, allowNull: false },
    settled_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps(),
  }, options);
  await q.addIndex("raid_runs", ["party_id", "status"]);

  await q.createTable("raid_participants", {
    id: uuid(),
    raid_run_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "raid_runs", key: "id" },
      onDelete: "CASCADE",
    },
    character_id: character(),
    role: { type: DataTypes.STRING(16), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    contribution: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
    reward_data: { type: DataTypes.TEXT("long"), allowNull: true },
    ...timestamps(),
  }, options);
  await q.addIndex("raid_participants", ["raid_run_id", "character_id"], { unique: true });
  await q.addIndex("raid_participants", ["character_id", "status"]);

  await q.createTable("raid_actions", {
    id: uuid(),
    raid_run_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "raid_runs", key: "id" },
      onDelete: "CASCADE",
    },
    character_id: character(),
    stage_id: { type: DataTypes.STRING(64), allowNull: false },
    round: { type: DataTypes.INTEGER, allowNull: false },
    attempt: { type: DataTypes.INTEGER, allowNull: false },
    action: { type: DataTypes.STRING(16), allowNull: false },
    request_id: { type: DataTypes.STRING(96), allowNull: false, unique: true },
    contribution: { type: DataTypes.INTEGER, allowNull: false },
    proof: { type: DataTypes.STRING(64), allowNull: false },
    data: { type: DataTypes.TEXT, allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, options);
  await q.addIndex("raid_actions", ["raid_run_id", "stage_id", "attempt", "round"]);

  await q.createTable("multiplayer_world_instances", {
    id: uuid(),
    definition_id: { type: DataTypes.STRING(64), allowNull: false },
    kind: { type: DataTypes.STRING(16), allowNull: false },
    request_id: { type: DataTypes.STRING(96), allowNull: false, unique: true },
    seed: { type: DataTypes.STRING(64), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    state_data: { type: DataTypes.TEXT("long"), allowNull: false },
    starts_at: { type: DataTypes.DATE, allowNull: false },
    ends_at: { type: DataTypes.DATE, allowNull: false },
    settled_at: { type: DataTypes.DATE, allowNull: true },
    result_data: { type: DataTypes.TEXT("long"), allowNull: true },
    ...timestamps(),
  }, options);
  await q.addIndex("multiplayer_world_instances", ["definition_id", "status"]);

  await q.createTable("multiplayer_world_participants", {
    id: uuid(),
    instance_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "multiplayer_world_instances", key: "id" },
      onDelete: "CASCADE",
    },
    character_id: character(),
    contribution: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
    action_count: { type: DataTypes.INTEGER, allowNull: false },
    eligible: { type: DataTypes.BOOLEAN, allowNull: false },
    last_action: { type: DataTypes.STRING(16), allowNull: true },
    last_action_at: { type: DataTypes.DATE, allowNull: true },
    reward_data: { type: DataTypes.TEXT("long"), allowNull: true },
    ...timestamps(),
  }, options);
  await q.addIndex("multiplayer_world_participants", ["instance_id", "character_id"], { unique: true });

  await q.createTable("multiplayer_world_actions", {
    id: uuid(),
    instance_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "multiplayer_world_instances", key: "id" },
      onDelete: "CASCADE",
    },
    character_id: character(),
    action: { type: DataTypes.STRING(16), allowNull: false },
    request_id: { type: DataTypes.STRING(96), allowNull: false, unique: true },
    contribution: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
    proof: { type: DataTypes.STRING(64), allowNull: false },
    data: { type: DataTypes.TEXT, allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, options);
  await q.addIndex("multiplayer_world_actions", ["instance_id", "created_at"]);
}

async function down(q: QueryInterface): Promise<void> {
  for (const table of [
    "multiplayer_world_actions",
    "multiplayer_world_participants",
    "multiplayer_world_instances",
    "raid_actions",
    "raid_participants",
    "raid_runs",
    "party_members_v13",
    "party_instances",
    "sect_task_progress",
    "sect_diplomacy",
    "sect_queue_jobs",
    "sect_warehouse_entries",
    "sect_audit_logs",
    "sect_applications",
  ]) await q.dropTable(table);
}

export const createV13MultiplayerMigration: Migration = {
  name: "012-create-v13-multiplayer",
  up,
  down,
};

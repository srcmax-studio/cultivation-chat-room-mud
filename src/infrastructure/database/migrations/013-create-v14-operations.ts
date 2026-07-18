import { DataTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";

const options = { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" };
const uuid = () => ({ type: DataTypes.STRING(36), primaryKey: true, allowNull: false });
const timestamps = () => ({
  created_at: { type: DataTypes.DATE, allowNull: false },
  updated_at: { type: DataTypes.DATE, allowNull: false },
});

async function up(q: QueryInterface): Promise<void> {
  await q.createTable("operations_calendar_events", {
    id: uuid(),
    definition_id: { type: DataTypes.STRING(64), allowNull: false },
    title: { type: DataTypes.STRING(160), allowNull: false },
    status: { type: DataTypes.STRING(24), allowNull: false },
    approval_status: { type: DataTypes.STRING(24), allowNull: false },
    starts_at: { type: DataTypes.DATE, allowNull: false },
    ends_at: { type: DataTypes.DATE, allowNull: false },
    time_zone: { type: DataTypes.STRING(64), allowNull: false },
    target_type: { type: DataTypes.STRING(24), allowNull: false },
    target_data: { type: DataTypes.TEXT("long"), allowNull: false },
    content_dependencies_data: { type: DataTypes.TEXT("long"), allowNull: false },
    reward_preview_data: { type: DataTypes.TEXT("long"), allowNull: false },
    created_by_admin_id: { type: DataTypes.STRING(36), allowNull: false },
    approved_by_admin_id: { type: DataTypes.STRING(36), allowNull: true },
    approved_at: { type: DataTypes.DATE, allowNull: true },
    last_error: { type: DataTypes.TEXT, allowNull: true },
    request_id: { type: DataTypes.STRING(96), allowNull: false, unique: true },
    ...timestamps(),
  }, options);
  await q.addIndex("operations_calendar_events", ["status", "starts_at", "ends_at"]);
  await q.addIndex("operations_calendar_events", ["approval_status", "starts_at"]);

  await q.createTable("operations_event_runs", {
    id: uuid(),
    event_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "operations_calendar_events", key: "id" },
      onDelete: "CASCADE",
    },
    server_id: { type: DataTypes.STRING(64), allowNull: false },
    status: { type: DataTypes.STRING(24), allowNull: false },
    rollback_snapshot_data: { type: DataTypes.TEXT("long"), allowNull: true },
    world_event_instance_ids_data: { type: DataTypes.TEXT, allowNull: true },
    activated_at: { type: DataTypes.DATE, allowNull: true },
    deactivated_at: { type: DataTypes.DATE, allowNull: true },
    last_error: { type: DataTypes.TEXT, allowNull: true },
    ...timestamps(),
  }, options);
  await q.addIndex("operations_event_runs", ["event_id", "server_id"], { unique: true });
  await q.addIndex("operations_event_runs", ["server_id", "status"]);

  await q.createTable("content_rollouts", {
    id: uuid(),
    pack_id: { type: DataTypes.STRING(96), allowNull: false },
    checksum: { type: DataTypes.STRING(128), allowNull: false },
    stage: { type: DataTypes.STRING(24), allowNull: false },
    approval_status: { type: DataTypes.STRING(24), allowNull: false },
    server_ids_data: { type: DataTypes.TEXT, allowNull: false },
    test_accounts_data: { type: DataTypes.TEXT("long"), allowNull: false },
    percentage_bps: { type: DataTypes.INTEGER, allowNull: false },
    hash_salt: { type: DataTypes.STRING(64), allowNull: false },
    staging_database: { type: DataTypes.STRING(96), allowNull: false },
    dry_run_data: { type: DataTypes.TEXT("long"), allowNull: true },
    diff_data: { type: DataTypes.TEXT("long"), allowNull: true },
    impact_data: { type: DataTypes.TEXT("long"), allowNull: true },
    migration_check_data: { type: DataTypes.TEXT("long"), allowNull: true },
    rollback_strategy: { type: DataTypes.STRING(40), allowNull: false },
    prior_checksum: { type: DataTypes.STRING(128), allowNull: true },
    prior_enabled: { type: DataTypes.BOOLEAN, allowNull: false },
    error_threshold_bps: { type: DataTypes.INTEGER, allowNull: false },
    minimum_sample_size: { type: DataTypes.INTEGER, allowNull: false },
    created_by_admin_id: { type: DataTypes.STRING(36), allowNull: false },
    approved_by_admin_id: { type: DataTypes.STRING(36), allowNull: true },
    approved_at: { type: DataTypes.DATE, allowNull: true },
    activated_at: { type: DataTypes.DATE, allowNull: true },
    rolled_back_at: { type: DataTypes.DATE, allowNull: true },
    last_error: { type: DataTypes.TEXT, allowNull: true },
    request_id: { type: DataTypes.STRING(96), allowNull: false, unique: true },
    ...timestamps(),
  }, options);
  await q.addIndex("content_rollouts", ["pack_id", "stage"]);
  await q.addIndex("content_rollouts", ["stage", "approval_status"]);

  await q.createTable("content_rollout_observations", {
    id: uuid(),
    rollout_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "content_rollouts", key: "id" },
      onDelete: "CASCADE",
    },
    bucket_start: { type: DataTypes.DATE, allowNull: false },
    requests: { type: DataTypes.BIGINT, allowNull: false },
    errors: { type: DataTypes.BIGINT, allowNull: false },
    ...timestamps(),
  }, options);
  await q.addIndex("content_rollout_observations", ["rollout_id", "bucket_start"], { unique: true });

  await q.createTable("content_rollback_quarantine", {
    id: uuid(),
    rollout_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "content_rollouts", key: "id" },
      onDelete: "CASCADE",
    },
    owner_id: { type: DataTypes.STRING(36), allowNull: false },
    data_type: { type: DataTypes.STRING(32), allowNull: false },
    stable_id: { type: DataTypes.STRING(96), allowNull: false },
    payload_data: { type: DataTypes.TEXT("long"), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  }, options);
  await q.addIndex("content_rollback_quarantine", ["rollout_id", "status"]);
  await q.addIndex("content_rollback_quarantine", ["owner_id", "data_type"]);
  await q.addIndex(
    "content_rollback_quarantine",
    ["rollout_id", "owner_id", "data_type", "stable_id"],
    { unique: true, name: "uq_content_rollback_quarantine_key" },
  );

  await q.createTable("risk_signals", {
    id: uuid(),
    fingerprint: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    signal_type: { type: DataTypes.STRING(48), allowNull: false },
    severity: { type: DataTypes.STRING(16), allowNull: false },
    subject_type: { type: DataTypes.STRING(24), allowNull: false },
    subject_id: { type: DataTypes.STRING(96), allowNull: false },
    score: { type: DataTypes.INTEGER, allowNull: false },
    evidence_data: { type: DataTypes.TEXT("long"), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    first_seen_at: { type: DataTypes.DATE, allowNull: false },
    last_seen_at: { type: DataTypes.DATE, allowNull: false },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    occurrence_count: { type: DataTypes.INTEGER, allowNull: false },
    ...timestamps(),
  }, options);
  await q.addIndex("risk_signals", ["status", "severity", "last_seen_at"]);
  await q.addIndex("risk_signals", ["subject_type", "subject_id"]);

  await q.createTable("risk_governance_cases", {
    id: uuid(),
    risk_signal_id: {
      type: DataTypes.STRING(36),
      allowNull: true,
      references: { model: "risk_signals", key: "id" },
      onDelete: "SET NULL",
    },
    target_account_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "accounts", key: "id" },
      onDelete: "CASCADE",
    },
    action: { type: DataTypes.STRING(16), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    rule_id: { type: DataTypes.STRING(64), allowNull: false },
    reason: { type: DataTypes.TEXT, allowNull: false },
    duration_minutes: { type: DataTypes.INTEGER, allowNull: false },
    starts_at: { type: DataTypes.DATE, allowNull: false },
    expires_at: { type: DataTypes.DATE, allowNull: true },
    appeal_id: { type: DataTypes.STRING(36), allowNull: true },
    resolution: { type: DataTypes.TEXT, allowNull: true },
    created_by_admin_id: { type: DataTypes.STRING(36), allowNull: false },
    resolved_by_admin_id: { type: DataTypes.STRING(36), allowNull: true },
    request_id: { type: DataTypes.STRING(96), allowNull: false, unique: true },
    ...timestamps(),
  }, options);
  await q.addIndex("risk_governance_cases", ["target_account_id", "status"]);
  await q.addIndex("risk_governance_cases", ["risk_signal_id"]);
}

async function down(q: QueryInterface): Promise<void> {
  for (const table of [
    "risk_governance_cases",
    "risk_signals",
    "content_rollback_quarantine",
    "content_rollout_observations",
    "content_rollouts",
    "operations_event_runs",
    "operations_calendar_events",
  ]) await q.dropTable(table);
}

export const createV14OperationsMigration: Migration = {
  name: "013-create-v14-operations",
  up,
  down,
};

import { DataTypes, Model, type Sequelize } from "sequelize";

const id = () => ({
  type: DataTypes.STRING(36),
  primaryKey: true,
  defaultValue: DataTypes.UUIDV4,
});
const options = (sequelize: Sequelize, tableName: string) => ({
  sequelize,
  tableName,
  underscored: true,
});

export type OperationsEventStatus =
  | "DRAFT"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "ACTIVE"
  | "COMPLETED"
  | "CANCELLED"
  | "FAILED"
  | "ROLLED_BACK";
export type ApprovalStatus = "DRAFT" | "PENDING" | "APPROVED" | "REJECTED";

export class OperationsCalendarEvent extends Model {
  declare id: string;
  declare definitionId: string;
  declare title: string;
  declare status: OperationsEventStatus;
  declare approvalStatus: ApprovalStatus;
  declare startsAt: Date;
  declare endsAt: Date;
  declare timeZone: string;
  declare targetType: "SERVERS" | "PLAYER_GROUPS";
  declare targetData: string;
  declare contentDependenciesData: string;
  declare rewardPreviewData: string;
  declare createdByAdminId: string;
  declare approvedByAdminId: string | null;
  declare approvedAt: Date | null;
  declare lastError: string | null;
  declare requestId: string;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    OperationsCalendarEvent.init({
      id: id(),
      definitionId: { type: DataTypes.STRING(64), allowNull: false, field: "definition_id" },
      title: { type: DataTypes.STRING(160), allowNull: false },
      status: { type: DataTypes.STRING(24), allowNull: false },
      approvalStatus: { type: DataTypes.STRING(24), allowNull: false, field: "approval_status" },
      startsAt: { type: DataTypes.DATE, allowNull: false, field: "starts_at" },
      endsAt: { type: DataTypes.DATE, allowNull: false, field: "ends_at" },
      timeZone: { type: DataTypes.STRING(64), allowNull: false, field: "time_zone" },
      targetType: { type: DataTypes.STRING(24), allowNull: false, field: "target_type" },
      targetData: { type: DataTypes.TEXT("long"), allowNull: false, field: "target_data" },
      contentDependenciesData: { type: DataTypes.TEXT("long"), allowNull: false, field: "content_dependencies_data" },
      rewardPreviewData: { type: DataTypes.TEXT("long"), allowNull: false, field: "reward_preview_data" },
      createdByAdminId: { type: DataTypes.STRING(36), allowNull: false, field: "created_by_admin_id" },
      approvedByAdminId: { type: DataTypes.STRING(36), allowNull: true, field: "approved_by_admin_id" },
      approvedAt: { type: DataTypes.DATE, allowNull: true, field: "approved_at" },
      lastError: { type: DataTypes.TEXT, allowNull: true, field: "last_error" },
      requestId: { type: DataTypes.STRING(96), allowNull: false, unique: true, field: "request_id" },
    }, options(sequelize, "operations_calendar_events"));
  }
}

export type OperationsRunStatus =
  | "PENDING"
  | "ACTIVATING"
  | "ACTIVE"
  | "DEACTIVATING"
  | "COMPLETED"
  | "SKIPPED"
  | "FAILED"
  | "ROLLED_BACK";

export class OperationsEventRun extends Model {
  declare id: string;
  declare eventId: string;
  declare serverId: string;
  declare status: OperationsRunStatus;
  declare rollbackSnapshotData: string | null;
  declare worldEventInstanceIdsData: string | null;
  declare activatedAt: Date | null;
  declare deactivatedAt: Date | null;
  declare lastError: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    OperationsEventRun.init({
      id: id(),
      eventId: { type: DataTypes.STRING(36), allowNull: false, field: "event_id" },
      serverId: { type: DataTypes.STRING(64), allowNull: false, field: "server_id" },
      status: { type: DataTypes.STRING(24), allowNull: false },
      rollbackSnapshotData: { type: DataTypes.TEXT("long"), allowNull: true, field: "rollback_snapshot_data" },
      worldEventInstanceIdsData: { type: DataTypes.TEXT, allowNull: true, field: "world_event_instance_ids_data" },
      activatedAt: { type: DataTypes.DATE, allowNull: true, field: "activated_at" },
      deactivatedAt: { type: DataTypes.DATE, allowNull: true, field: "deactivated_at" },
      lastError: { type: DataTypes.TEXT, allowNull: true, field: "last_error" },
    }, options(sequelize, "operations_event_runs"));
  }
}

export type ContentRolloutStage =
  | "DEVELOPMENT"
  | "STAGING"
  | "CANARY"
  | "LIVE"
  | "DISABLED"
  | "ROLLED_BACK";

export class ContentRollout extends Model {
  declare id: string;
  declare packId: string;
  declare checksum: string;
  declare stage: ContentRolloutStage;
  declare approvalStatus: ApprovalStatus;
  declare serverIdsData: string;
  declare testAccountsData: string;
  declare percentageBps: number;
  declare hashSalt: string;
  declare stagingDatabase: string;
  declare dryRunData: string | null;
  declare diffData: string | null;
  declare impactData: string | null;
  declare migrationCheckData: string | null;
  declare rollbackStrategy: "QUARANTINE_NEW_STATE" | "RETAIN_COMPATIBLE_STATE" | "COMPENSATE_LEDGER_ONLY";
  declare priorChecksum: string | null;
  declare priorEnabled: boolean;
  declare errorThresholdBps: number;
  declare minimumSampleSize: number;
  declare createdByAdminId: string;
  declare approvedByAdminId: string | null;
  declare approvedAt: Date | null;
  declare activatedAt: Date | null;
  declare rolledBackAt: Date | null;
  declare lastError: string | null;
  declare requestId: string;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    ContentRollout.init({
      id: id(),
      packId: { type: DataTypes.STRING(96), allowNull: false, field: "pack_id" },
      checksum: { type: DataTypes.STRING(128), allowNull: false },
      stage: { type: DataTypes.STRING(24), allowNull: false },
      approvalStatus: { type: DataTypes.STRING(24), allowNull: false, field: "approval_status" },
      serverIdsData: { type: DataTypes.TEXT, allowNull: false, field: "server_ids_data" },
      testAccountsData: { type: DataTypes.TEXT("long"), allowNull: false, field: "test_accounts_data" },
      percentageBps: { type: DataTypes.INTEGER, allowNull: false, field: "percentage_bps" },
      hashSalt: { type: DataTypes.STRING(64), allowNull: false, field: "hash_salt" },
      stagingDatabase: { type: DataTypes.STRING(96), allowNull: false, field: "staging_database" },
      dryRunData: { type: DataTypes.TEXT("long"), allowNull: true, field: "dry_run_data" },
      diffData: { type: DataTypes.TEXT("long"), allowNull: true, field: "diff_data" },
      impactData: { type: DataTypes.TEXT("long"), allowNull: true, field: "impact_data" },
      migrationCheckData: { type: DataTypes.TEXT("long"), allowNull: true, field: "migration_check_data" },
      rollbackStrategy: { type: DataTypes.STRING(40), allowNull: false, field: "rollback_strategy" },
      priorChecksum: { type: DataTypes.STRING(128), allowNull: true, field: "prior_checksum" },
      priorEnabled: { type: DataTypes.BOOLEAN, allowNull: false, field: "prior_enabled" },
      errorThresholdBps: { type: DataTypes.INTEGER, allowNull: false, field: "error_threshold_bps" },
      minimumSampleSize: { type: DataTypes.INTEGER, allowNull: false, field: "minimum_sample_size" },
      createdByAdminId: { type: DataTypes.STRING(36), allowNull: false, field: "created_by_admin_id" },
      approvedByAdminId: { type: DataTypes.STRING(36), allowNull: true, field: "approved_by_admin_id" },
      approvedAt: { type: DataTypes.DATE, allowNull: true, field: "approved_at" },
      activatedAt: { type: DataTypes.DATE, allowNull: true, field: "activated_at" },
      rolledBackAt: { type: DataTypes.DATE, allowNull: true, field: "rolled_back_at" },
      lastError: { type: DataTypes.TEXT, allowNull: true, field: "last_error" },
      requestId: { type: DataTypes.STRING(96), allowNull: false, unique: true, field: "request_id" },
    }, options(sequelize, "content_rollouts"));
  }
}

export class ContentRolloutObservation extends Model {
  declare id: string;
  declare rolloutId: string;
  declare bucketStart: Date;
  declare requests: string;
  declare errors: string;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    ContentRolloutObservation.init({
      id: id(),
      rolloutId: { type: DataTypes.STRING(36), allowNull: false, field: "rollout_id" },
      bucketStart: { type: DataTypes.DATE, allowNull: false, field: "bucket_start" },
      requests: { type: DataTypes.BIGINT, allowNull: false },
      errors: { type: DataTypes.BIGINT, allowNull: false },
    }, options(sequelize, "content_rollout_observations"));
  }
}

export class ContentRollbackQuarantine extends Model {
  declare id: string;
  declare rolloutId: string;
  declare ownerId: string;
  declare dataType: string;
  declare stableId: string;
  declare payloadData: string;
  declare status: "QUARANTINED" | "RESTORED" | "COMPENSATED";
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    ContentRollbackQuarantine.init({
      id: id(),
      rolloutId: { type: DataTypes.STRING(36), allowNull: false, field: "rollout_id" },
      ownerId: { type: DataTypes.STRING(36), allowNull: false, field: "owner_id" },
      dataType: { type: DataTypes.STRING(32), allowNull: false, field: "data_type" },
      stableId: { type: DataTypes.STRING(96), allowNull: false, field: "stable_id" },
      payloadData: { type: DataTypes.TEXT("long"), allowNull: false, field: "payload_data" },
      status: { type: DataTypes.STRING(16), allowNull: false },
    }, options(sequelize, "content_rollback_quarantine"));
  }
}

export type RiskSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export class RiskSignal extends Model {
  declare id: string;
  declare fingerprint: string;
  declare signalType: string;
  declare severity: RiskSeverity;
  declare subjectType: string;
  declare subjectId: string;
  declare score: number;
  declare evidenceData: string;
  declare status: "OPEN" | "REVIEWED" | "DISMISSED" | "ACTIONED";
  declare firstSeenAt: Date;
  declare lastSeenAt: Date;
  declare expiresAt: Date;
  declare occurrenceCount: number;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    RiskSignal.init({
      id: id(),
      fingerprint: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      signalType: { type: DataTypes.STRING(48), allowNull: false, field: "signal_type" },
      severity: { type: DataTypes.STRING(16), allowNull: false },
      subjectType: { type: DataTypes.STRING(24), allowNull: false, field: "subject_type" },
      subjectId: { type: DataTypes.STRING(96), allowNull: false, field: "subject_id" },
      score: { type: DataTypes.INTEGER, allowNull: false },
      evidenceData: { type: DataTypes.TEXT("long"), allowNull: false, field: "evidence_data" },
      status: { type: DataTypes.STRING(16), allowNull: false },
      firstSeenAt: { type: DataTypes.DATE, allowNull: false, field: "first_seen_at" },
      lastSeenAt: { type: DataTypes.DATE, allowNull: false, field: "last_seen_at" },
      expiresAt: { type: DataTypes.DATE, allowNull: false, field: "expires_at" },
      occurrenceCount: { type: DataTypes.INTEGER, allowNull: false, field: "occurrence_count" },
    }, options(sequelize, "risk_signals"));
  }
}

export class RiskGovernanceCase extends Model {
  declare id: string;
  declare riskSignalId: string | null;
  declare targetAccountId: string;
  declare action: "WARNING" | "MUTE" | "TEMP_BAN";
  declare status: "APPLIED" | "APPEALED" | "UPHELD" | "REVOKED" | "EXPIRED";
  declare ruleId: string;
  declare reason: string;
  declare durationMinutes: number;
  declare startsAt: Date;
  declare expiresAt: Date | null;
  declare appealId: string | null;
  declare resolution: string | null;
  declare createdByAdminId: string;
  declare resolvedByAdminId: string | null;
  declare requestId: string;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    RiskGovernanceCase.init({
      id: id(),
      riskSignalId: { type: DataTypes.STRING(36), allowNull: true, field: "risk_signal_id" },
      targetAccountId: { type: DataTypes.STRING(36), allowNull: false, field: "target_account_id" },
      action: { type: DataTypes.STRING(16), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      ruleId: { type: DataTypes.STRING(64), allowNull: false, field: "rule_id" },
      reason: { type: DataTypes.TEXT, allowNull: false },
      durationMinutes: { type: DataTypes.INTEGER, allowNull: false, field: "duration_minutes" },
      startsAt: { type: DataTypes.DATE, allowNull: false, field: "starts_at" },
      expiresAt: { type: DataTypes.DATE, allowNull: true, field: "expires_at" },
      appealId: { type: DataTypes.STRING(36), allowNull: true, field: "appeal_id" },
      resolution: { type: DataTypes.TEXT, allowNull: true },
      createdByAdminId: { type: DataTypes.STRING(36), allowNull: false, field: "created_by_admin_id" },
      resolvedByAdminId: { type: DataTypes.STRING(36), allowNull: true, field: "resolved_by_admin_id" },
      requestId: { type: DataTypes.STRING(96), allowNull: false, unique: true, field: "request_id" },
    }, options(sequelize, "risk_governance_cases"));
  }
}

export const V14_MODELS = [
  OperationsCalendarEvent,
  OperationsEventRun,
  ContentRollout,
  ContentRolloutObservation,
  ContentRollbackQuarantine,
  RiskSignal,
  RiskGovernanceCase,
] as const;

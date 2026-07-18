import { DataTypes, Model, type Sequelize } from "sequelize";
import type { PartyCombatRole } from "../../../content/catalog/ContentTypes.js";

const id = () => ({
  type: DataTypes.STRING(36),
  primaryKey: true,
  defaultValue: DataTypes.UUIDV4,
});
const characterId = () => ({
  type: DataTypes.STRING(36),
  allowNull: false,
  field: "character_id",
});
const organizationId = () => ({
  type: DataTypes.STRING(36),
  allowNull: false,
  field: "organization_id",
});
const options = (sequelize: Sequelize, tableName: string, timestamps = true) => ({
  sequelize,
  tableName,
  underscored: true,
  ...(timestamps ? {} : { createdAt: "created_at", updatedAt: false as const }),
});

export class SectApplication extends Model {
  declare id: string;
  declare organizationId: string;
  declare characterId: string;
  declare status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  declare message: string;
  declare reviewedBy: string | null;
  declare reviewedAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    SectApplication.init({
      id: id(),
      organizationId: organizationId(),
      characterId: characterId(),
      status: { type: DataTypes.STRING(16), allowNull: false },
      message: { type: DataTypes.STRING(500), allowNull: false },
      reviewedBy: { type: DataTypes.STRING(36), allowNull: true, field: "reviewed_by" },
      reviewedAt: { type: DataTypes.DATE, allowNull: true, field: "reviewed_at" },
    }, {
      ...options(sequelize, "sect_applications"),
      indexes: [{ unique: true, fields: ["organization_id", "character_id"] }],
    });
  }
}

export class SectAuditLog extends Model {
  declare id: string;
  declare organizationId: string;
  declare actorCharacterId: string | null;
  declare action: string;
  declare targetId: string | null;
  declare requestId: string | null;
  declare data: string;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    SectAuditLog.init({
      id: id(),
      organizationId: organizationId(),
      actorCharacterId: { type: DataTypes.STRING(36), allowNull: true, field: "actor_character_id" },
      action: { type: DataTypes.STRING(40), allowNull: false },
      targetId: { type: DataTypes.STRING(96), allowNull: true, field: "target_id" },
      requestId: { type: DataTypes.STRING(96), allowNull: true, unique: true, field: "request_id" },
      data: { type: DataTypes.TEXT("long"), allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, field: "created_at" },
    }, {
      ...options(sequelize, "sect_audit_logs", false),
      indexes: [{ fields: ["organization_id", "created_at"] }],
    });
  }
}

export class SectWarehouseEntry extends Model {
  declare id: string;
  declare organizationId: string;
  declare characterId: string;
  declare action: "DEPOSIT" | "WITHDRAW";
  declare itemId: string;
  declare quantity: number;
  declare balanceAfter: number;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    SectWarehouseEntry.init({
      id: id(),
      organizationId: organizationId(),
      characterId: characterId(),
      action: { type: DataTypes.STRING(16), allowNull: false },
      itemId: { type: DataTypes.STRING(64), allowNull: false, field: "item_id" },
      quantity: { type: DataTypes.INTEGER, allowNull: false },
      balanceAfter: { type: DataTypes.INTEGER, allowNull: false, field: "balance_after" },
      createdAt: { type: DataTypes.DATE, allowNull: false, field: "created_at" },
    }, {
      ...options(sequelize, "sect_warehouse_entries", false),
      indexes: [{ fields: ["organization_id", "created_at"] }],
    });
  }
}

export class SectQueueJob extends Model {
  declare id: string;
  declare organizationId: string;
  declare kind: "FACILITY" | "RESEARCH";
  declare definitionId: string;
  declare requestId: string;
  declare status: "ACTIVE" | "COMPLETED" | "CANCELLED";
  declare snapshotData: string;
  declare resultData: string | null;
  declare startedAt: Date;
  declare completesAt: Date;
  declare settledAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    SectQueueJob.init({
      id: id(),
      organizationId: organizationId(),
      kind: { type: DataTypes.STRING(16), allowNull: false },
      definitionId: { type: DataTypes.STRING(64), allowNull: false, field: "definition_id" },
      requestId: { type: DataTypes.STRING(96), allowNull: false, unique: true, field: "request_id" },
      status: { type: DataTypes.STRING(16), allowNull: false },
      snapshotData: { type: DataTypes.TEXT("long"), allowNull: false, field: "snapshot_data" },
      resultData: { type: DataTypes.TEXT("long"), allowNull: true, field: "result_data" },
      startedAt: { type: DataTypes.DATE, allowNull: false, field: "started_at" },
      completesAt: { type: DataTypes.DATE, allowNull: false, field: "completes_at" },
      settledAt: { type: DataTypes.DATE, allowNull: true, field: "settled_at" },
    }, {
      ...options(sequelize, "sect_queue_jobs"),
      indexes: [{ fields: ["organization_id", "status", "completes_at"] }],
    });
  }
}

export class SectDiplomacy extends Model {
  declare id: string;
  declare leftOrganizationId: string;
  declare rightOrganizationId: string;
  declare relation: "ALLIANCE" | "FRIENDLY" | "NEUTRAL" | "HOSTILE";
  declare status: "PROPOSED" | "ACTIVE" | "REJECTED" | "ENDED";
  declare initiatedBy: string;
  declare requestId: string;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    SectDiplomacy.init({
      id: id(),
      leftOrganizationId: { type: DataTypes.STRING(36), allowNull: false, field: "left_organization_id" },
      rightOrganizationId: { type: DataTypes.STRING(36), allowNull: false, field: "right_organization_id" },
      relation: { type: DataTypes.STRING(16), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      initiatedBy: { type: DataTypes.STRING(36), allowNull: false, field: "initiated_by" },
      requestId: { type: DataTypes.STRING(96), allowNull: false, unique: true, field: "request_id" },
    }, {
      ...options(sequelize, "sect_diplomacy"),
      indexes: [{ unique: true, fields: ["left_organization_id", "right_organization_id"] }],
    });
  }
}

export class SectTaskProgress extends Model {
  declare id: string;
  declare organizationId: string;
  declare taskId: string;
  declare periodKey: string;
  declare status: "ACTIVE" | "COMPLETED";
  declare progress: number;
  declare contributorsData: string;
  declare rewardData: string | null;
  declare startedAt: Date;
  declare completedAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    SectTaskProgress.init({
      id: id(),
      organizationId: organizationId(),
      taskId: { type: DataTypes.STRING(64), allowNull: false, field: "task_id" },
      periodKey: { type: DataTypes.STRING(32), allowNull: false, field: "period_key" },
      status: { type: DataTypes.STRING(16), allowNull: false },
      progress: { type: DataTypes.INTEGER, allowNull: false },
      contributorsData: { type: DataTypes.TEXT("long"), allowNull: false, field: "contributors_data" },
      rewardData: { type: DataTypes.TEXT("long"), allowNull: true, field: "reward_data" },
      startedAt: { type: DataTypes.DATE, allowNull: false, field: "started_at" },
      completedAt: { type: DataTypes.DATE, allowNull: true, field: "completed_at" },
    }, {
      ...options(sequelize, "sect_task_progress"),
      indexes: [{ unique: true, fields: ["organization_id", "task_id", "period_key"] }],
    });
  }
}

export class PartyInstance extends Model {
  declare id: string;
  declare leaderCharacterId: string;
  declare targetRaidId: string | null;
  declare status: "OPEN" | "MATCHING" | "IN_RAID" | "DISBANDED";
  declare maxMembers: number;
  declare settingsData: string;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    PartyInstance.init({
      id: id(),
      leaderCharacterId: { type: DataTypes.STRING(36), allowNull: false, field: "leader_character_id" },
      targetRaidId: { type: DataTypes.STRING(64), allowNull: true, field: "target_raid_id" },
      status: { type: DataTypes.STRING(16), allowNull: false },
      maxMembers: { type: DataTypes.INTEGER, allowNull: false, field: "max_members" },
      settingsData: { type: DataTypes.TEXT, allowNull: false, field: "settings_data" },
    }, options(sequelize, "party_instances"));
  }
}

export class PartyMemberV13 extends Model {
  declare id: string;
  declare partyId: string;
  declare characterId: string;
  declare role: PartyCombatRole;
  declare status: "INVITED" | "APPLIED" | "ACTIVE" | "LEFT";
  declare ready: boolean;
  declare contribution: string;
  declare joinedAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    PartyMemberV13.init({
      id: id(),
      partyId: { type: DataTypes.STRING(36), allowNull: false, field: "party_id" },
      characterId: characterId(),
      role: { type: DataTypes.STRING(16), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      ready: { type: DataTypes.BOOLEAN, allowNull: false },
      contribution: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
      joinedAt: { type: DataTypes.DATE, allowNull: true, field: "joined_at" },
    }, {
      ...options(sequelize, "party_members_v13"),
      indexes: [
        { unique: true, fields: ["party_id", "character_id"] },
        { fields: ["character_id", "status"] },
      ],
    });
  }
}

export class RaidRun extends Model {
  declare id: string;
  declare partyId: string;
  declare definitionId: string;
  declare requestId: string;
  declare seed: string;
  declare status: "ACTIVE" | "WIPED" | "CLEARED" | "EXTRACTED" | "ABANDONED";
  declare snapshotData: string;
  declare stateData: string;
  declare lootData: string | null;
  declare startedAt: Date;
  declare deadlineAt: Date;
  declare settledAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    RaidRun.init({
      id: id(),
      partyId: { type: DataTypes.STRING(36), allowNull: false, field: "party_id" },
      definitionId: { type: DataTypes.STRING(64), allowNull: false, field: "definition_id" },
      requestId: { type: DataTypes.STRING(96), allowNull: false, unique: true, field: "request_id" },
      seed: { type: DataTypes.STRING(64), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      snapshotData: { type: DataTypes.TEXT("long"), allowNull: false, field: "snapshot_data" },
      stateData: { type: DataTypes.TEXT("long"), allowNull: false, field: "state_data" },
      lootData: { type: DataTypes.TEXT("long"), allowNull: true, field: "loot_data" },
      startedAt: { type: DataTypes.DATE, allowNull: false, field: "started_at" },
      deadlineAt: { type: DataTypes.DATE, allowNull: false, field: "deadline_at" },
      settledAt: { type: DataTypes.DATE, allowNull: true, field: "settled_at" },
    }, {
      ...options(sequelize, "raid_runs"),
      indexes: [{ fields: ["party_id", "status"] }],
    });
  }
}

export class RaidParticipant extends Model {
  declare id: string;
  declare raidRunId: string;
  declare characterId: string;
  declare role: PartyCombatRole;
  declare status: "ACTIVE" | "WIPED" | "EXTRACTED";
  declare contribution: string;
  declare rewardData: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    RaidParticipant.init({
      id: id(),
      raidRunId: { type: DataTypes.STRING(36), allowNull: false, field: "raid_run_id" },
      characterId: characterId(),
      role: { type: DataTypes.STRING(16), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      contribution: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
      rewardData: { type: DataTypes.TEXT("long"), allowNull: true, field: "reward_data" },
    }, {
      ...options(sequelize, "raid_participants"),
      indexes: [
        { unique: true, fields: ["raid_run_id", "character_id"] },
        { fields: ["character_id", "status"] },
      ],
    });
  }
}

export class RaidAction extends Model {
  declare id: string;
  declare raidRunId: string;
  declare characterId: string;
  declare stageId: string;
  declare round: number;
  declare attempt: number;
  declare action: string;
  declare requestId: string;
  declare contribution: number;
  declare proof: string;
  declare data: string;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    RaidAction.init({
      id: id(),
      raidRunId: { type: DataTypes.STRING(36), allowNull: false, field: "raid_run_id" },
      characterId: characterId(),
      stageId: { type: DataTypes.STRING(64), allowNull: false, field: "stage_id" },
      round: { type: DataTypes.INTEGER, allowNull: false },
      attempt: { type: DataTypes.INTEGER, allowNull: false },
      action: { type: DataTypes.STRING(16), allowNull: false },
      requestId: { type: DataTypes.STRING(96), allowNull: false, unique: true, field: "request_id" },
      contribution: { type: DataTypes.INTEGER, allowNull: false },
      proof: { type: DataTypes.STRING(64), allowNull: false },
      data: { type: DataTypes.TEXT, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, field: "created_at" },
    }, {
      ...options(sequelize, "raid_actions", false),
      indexes: [{ fields: ["raid_run_id", "stage_id", "attempt", "round"] }],
    });
  }
}

export class MultiplayerWorldInstance extends Model {
  declare id: string;
  declare definitionId: string;
  declare kind: "BOSS" | "EVENT";
  declare requestId: string;
  declare seed: string;
  declare status: "ACTIVE" | "COMPLETED" | "FAILED" | "CANCELLED";
  declare stateData: string;
  declare startsAt: Date;
  declare endsAt: Date;
  declare settledAt: Date | null;
  declare resultData: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    MultiplayerWorldInstance.init({
      id: id(),
      definitionId: { type: DataTypes.STRING(64), allowNull: false, field: "definition_id" },
      kind: { type: DataTypes.STRING(16), allowNull: false },
      requestId: { type: DataTypes.STRING(96), allowNull: false, unique: true, field: "request_id" },
      seed: { type: DataTypes.STRING(64), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      stateData: { type: DataTypes.TEXT("long"), allowNull: false, field: "state_data" },
      startsAt: { type: DataTypes.DATE, allowNull: false, field: "starts_at" },
      endsAt: { type: DataTypes.DATE, allowNull: false, field: "ends_at" },
      settledAt: { type: DataTypes.DATE, allowNull: true, field: "settled_at" },
      resultData: { type: DataTypes.TEXT("long"), allowNull: true, field: "result_data" },
    }, {
      ...options(sequelize, "multiplayer_world_instances"),
      indexes: [{ fields: ["definition_id", "status"] }],
    });
  }
}

export class MultiplayerWorldParticipant extends Model {
  declare id: string;
  declare instanceId: string;
  declare characterId: string;
  declare contribution: string;
  declare actionCount: number;
  declare eligible: boolean;
  declare lastAction: string | null;
  declare lastActionAt: Date | null;
  declare rewardData: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    MultiplayerWorldParticipant.init({
      id: id(),
      instanceId: { type: DataTypes.STRING(36), allowNull: false, field: "instance_id" },
      characterId: characterId(),
      contribution: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
      actionCount: { type: DataTypes.INTEGER, allowNull: false, field: "action_count" },
      eligible: { type: DataTypes.BOOLEAN, allowNull: false },
      lastAction: { type: DataTypes.STRING(16), allowNull: true, field: "last_action" },
      lastActionAt: { type: DataTypes.DATE, allowNull: true, field: "last_action_at" },
      rewardData: { type: DataTypes.TEXT("long"), allowNull: true, field: "reward_data" },
    }, {
      ...options(sequelize, "multiplayer_world_participants"),
      indexes: [{ unique: true, fields: ["instance_id", "character_id"] }],
    });
  }
}

export class MultiplayerWorldAction extends Model {
  declare id: string;
  declare instanceId: string;
  declare characterId: string;
  declare action: string;
  declare requestId: string;
  declare contribution: string;
  declare proof: string;
  declare data: string;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    MultiplayerWorldAction.init({
      id: id(),
      instanceId: { type: DataTypes.STRING(36), allowNull: false, field: "instance_id" },
      characterId: characterId(),
      action: { type: DataTypes.STRING(16), allowNull: false },
      requestId: { type: DataTypes.STRING(96), allowNull: false, unique: true, field: "request_id" },
      contribution: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
      proof: { type: DataTypes.STRING(64), allowNull: false },
      data: { type: DataTypes.TEXT, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, field: "created_at" },
    }, {
      ...options(sequelize, "multiplayer_world_actions", false),
      indexes: [{ fields: ["instance_id", "created_at"] }],
    });
  }
}

export const V13_MODELS = [
  SectApplication,
  SectAuditLog,
  SectWarehouseEntry,
  SectQueueJob,
  SectDiplomacy,
  SectTaskProgress,
  PartyInstance,
  PartyMemberV13,
  RaidRun,
  RaidParticipant,
  RaidAction,
  MultiplayerWorldInstance,
  MultiplayerWorldParticipant,
  MultiplayerWorldAction,
];

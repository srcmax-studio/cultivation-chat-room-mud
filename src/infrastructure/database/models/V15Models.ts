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

export class SeasonRuntimeState extends Model {
  declare id: string;
  declare currentSeasonId: string;
  declare previousSeasonId: string | null;
  declare revision: number;
  declare switchedAt: Date;
  declare lastSwitchId: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    SeasonRuntimeState.init({
      id: { type: DataTypes.STRING(16), primaryKey: true },
      currentSeasonId: { type: DataTypes.STRING(64), allowNull: false, field: "current_season_id" },
      previousSeasonId: { type: DataTypes.STRING(64), allowNull: true, field: "previous_season_id" },
      revision: { type: DataTypes.INTEGER, allowNull: false },
      switchedAt: { type: DataTypes.DATE, allowNull: false, field: "switched_at" },
      lastSwitchId: { type: DataTypes.STRING(36), allowNull: true, field: "last_switch_id" },
    }, options(sequelize, "season_runtime_states"));
  }
}

export class SeasonSwitchRecord extends Model {
  declare id: string;
  declare action: "SWITCH" | "ROLLBACK" | "SETTLE" | "COMPENSATE";
  declare fromSeasonId: string | null;
  declare toSeasonId: string;
  declare status: "COMPLETED" | "FAILED";
  declare operatorAdminId: string;
  declare reason: string;
  declare requestId: string;
  declare snapshotData: string;
  declare settledCount: number;
  declare compensatedCount: number;
  declare completedAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    SeasonSwitchRecord.init({
      id: id(),
      action: { type: DataTypes.STRING(16), allowNull: false },
      fromSeasonId: { type: DataTypes.STRING(64), allowNull: true, field: "from_season_id" },
      toSeasonId: { type: DataTypes.STRING(64), allowNull: false, field: "to_season_id" },
      status: { type: DataTypes.STRING(16), allowNull: false },
      operatorAdminId: { type: DataTypes.STRING(36), allowNull: false, field: "operator_admin_id" },
      reason: { type: DataTypes.TEXT, allowNull: false },
      requestId: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: "request_id" },
      snapshotData: { type: DataTypes.TEXT("long"), allowNull: false, field: "snapshot_data" },
      settledCount: { type: DataTypes.INTEGER, allowNull: false, field: "settled_count" },
      compensatedCount: { type: DataTypes.INTEGER, allowNull: false, field: "compensated_count" },
      completedAt: { type: DataTypes.DATE, allowNull: true, field: "completed_at" },
    }, options(sequelize, "season_switches"));
  }
}

export class SeasonSettlement extends Model {
  declare id: string;
  declare seasonId: string;
  declare characterId: string;
  declare switchId: string | null;
  declare finalPoints: number;
  declare finalWins: number;
  declare finalLosses: number;
  declare placementMatches: number;
  declare divisionId: string | null;
  declare finalRank: number;
  declare rewardTierId: string | null;
  declare rewardData: string;
  declare ledgerTransactionIdsData: string;
  declare settledAt: Date;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    SeasonSettlement.init({
      id: id(),
      seasonId: { type: DataTypes.STRING(64), allowNull: false, field: "season_id" },
      characterId: { type: DataTypes.STRING(36), allowNull: false, field: "character_id" },
      switchId: { type: DataTypes.STRING(36), allowNull: true, field: "switch_id" },
      finalPoints: { type: DataTypes.INTEGER, allowNull: false, field: "final_points" },
      finalWins: { type: DataTypes.INTEGER, allowNull: false, field: "final_wins" },
      finalLosses: { type: DataTypes.INTEGER, allowNull: false, field: "final_losses" },
      placementMatches: { type: DataTypes.INTEGER, allowNull: false, field: "placement_matches" },
      divisionId: { type: DataTypes.STRING(64), allowNull: true, field: "division_id" },
      finalRank: { type: DataTypes.INTEGER, allowNull: false, field: "final_rank" },
      rewardTierId: { type: DataTypes.STRING(64), allowNull: true, field: "reward_tier_id" },
      rewardData: { type: DataTypes.TEXT("long"), allowNull: false, field: "reward_data" },
      ledgerTransactionIdsData: { type: DataTypes.TEXT("long"), allowNull: false, field: "ledger_transaction_ids_data" },
      settledAt: { type: DataTypes.DATE, allowNull: false, field: "settled_at" },
    }, options(sequelize, "season_settlements"));
  }
}

export class SeasonCompensation extends Model {
  declare id: string;
  declare switchId: string;
  declare seasonId: string;
  declare characterId: string;
  declare rewardData: string;
  declare ledgerTransactionIdsData: string;
  declare requestId: string;
  declare grantedAt: Date;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    SeasonCompensation.init({
      id: id(),
      switchId: { type: DataTypes.STRING(36), allowNull: false, field: "switch_id" },
      seasonId: { type: DataTypes.STRING(64), allowNull: false, field: "season_id" },
      characterId: { type: DataTypes.STRING(36), allowNull: false, field: "character_id" },
      rewardData: { type: DataTypes.TEXT("long"), allowNull: false, field: "reward_data" },
      ledgerTransactionIdsData: { type: DataTypes.TEXT("long"), allowNull: false, field: "ledger_transaction_ids_data" },
      requestId: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: "request_id" },
      grantedAt: { type: DataTypes.DATE, allowNull: false, field: "granted_at" },
    }, options(sequelize, "season_compensations"));
  }
}

export const V15_MODELS = [
  SeasonRuntimeState,
  SeasonSwitchRecord,
  SeasonSettlement,
  SeasonCompensation,
] as const;

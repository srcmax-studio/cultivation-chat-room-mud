import { DataTypes, Model, type Sequelize } from "sequelize";
export type CombatType = "FRIENDLY_DUEL" | "RANKED" | "EXPEDITION";
export type CombatStatus = "PENDING" | "COMPLETED" | "DECLINED";
export class CombatInstance extends Model {
  declare id: string;
  declare type: CombatType;
  declare status: CombatStatus;
  declare challengerId: string;
  declare opponentId: string | null;
  declare seed: string;
  declare challengerTactic: string;
  declare opponentTactic: string;
  declare snapshotData: string;
  declare roundLogData: string;
  declare resultData: string | null;
  declare resolvedAt: Date | null;
  declare createdAt: Date;
  static initialize(sequelize: Sequelize): void {
    CombatInstance.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        type: { type: DataTypes.STRING(24), allowNull: false },
        status: { type: DataTypes.STRING(16), allowNull: false },
        challengerId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "challenger_id",
        },
        opponentId: {
          type: DataTypes.STRING(36),
          allowNull: true,
          field: "opponent_id",
        },
        seed: { type: DataTypes.STRING(64), allowNull: false },
        challengerTactic: {
          type: DataTypes.STRING(16),
          allowNull: false,
          field: "challenger_tactic",
        },
        opponentTactic: {
          type: DataTypes.STRING(16),
          allowNull: false,
          field: "opponent_tactic",
        },
        snapshotData: {
          type: DataTypes.TEXT("long"),
          allowNull: false,
          field: "snapshot_data",
        },
        roundLogData: {
          type: DataTypes.TEXT("long"),
          allowNull: false,
          field: "round_log_data",
        },
        resultData: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: "result_data",
        },
        resolvedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "resolved_at",
        },
      },
      {
        sequelize,
        tableName: "combat_instances",
        underscored: true,
        updatedAt: false,
      },
    );
  }
}

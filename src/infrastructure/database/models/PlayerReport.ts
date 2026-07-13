import { DataTypes, Model, type Sequelize } from "sequelize";
export class PlayerReport extends Model {
  declare id: string;
  declare reporterId: string;
  declare targetId: string;
  declare reason: string;
  declare status: "OPEN" | "RESOLVED";
  declare resolvedByAccountId: string | null;
  declare resolution: string | null;
  static initialize(sequelize: Sequelize): void {
    PlayerReport.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        reporterId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "reporter_id",
        },
        targetId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "target_id",
        },
        reason: { type: DataTypes.TEXT, allowNull: false },
        status: { type: DataTypes.STRING(16), allowNull: false },
        resolvedByAccountId: {
          type: DataTypes.STRING(36),
          allowNull: true,
          field: "resolved_by_account_id",
        },
        resolution: { type: DataTypes.TEXT, allowNull: true },
      },
      { sequelize, tableName: "player_reports", underscored: true },
    );
  }
}

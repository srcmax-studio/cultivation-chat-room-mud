import { DataTypes, Model, type Sequelize } from "sequelize";
export class ModerationAppeal extends Model {
  declare id: string;
  declare accountId: string;
  declare reason: string;
  declare status: "OPEN" | "RESOLVED";
  declare resolution: string | null;
  static initialize(sequelize: Sequelize): void {
    ModerationAppeal.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        accountId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "account_id",
        },
        reason: { type: DataTypes.TEXT, allowNull: false },
        status: { type: DataTypes.STRING(16), allowNull: false },
        resolution: { type: DataTypes.TEXT, allowNull: true },
      },
      { sequelize, tableName: "moderation_appeals", underscored: true },
    );
  }
}

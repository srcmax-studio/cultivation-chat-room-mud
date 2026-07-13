import { DataTypes, Model, type Sequelize } from "sequelize";
export class ModerationAction extends Model {
  declare id: string;
  declare operatorAccountId: string;
  declare targetAccountId: string;
  declare type: "MUTE" | "BAN" | "UNMUTE" | "UNBAN";
  declare reason: string;
  declare requestId: string;
  declare expiresAt: Date | null;
  static initialize(sequelize: Sequelize): void {
    ModerationAction.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        operatorAccountId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "operator_account_id",
        },
        targetAccountId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "target_account_id",
        },
        type: { type: DataTypes.STRING(16), allowNull: false },
        reason: { type: DataTypes.TEXT, allowNull: false },
        requestId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          unique: true,
          field: "request_id",
        },
        expiresAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "expires_at",
        },
      },
      {
        sequelize,
        tableName: "moderation_actions",
        underscored: true,
        updatedAt: false,
      },
    );
  }
}

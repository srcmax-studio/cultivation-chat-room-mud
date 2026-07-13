import { DataTypes, Model, type Sequelize } from "sequelize";

export type AccountRole =
  | "PLAYER"
  | "HELPER"
  | "MODERATOR"
  | "GAME_MASTER"
  | "ADMIN"
  | "OWNER";

export class Account extends Model {
  declare id: string;
  declare username: string;
  declare secretHash: string;
  declare role: AccountRole;
  declare bannedUntil: Date | null;
  declare mutedUntil: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    Account.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        username: {
          type: DataTypes.STRING(64),
          allowNull: false,
          unique: true,
        },
        secretHash: {
          type: DataTypes.STRING(255),
          allowNull: false,
          field: "secret_hash",
        },
        role: {
          type: DataTypes.STRING(32),
          allowNull: false,
          defaultValue: "PLAYER",
        },
        bannedUntil: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "banned_until",
        },
        mutedUntil: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "muted_until",
        },
      },
      {
        sequelize,
        tableName: "accounts",
        underscored: true,
      },
    );
  }
}

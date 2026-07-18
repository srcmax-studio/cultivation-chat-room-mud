import { DataTypes, Model, type Sequelize } from "sequelize";

export class PlayerSession extends Model {
  declare id: string;
  declare familyId: string;
  declare accountId: string;
  declare characterId: string;
  declare tokenHash: string;
  declare deviceName: string;
  declare remoteAddress: string;
  declare expiresAt: Date;
  declare lastUsedAt: Date;
  declare revokedAt: Date | null;
  declare revokeReason: string | null;
  declare rotatedToId: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    PlayerSession.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        familyId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "family_id",
        },
        accountId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "account_id",
        },
        characterId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "character_id",
        },
        tokenHash: {
          type: DataTypes.STRING(64),
          allowNull: false,
          unique: true,
          field: "token_hash",
        },
        deviceName: {
          type: DataTypes.STRING(128),
          allowNull: false,
          field: "device_name",
        },
        remoteAddress: {
          type: DataTypes.STRING(128),
          allowNull: false,
          field: "remote_address",
        },
        expiresAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: "expires_at",
        },
        lastUsedAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: "last_used_at",
        },
        revokedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "revoked_at",
        },
        revokeReason: {
          type: DataTypes.STRING(32),
          allowNull: true,
          field: "revoke_reason",
        },
        rotatedToId: {
          type: DataTypes.STRING(36),
          allowNull: true,
          field: "rotated_to_id",
        },
      },
      {
        sequelize,
        tableName: "player_sessions",
        underscored: true,
        indexes: [
          { fields: ["account_id", "expires_at"] },
          { fields: ["family_id", "created_at"] },
        ],
      },
    );
  }
}

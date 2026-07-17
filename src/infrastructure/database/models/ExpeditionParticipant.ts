import { DataTypes, Model, type Sequelize } from "sequelize";

export type ExpeditionParticipantRole = "LEADER" | "MEMBER";
export type ExpeditionParticipantStatus = "ACTIVE" | "EXTRACTED" | "FAILED";

export class ExpeditionParticipant extends Model {
  declare id: string;
  declare expeditionId: string;
  declare characterId: string;
  declare role: ExpeditionParticipantRole;
  declare status: ExpeditionParticipantStatus;
  declare rewardData: string | null;
  declare settledAt: Date | null;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    ExpeditionParticipant.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        expeditionId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "expedition_id",
        },
        characterId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "character_id",
        },
        role: { type: DataTypes.STRING(16), allowNull: false },
        status: { type: DataTypes.STRING(16), allowNull: false },
        rewardData: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: "reward_data",
        },
        settledAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "settled_at",
        },
      },
      {
        sequelize,
        tableName: "expedition_participants",
        underscored: true,
        indexes: [
          {
            unique: true,
            fields: ["expedition_id", "character_id"],
          },
          { fields: ["character_id", "status"] },
        ],
      },
    );
  }
}

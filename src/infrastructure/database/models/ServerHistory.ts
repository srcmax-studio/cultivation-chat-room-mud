import { DataTypes, Model, type Sequelize } from "sequelize";
export class ServerHistory extends Model {
  declare id: string;
  declare eventType: string;
  declare actorCharacterId: string | null;
  declare referenceId: string;
  declare summary: string;
  declare metadata: string | null;
  declare createdAt: Date;
  static initialize(sequelize: Sequelize): void {
    ServerHistory.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        eventType: {
          type: DataTypes.STRING(32),
          allowNull: false,
          field: "event_type",
        },
        actorCharacterId: {
          type: DataTypes.STRING(36),
          allowNull: true,
          field: "actor_character_id",
        },
        referenceId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          field: "reference_id",
        },
        summary: { type: DataTypes.TEXT, allowNull: false },
        metadata: { type: DataTypes.TEXT, allowNull: true },
      },
      {
        sequelize,
        tableName: "server_history",
        underscored: true,
        updatedAt: false,
        indexes: [{ unique: true, fields: ["event_type", "reference_id"] }],
      },
    );
  }
}

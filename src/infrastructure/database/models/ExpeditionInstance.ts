import { DataTypes, Model, type Sequelize } from "sequelize";
export type ExpeditionStatus = "ACTIVE" | "EXTRACTED" | "FAILED";
export class ExpeditionInstance extends Model {
  declare id: string;
  declare definitionId: string;
  declare characterId: string;
  declare status: ExpeditionStatus;
  declare seed: string;
  declare definitionData: string | null;
  declare partyData: string;
  declare exploredData: string;
  declare startedAt: Date;
  declare deadlineAt: Date;
  declare settledAt: Date | null;
  declare resultData: string | null;
  static initialize(sequelize: Sequelize): void {
    ExpeditionInstance.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        definitionId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          field: "definition_id",
        },
        characterId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "character_id",
        },
        status: { type: DataTypes.STRING(16), allowNull: false },
        seed: { type: DataTypes.STRING(64), allowNull: false },
        definitionData: {
          type: DataTypes.TEXT("long"),
          allowNull: true,
          field: "definition_data",
        },
        partyData: {
          type: DataTypes.TEXT,
          allowNull: false,
          field: "party_data",
        },
        exploredData: {
          type: DataTypes.TEXT("long"),
          allowNull: false,
          field: "explored_data",
        },
        startedAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: "started_at",
        },
        deadlineAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: "deadline_at",
        },
        settledAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "settled_at",
        },
        resultData: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: "result_data",
        },
      },
      {
        sequelize,
        tableName: "expedition_instances",
        underscored: true,
        updatedAt: false,
      },
    );
  }
}

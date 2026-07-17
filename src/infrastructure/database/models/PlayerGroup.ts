import { DataTypes, Model, type Sequelize } from "sequelize";
export class PlayerGroup extends Model {
  declare id: string;
  declare name: string;
  declare ownerId: string;
  declare announcement: string;
  declare storageData: string;
  declare tasksData: string;
  static initialize(sequelize: Sequelize): void {
    PlayerGroup.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        name: { type: DataTypes.STRING(64), allowNull: false, unique: true },
        ownerId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "owner_id",
        },
        announcement: {
          type: DataTypes.TEXT,
          allowNull: false,
          defaultValue: "",
        },
        storageData: {
          type: DataTypes.TEXT("long"),
          allowNull: false,
          defaultValue: "{}",
          field: "storage_data",
        },
        tasksData: {
          type: DataTypes.TEXT("long"),
          allowNull: false,
          defaultValue: "[]",
          field: "tasks_data",
        },
      },
      { sequelize, tableName: "player_groups", underscored: true },
    );
  }
}

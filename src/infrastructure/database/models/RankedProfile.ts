import { DataTypes, Model, type Sequelize } from "sequelize";
export class RankedProfile extends Model {
  declare characterId: string;
  declare seasonId: string;
  declare points: number;
  declare wins: number;
  declare losses: number;
  declare tactic: string;
  static initialize(sequelize: Sequelize): void {
    RankedProfile.init(
      {
        characterId: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          field: "character_id",
        },
        seasonId: {
          type: DataTypes.STRING(32),
          allowNull: false,
          field: "season_id",
        },
        points: {
          type: DataTypes.INTEGER,
          allowNull: false,
          defaultValue: 1000,
        },
        wins: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        losses: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        tactic: {
          type: DataTypes.STRING(16),
          allowNull: false,
          defaultValue: "BALANCED",
        },
      },
      { sequelize, tableName: "ranked_profiles", underscored: true },
    );
  }
}

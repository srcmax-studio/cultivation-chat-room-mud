import { DataTypes, Model, type Sequelize } from "sequelize";
export class RankedProfile extends Model {
  declare characterId: string;
  declare seasonId: string;
  declare points: number;
  declare wins: number;
  declare losses: number;
  declare tactic: string;
  declare divisionId: string | null;
  declare placementMatches: number;
  declare lastMatchAt: Date | null;
  declare lastDecayAt: Date | null;
  declare inheritedFromSeasonId: string | null;
  declare settledAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;
  static initialize(sequelize: Sequelize): void {
    RankedProfile.init(
      {
        characterId: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          field: "character_id",
        },
        seasonId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          primaryKey: true,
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
        divisionId: {
          type: DataTypes.STRING(64),
          allowNull: true,
          field: "division_id",
        },
        placementMatches: {
          type: DataTypes.INTEGER,
          allowNull: false,
          defaultValue: 0,
          field: "placement_matches",
        },
        lastMatchAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "last_match_at",
        },
        lastDecayAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "last_decay_at",
        },
        inheritedFromSeasonId: {
          type: DataTypes.STRING(64),
          allowNull: true,
          field: "inherited_from_season_id",
        },
        settledAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "settled_at",
        },
      },
      { sequelize, tableName: "ranked_profiles", underscored: true },
    );
  }
}

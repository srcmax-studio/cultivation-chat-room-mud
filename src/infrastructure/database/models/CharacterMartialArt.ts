import { DataTypes, Model, type Sequelize } from "sequelize";

export class CharacterMartialArt extends Model {
  declare id: string;
  declare characterId: string;
  declare martialArtId: string;
  declare proficiency: number;

  static initialize(sequelize: Sequelize): void {
    CharacterMartialArt.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        characterId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "character_id",
        },
        martialArtId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          field: "martial_art_id",
        },
        proficiency: {
          type: DataTypes.INTEGER,
          allowNull: false,
          defaultValue: 0,
        },
      },
      {
        sequelize,
        tableName: "character_martial_arts",
        underscored: true,
        indexes: [
          { unique: true, fields: ["character_id", "martial_art_id"] },
        ],
      },
    );
  }
}

import { DataTypes, Model, type Sequelize } from "sequelize";
import type { EquipmentSlot } from "../../../content/catalog/ContentTypes.js";

export class CharacterEquipment extends Model {
  declare id: string;
  declare characterId: string;
  declare slot: EquipmentSlot;
  declare itemId: string;

  static initialize(sequelize: Sequelize): void {
    CharacterEquipment.init(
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
        slot: { type: DataTypes.STRING(16), allowNull: false },
        itemId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          field: "item_id",
        },
      },
      {
        sequelize,
        tableName: "character_equipment",
        underscored: true,
        indexes: [{ unique: true, fields: ["character_id", "slot"] }],
      },
    );
  }
}

import { DataTypes, Model, type Sequelize } from 'sequelize'

export class CharacterTechnique extends Model {
  declare id: string
  declare characterId: string
  declare techniqueId: string
  declare proficiency: number

  static initialize(sequelize: Sequelize): void {
    CharacterTechnique.init({
      id: { type: DataTypes.STRING(36), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
      characterId: { type: DataTypes.STRING(36), allowNull: false, field: 'character_id' },
      techniqueId: { type: DataTypes.STRING(64), allowNull: false, field: 'technique_id' },
      proficiency: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    }, {
      sequelize,
      tableName: 'character_techniques',
      underscored: true,
      indexes: [{ unique: true, fields: ['character_id', 'technique_id'] }],
    })
  }
}

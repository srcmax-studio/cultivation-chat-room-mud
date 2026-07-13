import { DataTypes, Model, type Sequelize } from 'sequelize'

export class CharacterProfile extends Model {
  declare characterId: string
  declare roomId: string
  declare rootBone: number
  declare spiritualAwareness: number
  declare comprehension: number
  declare luck: number
  declare willpower: number
  declare agility: number
  declare merit: number
  declare karma: number

  static initialize(sequelize: Sequelize): void {
    CharacterProfile.init({
      characterId: { type: DataTypes.STRING(36), primaryKey: true, field: 'character_id' },
      roomId: { type: DataTypes.STRING(64), allowNull: false, field: 'room_id' },
      rootBone: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10, field: 'root_bone' },
      spiritualAwareness: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10, field: 'spiritual_awareness' },
      comprehension: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
      luck: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
      willpower: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
      agility: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
      merit: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      karma: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    }, { sequelize, tableName: 'character_profiles', underscored: true })
  }
}

import { DataTypes, Model, type Sequelize } from 'sequelize'

export type CultivationRecordType = 'MEDITATION' | 'RETREAT'

export class CultivationRecord extends Model {
  declare id: string
  declare characterId: string
  declare type: CultivationRecordType
  declare techniqueId: string
  declare minutes: number
  declare cultivationGain: string
  declare contextData: string
  declare createdAt: Date

  static initialize(sequelize: Sequelize): void {
    CultivationRecord.init({
      id: { type: DataTypes.STRING(36), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
      characterId: { type: DataTypes.STRING(36), allowNull: false, field: 'character_id' },
      type: { type: DataTypes.STRING(16), allowNull: false },
      techniqueId: { type: DataTypes.STRING(64), allowNull: false, field: 'technique_id' },
      minutes: { type: DataTypes.INTEGER, allowNull: false },
      cultivationGain: { type: DataTypes.DECIMAL(65, 0), allowNull: false, field: 'cultivation_gain' },
      contextData: { type: DataTypes.TEXT, allowNull: false, field: 'context_data' },
    }, { sequelize, tableName: 'cultivation_records', underscored: true, updatedAt: false })
  }
}

import { DataTypes, Model, type Sequelize } from 'sequelize'

export type RetreatStatus = 'ACTIVE' | 'COMPLETED'

export class RetreatInstance extends Model {
  declare id: string
  declare characterId: string
  declare techniqueId: string
  declare status: RetreatStatus
  declare startedAt: Date
  declare stoppedAt: Date | null
  declare settledCultivation: string

  static initialize(sequelize: Sequelize): void {
    RetreatInstance.init({
      id: { type: DataTypes.STRING(36), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
      characterId: { type: DataTypes.STRING(36), allowNull: false, field: 'character_id' },
      techniqueId: { type: DataTypes.STRING(64), allowNull: false, field: 'technique_id' },
      status: { type: DataTypes.STRING(16), allowNull: false },
      startedAt: { type: DataTypes.DATE, allowNull: false, field: 'started_at' },
      stoppedAt: { type: DataTypes.DATE, allowNull: true, field: 'stopped_at' },
      settledCultivation: { type: DataTypes.DECIMAL(65, 0), allowNull: false, defaultValue: '0', field: 'settled_cultivation' },
    }, { sequelize, tableName: 'retreat_instances', underscored: true, updatedAt: false })
  }
}

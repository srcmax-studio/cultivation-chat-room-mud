import { DataTypes, Model, type Sequelize } from 'sequelize'

export type BreakthroughStatus = 'PREPARED' | 'SUCCEEDED' | 'FAILED'

export class BreakthroughInstance extends Model {
  declare id: string
  declare characterId: string
  declare fromRealmId: string
  declare toRealmId: string
  declare seed: string
  declare status: BreakthroughStatus
  declare snapshotData: string
  declare outcomeData: string | null
  declare resolvedAt: Date | null
  declare createdAt: Date

  static initialize(sequelize: Sequelize): void {
    BreakthroughInstance.init({
      id: { type: DataTypes.STRING(36), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
      characterId: { type: DataTypes.STRING(36), allowNull: false, field: 'character_id' },
      fromRealmId: { type: DataTypes.STRING(64), allowNull: false, field: 'from_realm_id' },
      toRealmId: { type: DataTypes.STRING(64), allowNull: false, field: 'to_realm_id' },
      seed: { type: DataTypes.STRING(64), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      snapshotData: { type: DataTypes.TEXT, allowNull: false, field: 'snapshot_data' },
      outcomeData: { type: DataTypes.TEXT, allowNull: true, field: 'outcome_data' },
      resolvedAt: { type: DataTypes.DATE, allowNull: true, field: 'resolved_at' },
    }, { sequelize, tableName: 'breakthrough_instances', underscored: true, updatedAt: false })
  }
}

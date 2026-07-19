import { DataTypes, Model, type Sequelize } from 'sequelize'

export type QuestStatus = 'ACTIVE' | 'READY' | 'COMPLETED' | 'ABANDONED' | 'EXPIRED'

export class QuestInstance extends Model {
  declare id: string
  declare characterId: string
  declare questId: string
  declare periodId: string | null
  declare periodKey: string
  declare seed: string | null
  declare status: QuestStatus
  declare progressData: string
  declare definitionData: string | null
  declare resultData: string | null
  declare submitRequestId: string | null
  declare submitAttempts: number
  declare acceptedAt: Date
  declare completedAt: Date | null
  declare expiredAt: Date | null
  declare expiredByOperationId: string | null
  declare statusBeforeExpiry: 'ACTIVE' | 'READY' | null
  declare restoredAt: Date | null

  static initialize(sequelize: Sequelize): void {
    QuestInstance.init({
      id: { type: DataTypes.STRING(36), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
      characterId: { type: DataTypes.STRING(36), allowNull: false, field: 'character_id' },
      questId: { type: DataTypes.STRING(64), allowNull: false, field: 'quest_id' },
      periodId: { type: DataTypes.STRING(36), allowNull: true, field: 'period_id' },
      periodKey: { type: DataTypes.STRING(128), allowNull: false, field: 'period_key' },
      seed: { type: DataTypes.STRING(64), allowNull: true },
      status: { type: DataTypes.STRING(16), allowNull: false },
      progressData: { type: DataTypes.TEXT, allowNull: false, field: 'progress_data' },
      definitionData: { type: DataTypes.TEXT('long'), allowNull: true, field: 'definition_data' },
      resultData: { type: DataTypes.TEXT('long'), allowNull: true, field: 'result_data' },
      submitRequestId: { type: DataTypes.STRING(64), allowNull: true, field: 'submit_request_id' },
      submitAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'submit_attempts' },
      acceptedAt: { type: DataTypes.DATE, allowNull: false, field: 'accepted_at' },
      completedAt: { type: DataTypes.DATE, allowNull: true, field: 'completed_at' },
      expiredAt: { type: DataTypes.DATE, allowNull: true, field: 'expired_at' },
      expiredByOperationId: { type: DataTypes.STRING(36), allowNull: true, field: 'expired_by_operation_id' },
      statusBeforeExpiry: { type: DataTypes.STRING(16), allowNull: true, field: 'status_before_expiry' },
      restoredAt: { type: DataTypes.DATE, allowNull: true, field: 'restored_at' },
    }, {
      sequelize,
      tableName: 'quest_instances',
      underscored: true,
      updatedAt: false,
      indexes: [
        { name: 'uq_quest_instances_character_quest_period', unique: true, fields: ['character_id', 'quest_id', 'period_key'] },
        { name: 'uq_quest_instances_submit_request', unique: true, fields: ['submit_request_id'] },
        { name: 'idx_quest_instances_character_status', fields: ['character_id', 'status'] },
        { name: 'idx_quest_instances_period_status', fields: ['period_id', 'status'] },
        { name: 'idx_quest_instances_status_character_quest', fields: ['status', 'character_id', 'quest_id'] },
      ],
    })
  }
}

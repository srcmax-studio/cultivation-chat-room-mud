import { DataTypes, Model, type Sequelize } from 'sequelize'

export type QuestStatus = 'ACTIVE' | 'READY' | 'COMPLETED' | 'ABANDONED'

export class QuestInstance extends Model {
  declare id: string
  declare characterId: string
  declare questId: string
  declare status: QuestStatus
  declare progressData: string
  declare acceptedAt: Date
  declare completedAt: Date | null

  static initialize(sequelize: Sequelize): void {
    QuestInstance.init({
      id: { type: DataTypes.STRING(36), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
      characterId: { type: DataTypes.STRING(36), allowNull: false, field: 'character_id' },
      questId: { type: DataTypes.STRING(64), allowNull: false, field: 'quest_id' },
      status: { type: DataTypes.STRING(16), allowNull: false },
      progressData: { type: DataTypes.TEXT, allowNull: false, field: 'progress_data' },
      acceptedAt: { type: DataTypes.DATE, allowNull: false, field: 'accepted_at' },
      completedAt: { type: DataTypes.DATE, allowNull: true, field: 'completed_at' },
    }, {
      sequelize,
      tableName: 'quest_instances',
      underscored: true,
      updatedAt: false,
      indexes: [{ unique: true, fields: ['character_id', 'quest_id'] }],
    })
  }
}

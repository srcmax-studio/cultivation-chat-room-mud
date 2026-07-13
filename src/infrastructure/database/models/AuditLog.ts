import { DataTypes, Model, type Sequelize } from 'sequelize'

export class AuditLog extends Model {
  declare id: string
  declare requestId: string
  declare accountId: string | null
  declare characterId: string | null
  declare commandName: string
  declare status: string
  declare durationMs: number
  declare errorCode: string | null
  declare createdAt: Date

  static initialize(sequelize: Sequelize): void {
    AuditLog.init({
      id: {
        type: DataTypes.STRING(36),
        primaryKey: true,
        defaultValue: DataTypes.UUIDV4,
      },
      requestId: {
        type: DataTypes.STRING(64),
        allowNull: false,
        field: 'request_id',
      },
      accountId: {
        type: DataTypes.STRING(36),
        allowNull: true,
        field: 'account_id',
      },
      characterId: {
        type: DataTypes.STRING(36),
        allowNull: true,
        field: 'character_id',
      },
      commandName: {
        type: DataTypes.STRING(64),
        allowNull: false,
        field: 'command_name',
      },
      status: {
        type: DataTypes.STRING(16),
        allowNull: false,
      },
      durationMs: {
        type: DataTypes.INTEGER,
        allowNull: false,
        field: 'duration_ms',
      },
      errorCode: {
        type: DataTypes.STRING(64),
        allowNull: true,
        field: 'error_code',
      },
    }, {
      sequelize,
      tableName: 'audit_logs',
      underscored: true,
      updatedAt: false,
      indexes: [
        { fields: ['request_id'] },
        { fields: ['character_id', 'created_at'] },
      ],
    })
  }
}

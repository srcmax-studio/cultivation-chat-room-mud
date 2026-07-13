import { DataTypes, Model, type Sequelize } from 'sequelize'

export class SessionRecord extends Model {
  declare id: string
  declare accountId: string
  declare characterId: string
  declare connectionId: string
  declare remoteAddress: string
  declare disconnectedAt: Date | null
  declare createdAt: Date

  static initialize(sequelize: Sequelize): void {
    SessionRecord.init({
      id: {
        type: DataTypes.STRING(36),
        primaryKey: true,
        defaultValue: DataTypes.UUIDV4,
      },
      accountId: {
        type: DataTypes.STRING(36),
        allowNull: false,
        field: 'account_id',
      },
      characterId: {
        type: DataTypes.STRING(36),
        allowNull: false,
        field: 'character_id',
      },
      connectionId: {
        type: DataTypes.STRING(64),
        allowNull: false,
        field: 'connection_id',
      },
      remoteAddress: {
        type: DataTypes.STRING(128),
        allowNull: false,
        field: 'remote_address',
      },
      disconnectedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'disconnected_at',
      },
    }, {
      sequelize,
      tableName: 'sessions',
      underscored: true,
      updatedAt: false,
      indexes: [
        { fields: ['account_id', 'created_at'] },
        { fields: ['connection_id'] },
      ],
    })
  }
}

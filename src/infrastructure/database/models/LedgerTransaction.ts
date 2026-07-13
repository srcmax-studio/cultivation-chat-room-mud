import { DataTypes, Model, type Sequelize } from 'sequelize'

export class LedgerTransaction extends Model {
  declare id: string
  declare requestId: string
  declare reason: string
  declare metadata: string | null
  declare createdAt: Date

  static initialize(sequelize: Sequelize): void {
    LedgerTransaction.init({
      id: {
        type: DataTypes.STRING(36),
        primaryKey: true,
        defaultValue: DataTypes.UUIDV4,
      },
      requestId: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: true,
        field: 'request_id',
      },
      reason: {
        type: DataTypes.STRING(64),
        allowNull: false,
      },
      metadata: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
    }, {
      sequelize,
      tableName: 'ledger_transactions',
      underscored: true,
      updatedAt: false,
    })
  }
}

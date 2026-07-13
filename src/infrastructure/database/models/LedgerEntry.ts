import { DataTypes, Model, type Sequelize } from 'sequelize'

export class LedgerEntry extends Model {
  declare id: string
  declare transactionId: string
  declare accountId: string
  declare amount: string
  declare createdAt: Date

  static initialize(sequelize: Sequelize): void {
    LedgerEntry.init({
      id: {
        type: DataTypes.STRING(36),
        primaryKey: true,
        defaultValue: DataTypes.UUIDV4,
      },
      transactionId: {
        type: DataTypes.STRING(36),
        allowNull: false,
        field: 'transaction_id',
      },
      accountId: {
        type: DataTypes.STRING(36),
        allowNull: false,
        field: 'account_id',
      },
      amount: {
        type: DataTypes.DECIMAL(65, 0),
        allowNull: false,
      },
    }, {
      sequelize,
      tableName: 'ledger_entries',
      underscored: true,
      updatedAt: false,
      indexes: [
        { fields: ['transaction_id'] },
        { fields: ['account_id'] },
      ],
    })
  }
}

import { DataTypes, Model, type Sequelize } from "sequelize";
export class CompanyInvestment extends Model {
  declare id: string;
  declare companyId: string;
  declare characterId: string;
  declare amount: string;
  declare ledgerTransactionId: string;
  declare createdAt: Date;
  static initialize(sequelize: Sequelize): void {
    CompanyInvestment.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        companyId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "company_id",
        },
        characterId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "character_id",
        },
        amount: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
        ledgerTransactionId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          unique: true,
          field: "ledger_transaction_id",
        },
      },
      {
        sequelize,
        tableName: "company_investments",
        underscored: true,
        updatedAt: false,
      },
    );
  }
}

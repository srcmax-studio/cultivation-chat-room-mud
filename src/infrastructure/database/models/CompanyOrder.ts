import { DataTypes, Model, type Sequelize } from "sequelize";
export class CompanyOrder extends Model {
  declare id: string;
  declare companyId: string;
  declare characterId: string;
  declare amount: string;
  declare requestId: string;
  declare seed: string;
  declare status: "ACTIVE" | "SETTLED";
  declare completesAt: Date;
  declare resultAmount: string | null;
  declare settledAt: Date | null;
  static initialize(sequelize: Sequelize): void {
    CompanyOrder.init(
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
        requestId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          unique: true,
          field: "request_id",
        },
        seed: { type: DataTypes.STRING(64), allowNull: false },
        status: { type: DataTypes.STRING(16), allowNull: false },
        completesAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: "completes_at",
        },
        resultAmount: {
          type: DataTypes.DECIMAL(65, 0),
          allowNull: true,
          field: "result_amount",
        },
        settledAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "settled_at",
        },
      },
      { sequelize, tableName: "company_orders", underscored: true },
    );
  }
}

import { DataTypes, Model, type Sequelize } from "sequelize";
export class CompanyRecord extends Model {
  declare id: string;
  declare name: string;
  declare founderId: string;
  declare industryId: string;
  declare status: string;
  static initialize(sequelize: Sequelize): void {
    CompanyRecord.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        name: { type: DataTypes.STRING(64), allowNull: false, unique: true },
        founderId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "founder_id",
        },
        industryId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          field: "industry_id",
        },
        status: { type: DataTypes.STRING(16), allowNull: false },
      },
      { sequelize, tableName: "companies", underscored: true },
    );
  }
}

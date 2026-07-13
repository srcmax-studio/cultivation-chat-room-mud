import { DataTypes, Model, type Sequelize } from "sequelize";
export type CompanyRole = "OWNER" | "MANAGER" | "MEMBER";
export class CompanyMember extends Model {
  declare id: string;
  declare companyId: string;
  declare characterId: string;
  declare role: CompanyRole;
  static initialize(sequelize: Sequelize): void {
    CompanyMember.init(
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
        role: { type: DataTypes.STRING(16), allowNull: false },
      },
      {
        sequelize,
        tableName: "company_members",
        underscored: true,
        indexes: [{ unique: true, fields: ["character_id"] }],
      },
    );
  }
}

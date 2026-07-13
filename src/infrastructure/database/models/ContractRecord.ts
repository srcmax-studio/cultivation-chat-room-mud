import { DataTypes, Model, type Sequelize } from "sequelize";
export type ContractStatus = "PENDING" | "ACTIVE" | "REJECTED" | "CANCELLED";
export class ContractRecord extends Model {
  declare id: string;
  declare initiatorId: string;
  declare recipientId: string;
  declare status: ContractStatus;
  declare termsData: string;
  declare respondedAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;
  static initialize(sequelize: Sequelize): void {
    ContractRecord.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        initiatorId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "initiator_id",
        },
        recipientId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "recipient_id",
        },
        status: { type: DataTypes.STRING(16), allowNull: false },
        termsData: {
          type: DataTypes.TEXT,
          allowNull: false,
          field: "terms_data",
        },
        respondedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: "responded_at",
        },
      },
      { sequelize, tableName: "contracts", underscored: true },
    );
  }
}

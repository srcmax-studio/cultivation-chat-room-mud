import { DataTypes, Model, type Sequelize } from "sequelize";

export type WalletOwnerType =
  | "CHARACTER"
  | "SYSTEM"
  | "COMPANY"
  | "SECT"
  | "MARKET"
  | "ESCROW";
export const CURRENCIES = [
  "MUNDANE",
  "SPIRIT_STONE",
  "NETWORK_CREDIT",
  "SECT_CONTRIBUTION",
  "MERIT",
  "INSPIRATION",
] as const;
export type Currency = (typeof CURRENCIES)[number];

export class WalletAccount extends Model {
  declare id: string;
  declare ownerType: WalletOwnerType;
  declare ownerId: string;
  declare currency: Currency;
  declare balance: string;
  declare allowNegative: boolean;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    WalletAccount.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        ownerType: {
          type: DataTypes.STRING(16),
          allowNull: false,
          field: "owner_type",
        },
        ownerId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          field: "owner_id",
        },
        currency: {
          type: DataTypes.STRING(32),
          allowNull: false,
        },
        balance: {
          type: DataTypes.DECIMAL(65, 0),
          allowNull: false,
          defaultValue: "0",
        },
        allowNegative: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
          field: "allow_negative",
        },
      },
      {
        sequelize,
        tableName: "wallet_accounts",
        underscored: true,
        indexes: [
          { unique: true, fields: ["owner_type", "owner_id", "currency"] },
        ],
      },
    );
  }
}

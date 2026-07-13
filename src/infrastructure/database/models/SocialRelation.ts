import { DataTypes, Model, type Sequelize } from "sequelize";
export type RelationType = "FRIEND" | "BLOCK";
export type RelationStatus = "PENDING" | "ACCEPTED";
export class SocialRelation extends Model {
  declare id: string;
  declare requesterId: string;
  declare addresseeId: string;
  declare type: RelationType;
  declare status: RelationStatus;
  declare createdAt: Date;
  declare updatedAt: Date;
  static initialize(sequelize: Sequelize): void {
    SocialRelation.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        requesterId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "requester_id",
        },
        addresseeId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "addressee_id",
        },
        type: { type: DataTypes.STRING(16), allowNull: false },
        status: { type: DataTypes.STRING(16), allowNull: false },
      },
      {
        sequelize,
        tableName: "social_relations",
        underscored: true,
        indexes: [
          { unique: true, fields: ["requester_id", "addressee_id", "type"] },
        ],
      },
    );
  }
}

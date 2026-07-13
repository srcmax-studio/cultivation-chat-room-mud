import { DataTypes, Model, type Sequelize } from "sequelize";
export type GroupRole = "OWNER" | "OFFICER" | "MEMBER";
export type GroupMemberStatus = "INVITED" | "ACTIVE";
export class GroupMember extends Model {
  declare id: string;
  declare groupId: string;
  declare characterId: string;
  declare role: GroupRole;
  declare status: GroupMemberStatus;
  static initialize(sequelize: Sequelize): void {
    GroupMember.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        groupId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "group_id",
        },
        characterId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "character_id",
        },
        role: { type: DataTypes.STRING(16), allowNull: false },
        status: { type: DataTypes.STRING(16), allowNull: false },
      },
      {
        sequelize,
        tableName: "group_members",
        underscored: true,
        indexes: [{ unique: true, fields: ["character_id"] }],
      },
    );
  }
}

import { DataTypes, Model, type Sequelize } from "sequelize";
export type ChatChannelType =
  | "WORLD"
  | "CITY"
  | "NEARBY"
  | "GROUP"
  | "PRIVATE"
  | "SYSTEM";
export class ChatMessage extends Model {
  declare id: string;
  declare channelType: ChatChannelType;
  declare channelId: string;
  declare senderCharacterId: string | null;
  declare recipientCharacterId: string | null;
  declare body: string;
  declare metadata: string | null;
  declare createdAt: Date;
  static initialize(sequelize: Sequelize): void {
    ChatMessage.init(
      {
        id: {
          type: DataTypes.STRING(36),
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
        },
        channelType: {
          type: DataTypes.STRING(16),
          allowNull: false,
          field: "channel_type",
        },
        channelId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          field: "channel_id",
        },
        senderCharacterId: {
          type: DataTypes.STRING(36),
          allowNull: true,
          field: "sender_character_id",
        },
        recipientCharacterId: {
          type: DataTypes.STRING(36),
          allowNull: true,
          field: "recipient_character_id",
        },
        body: { type: DataTypes.TEXT, allowNull: false },
        metadata: { type: DataTypes.TEXT, allowNull: true },
      },
      {
        sequelize,
        tableName: "chat_messages",
        underscored: true,
        updatedAt: false,
      },
    );
  }
}

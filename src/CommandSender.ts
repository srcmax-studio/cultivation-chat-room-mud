import { User } from "./models/User.js";
import { Service } from './Service.js'
import type { MessageToCreate } from 'qq-guild-bot'
import { MessageBuilder } from './util/message/MessageBuilder.js'

export class CommandSender {
  data: any;
  user: User;
  author: any;
  channel_id: string;
  mentions: any[] = [];

  constructor(data: any, user: User) {
    this.data = data;
    this.user = user;

    this.author = this.data.msg.author;
    this.channel_id = this.data.msg.channel_id;
    for (const user of this.data.msg.mentions) {
      if (user !== undefined && user.id !== process.env.BOT_USER_ID) {
        this.mentions.push(user);
      }
    }
  }

  static async fromData(data: any) {
    return this.fromId(data, data.msg.author.id);
  }

  static async fromId(data: any, userId: string): Promise<CommandSender> {
    const [user] = await User.findOrCreate({ where: { id: userId } });
    return new CommandSender(data, user);
  }

  sendMessage(message: MessageToCreate) {
    Service.getInstance().getClient().messageApi.postMessage(this.channel_id, message);
  }

  messageBuilder(): MessageBuilder {
    return MessageBuilder.fromSender(this);
  }

  reply(text: string) {
    this.sendMessage(
      this.messageBuilder()
        .mention(this.author.id)
        .break()
        .text(text)
        .build()
    );
  }

  sendToChannel(message: MessageToCreate) {
    this.sendMessage(message);
  }
}

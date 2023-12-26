import { User } from "./models/User.js";
import { Service } from './Service.js'
import { MessageBuilder } from './util/message/MessageBuilder.js'
import { Socket } from "net";

export class CommandSender {
  data: any;
  user: User;
  author: any;
  channel_id: string;
  mentions: any[] = [];
  socket: Socket;

  constructor(data: any, user: User, socket: Socket) {
    this.data = data;
    this.user = user;
    this.socket = socket;

    this.author = this.data.msg.author;
    this.channel_id = this.data.msg.channel_id;
    for (const user of this.data.msg.mentions) {
      if (user !== undefined && user.id !== process.env.BOT_USER_ID) {
        this.mentions.push(user);
      }
    }
  }

  static async fromId(data: any, userId: string, socket: Socket): Promise<CommandSender> {
    const [user] = await User.findOrCreate({ where: { id: userId } });
    return new CommandSender(data, user, socket);
  }

  sendMessage(message: string) {
    this.socket.write(message + "\n");
  }

  messageBuilder(): MessageBuilder {
    return MessageBuilder.fromSender(this);
  }

  reply(text: string) {
    this.sendMessage(text);
  }

  sendToChannel(message: string) {
    this.sendMessage(message);
  }
}

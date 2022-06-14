import { User } from "./models/User.js";
import Util from './util/Util.js'
import { Service } from './Service.js'
import { Logger } from './util/Logger.js'

export class CommandSender {
  data: any;
  user: User;
  author: any;
  mentions: any[] = [];

  constructor(data: any, user: User) {
    this.data = data;
    this.user = user;

    this.author = this.data.msg.author;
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

  reply(text: string) {
    text = Util.removeIndentation(text);
    Service.getInstance().getClient().messageApi.postMessage(this.data.msg.channel_id, { content: text });
    for (const line of text.split("\n")) {
      if (line) {
        Logger.info('<< BOT ' + line);
      }
    }
  }

  // notify(text: string, recipient: ContactInterface) {
  //   this.message.room()?.say("\n" + Util.removeIndentation(text), recipient);
  // }
  //
  // talker(): ContactInterface {
  //   return this.message.talker();
  // }
}

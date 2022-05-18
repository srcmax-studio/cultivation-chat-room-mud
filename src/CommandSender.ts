import { User } from "./models/User.js";
import type { Message } from "wechaty";
import Util from './util/Util.js'
import { log } from 'wechaty'
import type { ContactInterface } from 'wechaty/dist/esm/src/user-modules/contact.js'

export class CommandSender {
  message: Message;
  user: User;

  constructor(message: Message, user: User) {
    this.message = message;
    this.user = user;
  }

  static async fromId(message: Message, userId: string): Promise<CommandSender> {
    const [user] = await User.findOrCreate({ where: { id: userId } });
    return new CommandSender(message, user);
  }

  reply(text: string) {
    text = Util.removeIndentation(text);
    const room = this.message.room();
    if (room) {
      room.say("\n" + text, this.message.talker());
    } else {
      this.message.say(text);
    }
    for (const line of text.split("\n")) {
      if (line) {
        log.info('<< BOT', line);
      }
    }
  }

  notify(text: string, recipient: ContactInterface) {
    this.message.room()?.say("\n" + Util.removeIndentation(text), recipient);
  }

  talker(): ContactInterface {
    return this.message.talker();
  }
}

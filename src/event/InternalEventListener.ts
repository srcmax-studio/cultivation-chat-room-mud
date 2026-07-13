import { Service } from '../Service.js'
import { CommandSender } from '../CommandSender.js'
import { AdminCommand } from '../commands/admin/AdminCommand.js'
import { User } from '../models/User.js'
import { Logger } from '../util/Logger.js'

export class InternalEventListener {
  static async onMessage(data: any) {
    if (! data.msg.content) {
      return;
    }
    const args = data.msg.content.trim().split(/\u2005| /u);

    for (let i = args.length - 1; i >= 0; i --) {
      // @ts-ignore
      if (args[i].includes('<@!')) {
        args.splice(i, 1);
      }
    }

    if (args[0].charAt(0) === '/') {
      args[0] = args[0].substring(1);
    }

    Logger.info(data.msg.author.username + ' >> ' + args.join(' '));

    const commandName = args.shift();
    if (commandName === undefined) {
      return;
    }

    const command = Service.getInstance().getCommand(commandName.trim());
    if (command) {
      const [user] = await User.findOrCreate({ where: { id: data.msg.author.id } });
      if (! (command instanceof AdminCommand) && new Date(user.bannedUntil ?? 0) > new Date()) {
        return;
      }
      await command.execute(await CommandSender.fromId(data, data.msg.author.id, data.socket), args);
    } else {
      data.socket.write("未知指令：" + commandName + "\n")
    }
  }
}

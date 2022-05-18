import type { CommandSender } from "../../CommandSender.js";
import { ORMService } from "../../ORMService.js";
import { AdminCommand } from './AdminCommand.js'

export class SyncModelCommand extends AdminCommand {
  constructor() {
    super('同步模型');
  }

  override onExecute(sender: CommandSender): boolean {
    if (! this.checkPerm(sender)) {
      return true;
    }
    sender.message.say(sender.message.talker().tags() + ' 正在同步模型...');
    ORMService.syncModels(true).then(() => {
      sender.message.say(sender.message.talker().tags() + ' 完成对数据库同步模型。');
    });
    return true;
  }
}


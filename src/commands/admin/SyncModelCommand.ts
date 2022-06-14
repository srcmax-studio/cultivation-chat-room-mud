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
    sender.reply('正在同步模型...');
    ORMService.syncModels(true).then(() => {
      sender.reply('完成对数据库同步模型。');
    });
    return true;
  }
}


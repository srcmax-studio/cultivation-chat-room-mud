import { CompanyCommand } from './CompanyCommand.js'
import type { CommandSender } from '../../../CommandSender.js'
import type { Company } from '../../../models/Company.js'
import { LargeCalc } from '../../../util/LargeCalc.js'

export class UpgradeClaimCapacityCommand extends CompanyCommand {
  constructor() {
    super('容量升级', ['升级容量']);
  }

  override async onExecute(sender: CommandSender, company: Company, args: string[]): Promise<boolean> {
    const confirmed = args.pop() === '确认';

    if (company.claimCap >= 600) {
      sender.reply(`您公司的收入结算容量已升级至最高。`);
      return true;
    }

    let costString =  '100';
    for (let i = 0; i < company.claimCap / 10; i ++) {
      costString += '0';
    }

    const cost = BigInt(costString);

    if (confirmed) {
      if (company.balance < cost) {
        sender.reply(`您的公司钻石账户余额不足 ${LargeCalc.toLocalized(cost)}。`);
        return true;
      }
      company.balance -= cost;
      company.claimCap += 10;
      await company.save();
      sender.reply(`已从公司账户扣除 ${LargeCalc.toLocalized(cost)}枚钻石。
      您公司的收入结算容量增加了 10 分钟。`);
    } else {
      sender.reply(`您公司的收入结算容量为 ${company.claimCap} 分钟。:
      当前增加 10 分钟需要 ${LargeCalc.toLocalized(cost)}枚钻石。

      要确认升级，发送 容量升级 确认`);
    }
    return true;
  }
}

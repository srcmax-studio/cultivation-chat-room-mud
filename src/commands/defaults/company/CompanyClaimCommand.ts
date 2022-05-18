import { CompanyCommand } from './CompanyCommand.js'
import type { Company } from '../../../models/Company.js'
import type { CommandSender } from '../../../CommandSender.js'
import { LargeCalc } from '../../../util/LargeCalc.js'

export class CompanyClaimCommand extends CompanyCommand {
  constructor() {
    super('公司结算', ['结算']);
  }

  override async onExecute(sender: CommandSender, company: Company): Promise<boolean> {
    const minutes = company.minutesSinceLastClaimed();
    if (! minutes || ! company.ipm) {
      sender.reply(`您的公司尚无可结算收入。`);
      return true;
    }

    const amount = LargeCalc.multiply(minutes, company.ipm);
    const departmentMultiplier = 1 + (company.research + company.marketing + company.administration) * 0.03;
    let listedMultiplier = 1;
    switch (company.listed) {
      case 1:
        listedMultiplier += 2;
        break;
      case 2:
        listedMultiplier += 1.25;
        break;
      case 3:
        listedMultiplier += 1;
        break;
    }

    const multipliedAmount = LargeCalc.multiply(amount, departmentMultiplier * listedMultiplier);
    company.balance += multipliedAmount;
    company.lastClaimedAt = new Date();
    await company.save();

    sender.reply(`成功结算公司收入。
    结算时长: ${minutes} 分钟
    基础收入: ${LargeCalc.toLocalized(amount)}枚
    部门倍率: ${departmentMultiplier} 倍
    上市倍率: ${listedMultiplier} 倍
    入账钻石: ${LargeCalc.toLocalized(multipliedAmount)}枚`);
    return true;
  }
}

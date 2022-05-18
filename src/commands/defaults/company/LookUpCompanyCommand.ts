import type { CommandSender } from '../../../CommandSender.js'
import { LargeCalc } from '../../../util/LargeCalc.js'
import type { Company } from '../../../models/Company.js'
import { CompanyCommand } from './CompanyCommand.js'

export class LookUpCompanyCommand extends CompanyCommand {
  constructor() {
    super('查询公司', ['公司查询']);
  }

  override async onExecute(sender: CommandSender, company: Company): Promise<boolean> {
    sender.reply(`您的公司「${company.name}」信息如下：
    上市：${company.listed ? company.listedOn() : '否'}
    钻石账户: ${LargeCalc.toLocalized(company.balance)}
    基础收入: ${LargeCalc.toLocalized(company.ipm)}枚钻石/分钟
    待结算收入: ${company.minutesSinceLastClaimed()}/${company.claimCap}分钟

    研发部门 Lv.${company.research} (+${company.research * 3}%)
    市场部门 Lv.${company.marketing} (+${company.marketing * 3}%)
    行政部门 Lv.${company.administration} (+${company.administration * 3}%)

    您的个人收入: ${LargeCalc.toLocalized(company.ceoIncome)}`);
    return true;
  }
}

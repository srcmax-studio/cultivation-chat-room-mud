import { CompanyCommand } from './CompanyCommand.js'
import type { CommandSender } from '../../../CommandSender.js'
import type { Company } from '../../../models/Company.js'
import { LargeCalc } from '../../../util/LargeCalc.js'

export class UpgradeDepartmentCommand extends CompanyCommand {
  constructor() {
    super('部门升级', ['升级部门'], "用法: 部门升级 <部门名称>\n" +
      '可用部门: 研发部分、市场部门和行政部门')
  }

  override async onExecute(sender: CommandSender, company: Company, args: string[]): Promise<boolean> {
    const department = args.shift();
    if (! department) {
      return false;
    }

    let level, column;
    switch (department) {
      case '研发':
      case '研发部门':
        column = 'research';
        level = company.research;
        break;
      case '市场':
      case '市场部门':
        column = 'marketing';
        level = company.marketing;
        break;
      case '行政':
      case '行政部门':
        column = 'administration';
        level = company.administration;
        break;
      default:
        return false;
    }

    if (level > 60) {
      sender.reply(`您公司的部门 ${department} 已升至最高等级。`);
      return true;
    }

    let costString =  '1000';
    for (let i = 0; i < level; i ++) {
      costString += '0';
    }
    const cost = BigInt(costString);

    const confirmed = args.shift() === '确认';
    if (confirmed) {
      if (company.balance < cost) {
        sender.reply(`您的公司钻石账户余额不足 ${LargeCalc.toLocalized(cost)}。`);
        return true;
      }
      company.balance -= cost;
      company.setDataValue(column, level + 1);
      await company.save();
      sender.reply(`已从公司账户扣除 ${LargeCalc.toLocalized(cost)}枚钻石。
      您公司的部门 ${department} 成功升级至 Lv. ${level + 1}。`);
    } else {
      sender.reply(`您公司的部门 ${department}:
      当前等级: Lv. ${level}
      升级花费 ${LargeCalc.toLocalized(cost)}枚钻石
      公司钻石收益增加 3%

      要确认升级，发送 部门升级 ${department} 确认`);
    }

    return true;
  }
}

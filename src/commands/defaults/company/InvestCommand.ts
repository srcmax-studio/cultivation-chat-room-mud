import { CompanyCommand } from './CompanyCommand.js'
import type { Company } from '../../../models/Company.js'
import type { CommandSender } from '../../../CommandSender.js'
import { LargeCalc } from '../../../util/LargeCalc.js'
import { Calculation } from '../../../util/Calculation.js'

export class InvestCommand extends CompanyCommand {
  constructor() {
    super('投资', ['公司投资'], '用法: 投资 <投资金额>')
  }

  override async onExecute(sender: CommandSender, company: Company, args: string[]): Promise<boolean> {
    const amountString = args.pop();
    if (! amountString) {
      return false;
    }

    let amount = LargeCalc.fromString(amountString);
    if (amount === -1n) {
      if (! Calculation.isNumeric(amountString)) {
        sender.reply("数值不合法。");
        return true;
      }

      amount = BigInt(amountString);
    }

    if (amount > LargeCalc.fromString('1不可思议') || amount < 100) {
      sender.reply(`投资钻石数量需要在 100 及 1 不可思议之间。`);
      return true;
    }

    if (company.balance < amount) {
      sender.reply(`您的公司钻石账户余额不足 ${LargeCalc.toLocalized(amount)}。`);
      return true;
    }

    company.balance -= amount;
    // TODO: 此算法可能待改进
    let increment = LargeCalc.multiply(amount,
      0.01 * (Calculation.getRandomNumber(100, 115) / 100) * (1 / (company.totalInvestment.toString().length - 2) ));
    if (increment < 1n) {
      increment = 1n;
    }
    company.ipm += increment;
    company.totalInvestment += amount;
    await company.save();

    sender.reply(`公司成功投资了 ${LargeCalc.toLocalized(amount)}枚钻石。
    公司每分钟钻石基础收入增长了 ${LargeCalc.toLocalized(increment)}枚。`);

    return true;
  }
}

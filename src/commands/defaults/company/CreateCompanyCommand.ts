import { Command } from '../../Command.js'
import type { CommandSender } from '../../../CommandSender.js'
import Configurations from '../../../../resources/Configurations.js'
import { LargeCalc } from '../../../util/LargeCalc.js'
import { Company } from '../../../models/Company.js'

export class CreateCompanyCommand extends Command {
  constructor() {
    super('开公司', ['建公司'], '用法: 开公司 <公司名称>')
  }

  override async onExecute(sender: CommandSender, args: string[]): Promise<boolean> {
    const name = args.pop();
    if (! name) {
      return false;
    }

    const user = sender.user;
    const userCompany = await user.getCompany();
    if (userCompany) {
      sender.reply(`您已经开过公司: ${userCompany.name}。`)
      return true;
    }

    if (user.gold < Configurations.COMPANY_CREATION_GOLD_COST) {
      sender.reply(`您没有开公司所需花费的 ${LargeCalc.toLocalized(Configurations.COMPANY_CREATION_GOLD_COST)}枚金币。`);
      return true;
    }
    if (user.diamond < Configurations.COMPANY_CREATION_DIAMOND_COST) {
      sender.reply(`您没有开公司所需注入的 ${Configurations.COMPANY_CREATION_DIAMOND_COST} 颗钻石启动资金。`);
      return true;
    }

    const company = await Company.findOne({ where: { name: name } });
    if (company) {
      sender.reply(`名称为 ${company.name} 的公司已存在。`)
      return true;
    }

    user.gold -= Configurations.COMPANY_CREATION_GOLD_COST;
    user.diamond -= Configurations.COMPANY_CREATION_DIAMOND_COST;
    await user.save();

    await Company.build({
      ownerId: user.id,
      name: name
    }).save();

    sender.reply(`恭喜，新晋首席执行官！
    您已支付 ${LargeCalc.toLocalized(Configurations.COMPANY_CREATION_GOLD_COST)}枚金币用于公司注册流程。
    现在，您的公司「${name}」已成功注册。
    我们已将您的 ${Configurations.COMPANY_CREATION_DIAMOND_COST} 枚钻石存入公司账户，用于公司运营，请合理利用。有效的投资能为公司带来稳定的收益。
    发送「查询公司」指令来随时查看您的公司信息。发送「投资」指令使用钻石进行投资。`)

    return true;
  }
}

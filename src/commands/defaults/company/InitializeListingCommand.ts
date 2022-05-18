import { CompanyCommand } from './CompanyCommand.js'
import type { CommandSender } from '../../../CommandSender.js'
import type { Company } from '../../../models/Company.js'
import Configurations from '../../../../resources/Configurations.js'
import { LargeCalc } from '../../../util/LargeCalc.js'

export class InitializeListingCommand extends CompanyCommand {
  constructor() {
    super('公司上市', ['上市'], `请指定挂牌上市的市场:
    NASDAQ: 美国纳斯达克交易所
    成本: ${LargeCalc.toLocalized(Configurations.COMPANY_LIST_COST_NASDAQ)}
    基础收入 + 200%
    暂停交易条件: 无

    STAR: 上海证券交易所科创板
    成本: ${LargeCalc.toLocalized(Configurations.COMPANY_LIST_COST_STAR)}
    基础收入 + 125%
    暂停交易条件: 市值波动 20%

    SSE: 上海证券交易所
    成本: ${LargeCalc.toLocalized(Configurations.COMPANY_LIST_COST_SSE)}
    基础收入 + 100%
    暂停交易条件: 市值波动 10%

    发送 公司上市 <市场名称> 完成上市。
    一经上市，暂不支持退市及多次上市。请谨慎选择。`);
  }

  override async onExecute(sender: CommandSender, company: Company, args: string[]): Promise<boolean> {
    if (company.listed) {
      sender.reply(`您的公司「${company.name}」已在 ${company.listedOn()} 上市。`);
      return true;
    }

    const board = args.pop();
    if (! board) {
      return false;
    }

    let boardId;
    let cost;
    switch (board.toLowerCase()) {
      case 'nasdaq':
      case '纳斯达克':
      case '美国纳斯达克':
      case '美国纳斯达克交易所':
        boardId = 1;
        cost = Configurations.COMPANY_LIST_COST_NASDAQ;
        break;
      case 'star':
      case '科创板':
      case '上海证券交易所科创板':
        boardId = 2;
        cost = Configurations.COMPANY_LIST_COST_STAR;
        break;
      case 'sse':
      case '上海证券交易所':
        boardId = 3;
        cost = Configurations.COMPANY_LIST_COST_SSE;
        break;
      default:
        return false;
    }

    if (company.balance < cost) {
      sender.reply(`您公司的钻石账户上不足 ${LargeCalc.toLocalized(cost)}。`);
      return true;
    }

    company.balance -= cost;
    company.listed = boardId;
    await company.save();

    sender.reply(`恭喜！您的公司 ${company.name} 已花费 ${LargeCalc.toLocalized(cost)} 在 ${company.listedOn()} 上市。`);
    return true;
  }
}

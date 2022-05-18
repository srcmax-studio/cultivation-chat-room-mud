import { CompanyCommand } from './CompanyCommand.js'
import type { Company } from '../../../models/Company.js'
import type { CommandSender } from '../../../CommandSender.js'

export class InvestCommand extends CompanyCommand {
  constructor() {
    super('投资', ['公司投资'], '用法: 投资 <投资金额>')
  }

  override onExecute(sender: CommandSender, company: Company, args: string[]): boolean | Promise<boolean> {
    return true;
  }
}

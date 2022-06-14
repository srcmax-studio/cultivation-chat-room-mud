import {CommandMap} from "./CommandMap.js";
import {PingCommand} from "./defaults/PingCommand.js";
import {SyncModelCommand} from "./admin/SyncModelCommand.js";
import { ClaimDailyReward } from './defaults/ClaimDailyReward.js'
import { WorkCommand } from './defaults/WorkCommand.js'
import { LookUpCommand } from './defaults/LookUpCommand.js'
import { ConsumeCommand } from './defaults/ConsumeCommand.js'
import { ShowInventoryCommand } from './defaults/ShowInventoryCommand.js'
import { MatchmakeCommand } from './defaults/MatchmakeCommand.js'
import { CanteenCommand } from './defaults/CanteenCommand.js'
import { ProposeCommand } from './defaults/marriage/ProposeCommand.js'
import { RobABankCommand } from './defaults/robABank/RobABankCommand.js'
import { RobABankTestCommand } from './admin/RobABankTestCommand.js'
import { WithdrawCommand } from './defaults/robABank/WithdrawCommand.js'
import { PardonCommand } from './admin/PardonCommand.js'
import { BanCommand } from './admin/BanCommand.js'
import { TransferCommand } from './defaults/TransferCommand.js'
import { AcceptProposalCommand } from './defaults/marriage/AcceptProposalCommand.js'
import { TurndownProposalCommand } from './defaults/marriage/TurndownProposalCommand.js'
import { CompanyHelpCommand, PayHelpCommand, UnitHelpCommand } from './defaults/HelpCommands.js'
import { CreateCompanyCommand } from './defaults/company/CreateCompanyCommand.js'
import { LookUpCompanyCommand } from './defaults/company/LookUpCompanyCommand.js'
import { InitializeListingCommand } from './defaults/company/InitializeListingCommand.js'
import { InvestCommand } from './defaults/company/InvestCommand.js'
import { UpgradeDepartmentCommand } from './defaults/company/UpgradeDepartmentCommand.js'
import { UpgradeClaimCapacityCommand } from './defaults/company/UpgradeClaimCapacityCommand.js'
import { CompanyClaimCommand } from './defaults/company/CompanyClaimCommand.js'
import { ShopListCommand } from './defaults/shop/ShopListCommand.js'
import { ShopPurchaseCommand } from './defaults/shop/ShopPurchaseCommand.js'
import { StudyCommand } from './defaults/education/StudyCommand.js'
import { TutorCommand } from './defaults/education/TutorCommand.js'
import { CheatCommand } from './admin/CheatCommand.js'

export class SimpleCommandMap extends CommandMap {
  constructor() {
    super();

    for (const command of [
      // Admin
      new CheatCommand(),

      new PingCommand(),
      new SyncModelCommand(),
      new ClaimDailyReward(),
      new WorkCommand(),
      new LookUpCommand(),
      new ConsumeCommand(),
      new ShowInventoryCommand(),
      new MatchmakeCommand(),
      new CanteenCommand(),
      new ProposeCommand(),
      new RobABankCommand(),
      new RobABankTestCommand(),
      new WithdrawCommand(),
      new PardonCommand(),
      new BanCommand(),
      new TransferCommand(),
      new AcceptProposalCommand(),
      new TurndownProposalCommand(),
      new UnitHelpCommand(),
      new CreateCompanyCommand(),
      new LookUpCompanyCommand(),
      new PayHelpCommand(),

      // Company
      new CompanyHelpCommand(),
      new InitializeListingCommand(),
      new InvestCommand(),
      new UpgradeDepartmentCommand(),
      new UpgradeClaimCapacityCommand(),
      new CompanyClaimCommand(),

      // Shop
      new ShopListCommand(),
      new ShopPurchaseCommand(),

      // Study
      new StudyCommand(),
      new TutorCommand()
    ]) {
      // @ts-ignore
      this.register(command);
    }
  }
}

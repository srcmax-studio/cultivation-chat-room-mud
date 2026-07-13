import type { Transaction } from "sequelize";
import { CommandError } from "../../command/CommandError.js";
import type { Currency } from "../../infrastructure/database/models/WalletAccount.js";
import type { LedgerService } from "../economy/LedgerService.js";
import type { TargetResolver } from "./TargetResolver.js";
export class PlayerTransferService {
  constructor(
    private readonly ledger: LedgerService,
    private readonly targets: TargetResolver,
  ) {}
  async transfer(
    characterId: string,
    targetQuery: string,
    amountText: string,
    currency: Currency,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    if (!/^\d+$/u.test(amountText) || BigInt(amountText) < 1n)
      throw new CommandError("金额必须是正整数。", "INVALID_AMOUNT");
    const target = await this.targets.resolve(targetQuery, characterId);
    const from = await this.ledger.getCharacterWallet(
      characterId,
      currency,
      transaction,
    );
    const to = await this.ledger.getCharacterWallet(
      target.id,
      currency,
      transaction,
    );
    if (!from || !to)
      throw new CommandError("玩家钱包不存在。", "WALLET_NOT_FOUND");
    const result = await this.ledger.transfer(
      {
        fromAccountId: from.id,
        toAccountId: to.id,
        currency,
        amount: BigInt(amountText),
        reason: "PLAYER_TRANSFER",
        requestId,
        metadata: { characterId, targetId: target.id },
      },
      transaction,
    );
    return `已向 ${target.name} 转账 ${amountText} ${currency === "MUNDANE" ? "世俗货币" : "灵石"}，余额 ${result.fromBalance}。`;
  }
}

import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterProgress } from "../../infrastructure/database/models/V1Models.js";
import { ProductionOrderClaim } from "../../infrastructure/database/models/V12Models.js";
import type { Currency } from "../../infrastructure/database/models/WalletAccount.js";
import type { LedgerService } from "../economy/LedgerService.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import { parseProfessionProgress } from "../profession/ProfessionProgress.js";
import type { QuestService } from "../quest/QuestService.js";

function dateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export class ProductionOrderService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
    private readonly ledger: LedgerService,
    private readonly timeZone: string,
    private readonly quests?: QuestService,
  ) {}

  list(): string[] {
    return this.catalog.productionOrders.map(order =>
      `${order.id} / ${order.name} / ${order.period} / ` +
      `${order.inputs.map(item => `${item.itemId}x${item.quantity}`).join("+")} -> ` +
      `${order.reward.currency} ${order.reward.amount} / 熟练度 +${order.proficiencyReward}`,
    );
  }

  async claim(
    characterId: string,
    query: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const replay = await ProductionOrderClaim.findOne({
      where: { requestId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (replay) {
      const requestedOrder = this.catalog.findProductionOrder(query)?.id ?? query;
      if (
        replay.characterId !== characterId ||
        replay.orderId.toLocaleLowerCase("en-US") !== requestedOrder.toLocaleLowerCase("en-US")
      ) throw new CommandError("requestId 已用于不同的生产委托。", "IDEMPOTENCY_CONFLICT");
      return (JSON.parse(replay.resultData) as { message: string }).message;
    }
    const order = this.catalog.findProductionOrder(query);
    if (!order) throw new CommandError(`未找到生产委托：${query}`, "PRODUCTION_ORDER_NOT_FOUND");
    const periodKey = order.period === "DAILY" ? dateKey(new Date(), this.timeZone) : requestId;
    const claimed = await ProductionOrderClaim.findOne({
      where: { characterId, orderId: order.id, periodKey },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (claimed) throw new CommandError("本期生产委托已经领取。", "PRODUCTION_ORDER_ALREADY_CLAIMED");

    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    for (const input of order.inputs) {
      this.inventory.take(character, this.catalog.findItem(input.itemId)!, input.quantity);
    }
    await character.save({ transaction });

    const currency = order.reward.currency as Currency;
    const playerWallet = await this.ledger.getOrCreateWallet("CHARACTER", characterId, currency, transaction);
    const systemWallet = await this.ledger.getSystemWallet(currency, transaction);
    const transfer = await this.ledger.transfer({
      fromAccountId: systemWallet.id,
      toAccountId: playerWallet.id,
      currency,
      amount: BigInt(order.reward.amount),
      reason: "PRODUCTION_ORDER_REWARD",
      requestId,
      metadata: { characterId, orderId: order.id, periodKey },
    }, transaction);

    const progress = await CharacterProgress.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!progress) throw new CommandError("角色进度不存在。", "PROGRESS_NOT_FOUND");
    const professions = parseProfessionProgress(progress.professionsData);
    professions[order.professionId] = (professions[order.professionId] ?? 0) + order.proficiencyReward;
    progress.professionsData = JSON.stringify(professions);
    await progress.save({ transaction });
    const message = `委托完成：${order.name}，获得 ${order.reward.amount} ${order.reward.currency}，熟练度 +${order.proficiencyReward}。`;
    await ProductionOrderClaim.create({
      characterId,
      orderId: order.id,
      periodKey,
      requestId,
      inputData: JSON.stringify(order.inputs),
      rewardData: JSON.stringify(order.reward),
      resultData: JSON.stringify({ message }),
      ledgerTransactionId: transfer.transactionId,
      claimedAt: new Date(),
    }, { transaction });
    await this.quests?.recordEvent(characterId, "CRAFT", order.id, 1, transaction);
    return message;
  }
}

import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import {
  AuctionOrder,
  PlayerTradeOffer,
} from "../../infrastructure/database/models/V1Models.js";
import type { LedgerService } from "./LedgerService.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import type { TargetResolver } from "../social/TargetResolver.js";

interface EscrowItem {
  itemId: string;
  quantity: number;
}

function parseItem(value: string): EscrowItem {
  return JSON.parse(value) as EscrowItem;
}

export class TradeService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
    private readonly ledger: LedgerService,
    private readonly targets: TargetResolver,
  ) {}

  async list(characterId: string): Promise<string[]> {
    const offers = await PlayerTradeOffer.findAll({
      where: { recipientId: characterId, status: "PENDING" },
      order: [["createdAt", "DESC"]],
    });
    return offers.length
      ? offers.map(offer => {
          const item = parseItem(offer.offeredData);
          const requested = JSON.parse(offer.requestedData) as { amount: string };
          return `${offer.id} / ${item.itemId} x${item.quantity} / ${requested.amount} 世俗货币 / 到期 ${offer.expiresAt.toLocaleString()}`;
        })
      : ["暂无待处理交易。"];
  }

  async offer(
    characterId: string,
    targetQuery: string,
    itemQuery: string,
    quantity: number,
    price: bigint,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    if (quantity < 1 || price < 1n) throw new CommandError("数量和价格必须为正数。", "TRADE_AMOUNT_INVALID");
    const target = await this.targets.resolve(targetQuery, characterId);
    const item = this.catalog.findItem(itemQuery);
    if (!item) throw new CommandError("交易物品不存在。", "TRADE_ITEM_NOT_FOUND");
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    this.inventory.take(character, item, quantity);
    await character.save({ transaction });
    const offer = await PlayerTradeOffer.create({
      proposerId: characterId,
      recipientId: target.id,
      offeredData: JSON.stringify({ itemId: item.id, quantity }),
      requestedData: JSON.stringify({ currency: "MUNDANE", amount: price.toString() }),
      status: "PENDING",
      requestId,
      expiresAt: new Date(Date.now() + 15 * 60_000),
      settledAt: null,
    }, { transaction });
    return `已向 ${target.name} 发起交易，编号 ${offer.id}。物品已进入托管。`;
  }

  async accept(
    characterId: string,
    offerId: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const offer = await PlayerTradeOffer.findByPk(offerId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!offer || offer.recipientId !== characterId) throw new CommandError("交易不存在。", "TRADE_NOT_FOUND");
    if (offer.status === "SETTLED") return "交易已经完成。";
    if (offer.status !== "PENDING") throw new CommandError("交易不再可接受。", "TRADE_NOT_PENDING");
    if (offer.expiresAt <= new Date()) {
      await this.refundOffer(offer, transaction);
      return "交易已经过期，托管物品已退回。";
    }
    const itemData = parseItem(offer.offeredData);
    const requested = JSON.parse(offer.requestedData) as { amount: string };
    const characters = new Map<string, Character>();
    for (const id of [offer.proposerId, offer.recipientId].sort()) {
      const character = await Character.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!character) throw new CommandError("交易角色不存在。", "TRADE_CHARACTER_NOT_FOUND");
      characters.set(id, character);
    }
    const buyerWallet = await this.ledger.getOrCreateWallet("CHARACTER", characterId, "MUNDANE", transaction);
    const sellerWallet = await this.ledger.getOrCreateWallet("CHARACTER", offer.proposerId, "MUNDANE", transaction);
    await this.ledger.transfer({
      fromAccountId: buyerWallet.id,
      toAccountId: sellerWallet.id,
      currency: "MUNDANE",
      amount: BigInt(requested.amount),
      reason: "PLAYER_TRADE",
      requestId,
      metadata: { offerId },
    }, transaction);
    const item = this.catalog.findItem(itemData.itemId);
    if (!item) throw new CommandError("交易物品已停用，交易进入隔离。", "TRADE_ITEM_REMOVED");
    this.inventory.add(characters.get(characterId)!, item, itemData.quantity);
    await characters.get(characterId)!.save({ transaction });
    offer.status = "SETTLED";
    offer.settledAt = new Date();
    await offer.save({ transaction });
    return "交易完成，货币与物品已在同一事务中结算。";
  }

  async decline(characterId: string, offerId: string, transaction: Transaction): Promise<string> {
    const offer = await PlayerTradeOffer.findByPk(offerId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!offer || ![offer.proposerId, offer.recipientId].includes(characterId)) {
      throw new CommandError("交易不存在。", "TRADE_NOT_FOUND");
    }
    if (offer.status !== "PENDING") return "交易已经处理。";
    await this.refundOffer(offer, transaction);
    offer.status = "DECLINED";
    await offer.save({ transaction });
    return "交易已拒绝，托管物品已退回。";
  }

  async auctionList(): Promise<string[]> {
    const orders = await AuctionOrder.findAll({
      where: { status: "OPEN" },
      order: [["createdAt", "DESC"]],
      limit: 50,
    });
    return orders.length
      ? orders.map(order => {
          const item = parseItem(order.itemData);
          return `${order.id} / ${item.itemId} x${item.quantity} / ${order.price} ${order.currency} / 到期 ${order.expiresAt.toLocaleString()}`;
        })
      : ["拍卖市场暂无挂单。"];
  }

  async auctionSell(
    characterId: string,
    itemQuery: string,
    quantity: number,
    price: bigint,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    if (quantity < 1 || price < 20n) throw new CommandError("数量需为正数且价格不得低于 20。", "AUCTION_AMOUNT_INVALID");
    const item = this.catalog.findItem(itemQuery);
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!item || !character) throw new CommandError("角色或物品不存在。", "AUCTION_ITEM_NOT_FOUND");
    this.inventory.take(character, item, quantity);
    await character.save({ transaction });
    const order = await AuctionOrder.create({
      sellerId: characterId,
      buyerId: null,
      itemData: JSON.stringify({ itemId: item.id, quantity }),
      currency: "MUNDANE",
      price: price.toString(),
      status: "OPEN",
      requestId,
      expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
      ledgerTransactionId: null,
      settledAt: null,
    }, { transaction });
    return `拍卖挂单已创建：${order.id}，成交收取 5% 税费。`;
  }

  async auctionBuy(
    characterId: string,
    orderId: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const order = await AuctionOrder.findByPk(orderId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!order || order.status !== "OPEN") throw new CommandError("拍卖挂单不存在或已结束。", "AUCTION_NOT_OPEN");
    if (order.sellerId === characterId) throw new CommandError("不能购买自己的挂单。", "AUCTION_SELF_BUY");
    if (order.expiresAt <= new Date()) {
      await this.refundAuction(order, transaction);
      return "挂单已过期，物品已退回卖家。";
    }
    const price = BigInt(order.price);
    const tax = price * 500n / 10_000n;
    const net = price - tax;
    const buyer = await this.ledger.getOrCreateWallet("CHARACTER", characterId, "MUNDANE", transaction);
    const seller = await this.ledger.getOrCreateWallet("CHARACTER", order.sellerId, "MUNDANE", transaction);
    const system = await this.ledger.getSystemWallet("MUNDANE", transaction);
    const sellerTransfer = await this.ledger.transfer({
      fromAccountId: buyer.id,
      toAccountId: seller.id,
      currency: "MUNDANE",
      amount: net,
      reason: "AUCTION_SETTLEMENT",
      requestId: `${requestId}:seller`,
      metadata: { orderId },
    }, transaction);
    await this.ledger.transfer({
      fromAccountId: buyer.id,
      toAccountId: system.id,
      currency: "MUNDANE",
      amount: tax,
      reason: "AUCTION_TAX",
      requestId: `${requestId}:tax`,
      metadata: { orderId, rateBps: 500 },
    }, transaction);
    const buyerCharacter = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const itemData = parseItem(order.itemData);
    const item = this.catalog.findItem(itemData.itemId);
    if (!buyerCharacter || !item) throw new CommandError("买家或物品不存在。", "AUCTION_SETTLEMENT_INVALID");
    this.inventory.add(buyerCharacter, item, itemData.quantity);
    await buyerCharacter.save({ transaction });
    order.status = "SOLD";
    order.buyerId = characterId;
    order.ledgerTransactionId = sellerTransfer.transactionId;
    order.settledAt = new Date();
    await order.save({ transaction });
    return `拍卖成交：卖家实收 ${net}，税费 ${tax}。`;
  }

  async auctionCancel(characterId: string, orderId: string, transaction: Transaction): Promise<string> {
    const order = await AuctionOrder.findByPk(orderId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!order || order.sellerId !== characterId) throw new CommandError("挂单不存在。", "AUCTION_NOT_FOUND");
    if (order.status !== "OPEN") return "挂单已经结束。";
    await this.refundAuction(order, transaction);
    return "挂单已取消，物品已退回。";
  }

  private async refundOffer(offer: PlayerTradeOffer, transaction: Transaction): Promise<void> {
    const character = await Character.findByPk(offer.proposerId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const itemData = parseItem(offer.offeredData);
    const item = this.catalog.findItem(itemData.itemId);
    if (!character || !item) throw new CommandError("托管物品无法退回，已进入隔离。", "TRADE_REFUND_QUARANTINED");
    this.inventory.add(character, item, itemData.quantity);
    await character.save({ transaction });
    offer.settledAt = new Date();
  }

  private async refundAuction(order: AuctionOrder, transaction: Transaction): Promise<void> {
    const character = await Character.findByPk(order.sellerId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const itemData = parseItem(order.itemData);
    const item = this.catalog.findItem(itemData.itemId);
    if (!character || !item) throw new CommandError("拍卖物品无法退回，已进入隔离。", "AUCTION_REFUND_QUARANTINED");
    this.inventory.add(character, item, itemData.quantity);
    await character.save({ transaction });
    order.status = "CANCELLED";
    order.settledAt = new Date();
    await order.save({ transaction });
  }
}

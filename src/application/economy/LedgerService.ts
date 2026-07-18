import type { Transaction } from 'sequelize'
import { assertBalanced, parsePositiveAmount } from '../../domain/economy/LedgerMath.js'
import { LedgerError } from '../../domain/economy/LedgerError.js'
import { LedgerEntry } from '../../infrastructure/database/models/LedgerEntry.js'
import { LedgerTransaction } from '../../infrastructure/database/models/LedgerTransaction.js'
import {
  WalletAccount,
  type Currency,
  type WalletOwnerType,
} from '../../infrastructure/database/models/WalletAccount.js'

const SYSTEM_OWNER_ID = 'SYSTEM_TREASURY'

export interface TransferInput {
  fromAccountId: string
  toAccountId: string
  currency: Currency
  amount: bigint
  reason: string
  requestId: string
  metadata?: Record<string, unknown>
}

export interface TransferResult {
  transactionId: string
  fromBalance: bigint
  toBalance: bigint
  duplicate: boolean
}

export class LedgerService {
  async getOrCreateWallet(
    ownerType: WalletOwnerType,
    ownerId: string,
    currency: Currency,
    transaction: Transaction,
  ): Promise<WalletAccount> {
    const where = { ownerType, ownerId, currency }
    const existing = await WalletAccount.findOne({ where, transaction })
    if (existing) return existing
    await WalletAccount.create({
      ownerType,
      ownerId,
      currency,
      balance: '0',
      allowNegative: ownerType === 'SYSTEM',
    }, {
      transaction,
      ignoreDuplicates: true,
    })
    const wallet = await WalletAccount.findOne({
      where: { ownerType, ownerId, currency },
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (! wallet) throw new LedgerError('账本账户创建失败。', 'ACCOUNT_NOT_FOUND')
    return wallet
  }

  getCharacterWallet(
    characterId: string,
    currency: Currency,
    transaction?: Transaction,
  ): Promise<WalletAccount | null> {
    return WalletAccount.findOne({
      where: { ownerType: 'CHARACTER', ownerId: characterId, currency },
      transaction,
    })
  }

  getSystemWallet(currency: Currency, transaction: Transaction): Promise<WalletAccount> {
    return this.getOrCreateWallet('SYSTEM', SYSTEM_OWNER_ID, currency, transaction)
  }

  async transfer(input: TransferInput, transaction: Transaction): Promise<TransferResult> {
    const amount = parsePositiveAmount(input.amount)
    if (input.fromAccountId === input.toAccountId) {
      throw new LedgerError('转入和转出账户不能相同。', 'SAME_ACCOUNT')
    }
    const existing = await LedgerTransaction.findOne({
      where: { requestId: input.requestId },
      transaction,
    })
    if (existing) {
      const [from, to, entries] = await Promise.all([
        WalletAccount.findByPk(input.fromAccountId, { transaction }),
        WalletAccount.findByPk(input.toAccountId, { transaction }),
        LedgerEntry.findAll({ where: { transactionId: existing.id }, transaction }),
      ])
      if (! from || ! to) {
        throw new LedgerError('账本账户不存在。', 'ACCOUNT_NOT_FOUND')
      }
      const matchesExisting = existing.reason === input.reason
        && from.currency === input.currency
        && to.currency === input.currency
        && entries.some(entry => entry.accountId === from.id && BigInt(entry.amount) === -amount)
        && entries.some(entry => entry.accountId === to.id && BigInt(entry.amount) === amount)
      if (! matchesExisting) {
        throw new LedgerError('requestId 已用于不同的账本操作。', 'IDEMPOTENCY_CONFLICT')
      }
      return {
        transactionId: existing.id,
        fromBalance: BigInt(from.balance),
        toBalance: BigInt(to.balance),
        duplicate: true,
      }
    }

    const accountIds = [input.fromAccountId, input.toAccountId].sort()
    const locked = new Map<string, WalletAccount>()
    for (const accountId of accountIds) {
      const account = await WalletAccount.findByPk(accountId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      })
      if (! account) {
        throw new LedgerError('账本账户不存在。', 'ACCOUNT_NOT_FOUND')
      }
      locked.set(accountId, account)
    }

    const from = locked.get(input.fromAccountId)!
    const to = locked.get(input.toAccountId)!
    if (from.currency !== input.currency || to.currency !== input.currency) {
      throw new LedgerError('转入和转出账户的货币类型不一致。', 'CURRENCY_MISMATCH')
    }

    const fromBalance = BigInt(from.balance) - amount
    const toBalance = BigInt(to.balance) + amount
    if (! from.allowNegative && fromBalance < 0n) {
      throw new LedgerError('账户余额不足。', 'INSUFFICIENT_FUNDS')
    }

    const entryAmounts = [-amount, amount] as const
    assertBalanced(entryAmounts)
    from.balance = fromBalance.toString()
    to.balance = toBalance.toString()
    await from.save({ transaction })
    await to.save({ transaction })

    const ledgerTransaction = await LedgerTransaction.create({
      requestId: input.requestId,
      reason: input.reason,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    }, { transaction })
    await LedgerEntry.bulkCreate([
      {
        transactionId: ledgerTransaction.id,
        accountId: from.id,
        amount: (-amount).toString(),
      },
      {
        transactionId: ledgerTransaction.id,
        accountId: to.id,
        amount: amount.toString(),
      },
    ], { transaction })

    return {
      transactionId: ledgerTransaction.id,
      fromBalance,
      toBalance,
      duplicate: false,
    }
  }
}

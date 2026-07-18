import { randomInt } from 'node:crypto'
import type { Transaction } from 'sequelize'
import { CommandError } from '../../command/CommandError.js'
import type { CommandContext } from '../../command/CommandDefinition.js'
import type { CommandRegistry } from '../../command/CommandRegistry.js'
import type { ContentCatalog } from '../../content/catalog/ContentCatalog.js'
import type { AppConfig } from '../../bootstrap/config.js'
import { Character } from '../../infrastructure/database/models/Character.js'
import { CURRENCIES, type Currency, type WalletAccount } from '../../infrastructure/database/models/WalletAccount.js'
import type { LedgerService } from '../economy/LedgerService.js'
import type { ShopEconomyService } from '../economy/ShopEconomyService.js'
import type { InventoryService } from '../inventory/InventoryService.js'
import { failure, info, success } from '../presentation/CommandResult.js'

const WORK_ENERGY_COST = 15
const WORK_WAIT_MINUTES = 10
const WORK_MINIMUM = 100_000
const WORK_MAXIMUM = 200_000
const DAILY_REWARD = 200_000n
const CURRENCY_LABELS: Record<Currency, string> = {
  MUNDANE: '世俗货币',
  SPIRIT_STONE: '灵石',
  NETWORK_CREDIT: '灵网积分',
  SECT_CONTRIBUTION: '宗门贡献',
  MERIT: '功德',
  INSPIRATION: '灵感',
}

export interface CoreCommandDependencies {
  config: AppConfig
  ledger: LedgerService
  inventory: InventoryService
  catalog: ContentCatalog
  shop?: ShopEconomyService
}

async function loadCharacter(context: CommandContext, forUpdate = false): Promise<Character> {
  const character = await Character.findByPk(context.session.characterId, {
    transaction: context.transaction,
    lock: forUpdate && context.transaction ? context.transaction.LOCK.UPDATE : undefined,
  })
  if (! character) {
    throw new CommandError('角色不存在，请重新登录。', 'CHARACTER_NOT_FOUND')
  }
  return character
}

async function requireWallet(
  ledger: LedgerService,
  characterId: string,
  currency: Currency,
  transaction?: Transaction,
): Promise<WalletAccount> {
  const wallet = await ledger.getCharacterWallet(characterId, currency, transaction)
  if (! wallet) {
    throw new CommandError('角色钱包不存在，请联系管理员。', 'WALLET_NOT_FOUND')
  }
  return wallet
}

function parseQuantity(value: string | undefined, fallback = 1): number {
  if (value === undefined) {
    return fallback
  }
  if (! /^\d+$/u.test(value)) {
    throw new CommandError('数量必须是正整数。', 'INVALID_QUANTITY')
  }
  const quantity = Number(value)
  if (! Number.isSafeInteger(quantity) || quantity < 1) {
    throw new CommandError('数量必须是有效的正整数。', 'INVALID_QUANTITY')
  }
  return quantity
}

function localDateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function formatAmount(value: string | bigint): string {
  return (typeof value === 'bigint' ? value : BigInt(value)).toLocaleString('en-US')
}

export function registerCoreCommands(
  registry: CommandRegistry,
  dependencies: CoreCommandDependencies,
): void {
  registry.register({
    name: 'help',
    aliases: ['帮助', 'h', '?'],
    description: '查看命令列表或指定命令的说明。',
    usage: 'help [命令]',
    mutates: false,
    async handler(context) {
      const requested = context.args[0]
      if (requested) {
        const command = registry.get(requested)
        if (! command) {
          return failure(`没有找到命令「${requested}」。`)
        }
        return info(
          `${command.name} — ${command.description}`,
          `用法：${command.usage}`,
          command.aliases?.length ? `别名：${command.aliases.join('、')}` : '别名：无',
        )
      }
      return info(
        '可用命令：',
        ...registry.list().map(command => {
          const aliases = command.aliases ?? []
          const chinese = aliases.find(alias => /\p{Script=Han}/u.test(alias)) ?? '-'
          const short = aliases.find(alias => /^[a-z?]{1,4}$/u.test(alias)) ?? '-'
          return `${command.name.padEnd(12)} [${short}/${chinese}] ${command.description}`
        }),
        '输入 help <命令> 查看详细用法。',
      )
    },
  })

  registry.register({
    name: 'ping',
    aliases: ['测试', '乒', 'p'],
    description: '检查连接是否正常。',
    usage: 'ping',
    mutates: false,
    async handler() {
      return success('pong')
    },
  })

  registry.register({
    name: 'status',
    aliases: ['查询', '状态', 'st'],
    description: '查看角色状态与钱包。',
    usage: 'status',
    mutates: false,
    async handler(context) {
      const character = await loadCharacter(context)
      const wallets = await Promise.all(
        CURRENCIES.map(currency =>
          requireWallet(dependencies.ledger, character.id, currency),
        ),
      )
      const lines = [
        `角色：${character.name}（编号 ${character.publicId}）`,
        ...wallets.map(wallet =>
          `${CURRENCY_LABELS[wallet.currency]}：${formatAmount(wallet.balance)}`,
        ),
        `体力：${character.energy}`,
        `学识：${formatAmount(character.knowledge)}`,
        `论道星级：${character.rank}`,
      ]
      return {
        type: 'info',
        title: '角色状态',
        lines,
        view: 'character',
        data: {
          character: {
            id: character.id,
            name: character.name,
            publicId: character.publicId,
            energy: character.energy,
            knowledge: character.knowledge,
            rank: character.rank,
          },
          wallets: wallets.map(wallet => ({
            currency: wallet.currency,
            label: CURRENCY_LABELS[wallet.currency],
            balance: wallet.balance,
          })),
        },
      }
    },
  })

  registry.register({
    name: 'inventory',
    aliases: ['背包', '物品栏', 'i'],
    description: '查看背包内容。',
    usage: 'inventory',
    mutates: false,
    async handler(context) {
      const character = await loadCharacter(context)
      const items = [
        ...dependencies.inventory.list(character),
        ...await dependencies.inventory.uniqueItems(character.id),
      ]
      const lines = items.length ? items.map(line =>
        `${line.quantity}${line.unit} ${line.name} [${line.category}/${line.quality ?? 'MUNDANE'}]${line.instanceId ? ` #${line.instanceId}${line.bound ? '（绑定）' : ''}` : ''}${line.known ? '' : '（已隔离）'}`,
      ) : ['背包是空的。']
      return {
        type: 'info',
        title: '角色背包',
        lines,
        view: 'inventory',
        data: {
          items: items.map(item => ({
            ...item,
            expiresAt: item.expiresAt?.toISOString() ?? null,
          })),
        },
      }
    },
  })

  registry.register({
    name: 'sign',
    aliases: ['签到', '每日奖励', 'si'],
    description: '领取每日灵网签到奖励。',
    usage: 'sign',
    mutates: true,
    async handler(context) {
      const transaction = context.transaction!
      const character = await loadCharacter(context, true)
      const today = localDateKey(new Date(), dependencies.config.timeZone)
      if (character.dailyRewardClaimedOn === today) {
        return info('今天已经签到过了。')
      }

      const playerWallet = await requireWallet(dependencies.ledger, character.id, 'MUNDANE', transaction)
      const systemWallet = await dependencies.ledger.getSystemWallet('MUNDANE', transaction)
      const transfer = await dependencies.ledger.transfer({
        fromAccountId: systemWallet.id,
        toAccountId: playerWallet.id,
        currency: 'MUNDANE',
        amount: DAILY_REWARD,
        reason: 'DAILY_SIGN_IN',
        requestId: context.requestId,
        metadata: { characterId: character.id, date: today },
      }, transaction)
      character.dailyRewardClaimedOn = today
      await character.save({ transaction })
      return success(
        `签到成功，获得 ${formatAmount(DAILY_REWARD)} 世俗货币。`,
        `当前余额：${formatAmount(transfer.toBalance)}`,
      )
    },
  })

  registry.register({
    name: 'work',
    aliases: ['打工', '工作', 'wo'],
    description: '消耗体力完成世俗工作。',
    usage: 'work',
    mutates: true,
    async handler(context) {
      const transaction = context.transaction!
      const character = await loadCharacter(context, true)
      if (character.energy < WORK_ENERGY_COST) {
        return failure(`体力不足，需要 ${WORK_ENERGY_COST} 点体力。`)
      }
      const now = new Date()
      if (character.lastWorkedAt) {
        const nextWorkAt = character.lastWorkedAt.getTime() + WORK_WAIT_MINUTES * 60_000
        if (nextWorkAt > now.getTime()) {
          const remaining = Math.ceil((nextWorkAt - now.getTime()) / 60_000)
          return info(`还需要等待 ${remaining} 分钟才能再次打工。`)
        }
      }

      const reward = BigInt(randomInt(WORK_MINIMUM, WORK_MAXIMUM + 1))
      const playerWallet = await requireWallet(dependencies.ledger, character.id, 'MUNDANE', transaction)
      const systemWallet = await dependencies.ledger.getSystemWallet('MUNDANE', transaction)
      const transfer = await dependencies.ledger.transfer({
        fromAccountId: systemWallet.id,
        toAccountId: playerWallet.id,
        currency: 'MUNDANE',
        amount: reward,
        reason: 'MUNDANE_WORK',
        requestId: context.requestId,
        metadata: { characterId: character.id },
      }, transaction)
      character.energy -= WORK_ENERGY_COST
      character.lastWorkedAt = now
      await character.save({ transaction })
      return success(
        `完成了一份临时工作，获得 ${formatAmount(reward)} 世俗货币。`,
        `当前余额：${formatAmount(transfer.toBalance)}`,
        `剩余体力：${character.energy}`,
      )
    },
  })

  registry.register({
    name: 'shop',
    aliases: ['商店', 'sh'],
    description: '查看当前商店商品。',
    usage: 'shop',
    mutates: false,
    async handler() {
      return info(
        '当前商店：',
        ...dependencies.catalog.items.filter(item => item.purchasable !== false).map(item => {
          const quote = dependencies.shop?.quote(item)
          const price = quote?.unitPrice ?? BigInt(item.price)
          const market = quote?.economyId
            ? ` / 供需 ${quote.supplyBps}:${quote.demandBps} / 税 ${quote.taxBps / 100}%`
            : ''
          return `${item.id.padEnd(20)} ${item.name} / ${formatAmount(price)} 世俗货币${market} / ${dependencies.inventory.describeEffect(item)} — ${item.description}`
        }),
      )
    },
  })

  registry.register({
    name: 'buy',
    aliases: ['购买', '买', 'b'],
    description: '从商店购买物品。',
    usage: 'buy <物品ID或名称> [数量]',
    mutates: true,
    async handler(context) {
      const [query, quantityText] = context.args
      if (! query) {
        return failure('用法：buy <物品ID或名称> [数量]')
      }
      const item = dependencies.catalog.findItem(query)
      if (! item) {
        return failure(`商店没有出售「${query}」。`)
      }
      if (item.purchasable === false) {
        return failure(`「${item.name}」不在公开商店出售。`)
      }
      const quantity = parseQuantity(quantityText)
      const quote = dependencies.shop?.quote(item)
      const price = (quote?.unitPrice ?? BigInt(item.price)) * BigInt(quantity)
      const transaction = context.transaction!
      const character = await loadCharacter(context, true)
      const playerWallet = await requireWallet(dependencies.ledger, character.id, 'MUNDANE', transaction)
      const systemWallet = await dependencies.ledger.getSystemWallet('MUNDANE', transaction)

      const transfer = await dependencies.ledger.transfer({
        fromAccountId: playerWallet.id,
        toAccountId: systemWallet.id,
        currency: 'MUNDANE',
        amount: price,
        reason: 'SHOP_PURCHASE',
        requestId: context.requestId,
        metadata: {
          characterId: character.id,
          itemId: item.id,
          quantity,
          economyId: quote?.economyId ?? null,
          supplyBps: quote?.supplyBps ?? 10_000,
          demandBps: quote?.demandBps ?? 10_000,
          taxBps: quote?.taxBps ?? 0,
        },
      }, transaction)
      dependencies.inventory.add(character, item, quantity)
      await character.save({ transaction })
      return success(
        `购买了 ${quantity}${item.unit}${item.name}，花费 ${formatAmount(price)} 世俗货币。`,
        `当前余额：${formatAmount(transfer.fromBalance)}`,
      )
    },
  })

  registry.register({
    name: 'use',
    aliases: ['使用', '吃', 'u'],
    description: '使用背包中的物品。',
    usage: 'use <物品ID或名称> [数量]',
    mutates: true,
    async handler(context) {
      const [query, quantityText] = context.args
      if (! query) {
        return failure('用法：use <物品ID或名称> [数量]')
      }
      const quantity = parseQuantity(quantityText)
      const character = await loadCharacter(context, true)
      const item = dependencies.catalog.findItem(query)
      if (! item) return failure(`未找到物品「${query}」。`)
      const message = dependencies.inventory.consume(character, item.id, quantity)
      await character.save({ transaction: context.transaction })
      return success(`使用了 ${quantity}${item.unit}「${item.name}」。`, message)
    },
  })

  registry.register({
    name: 'quit',
    aliases: ['退出', 'q'],
    description: '安全退出当前连接。',
    usage: 'quit',
    mutates: false,
    async handler() {
      return { type: 'info', lines: ['已安全退出九州灵网。'], disconnect: true }
    },
  })
}

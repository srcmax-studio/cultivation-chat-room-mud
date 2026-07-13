import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AuthenticationService } from '../../src/application/auth/AuthenticationService.js'
import { LedgerService } from '../../src/application/economy/LedgerService.js'
import type { AppConfig } from '../../src/bootstrap/config.js'
import { Database } from '../../src/infrastructure/database/Database.js'
import { LedgerEntry } from '../../src/infrastructure/database/models/LedgerEntry.js'
import { AppLogger } from '../../src/infrastructure/logging/AppLogger.js'

const enabled = Boolean(process.env.TEST_DB_NAME)

describe.skipIf(! enabled)('reborn database integration', () => {
  let database: Database
  let ledger: LedgerService
  let authentication: AuthenticationService

  beforeAll(async () => {
    const config: AppConfig = {
      environment: 'test',
      timeZone: 'Asia/Shanghai',
      database: {
        host: process.env.TEST_DB_HOST ?? '127.0.0.1',
        port: Number(process.env.TEST_DB_PORT ?? 3306),
        database: process.env.TEST_DB_NAME!,
        username: process.env.TEST_DB_USER ?? 'root',
        password: process.env.TEST_DB_PASSWORD ?? '',
        logging: false,
      },
      telnet: {
        host: '127.0.0.1',
        port: 3001,
        maxLineLength: 4096,
        maxBufferLength: 8192,
        commandsPerWindow: 12,
        rateLimitWindowMs: 10_000,
        idleTimeoutMs: 30_000,
      },
    }
    database = new Database(config, new AppLogger({ test: 'integration' }))
    await database.connect()
    ledger = new LedgerService()
    authentication = new AuthenticationService(database, ledger)
  })

  beforeEach(async () => {
    await database.sequelize.query('SET FOREIGN_KEY_CHECKS = 0')
    for (const table of [
      'ledger_entries',
      'ledger_transactions',
      'audit_logs',
      'sessions',
      'wallet_accounts',
      'characters',
      'accounts',
    ]) {
      await database.sequelize.query(`TRUNCATE TABLE \`${table}\``)
    }
    await database.sequelize.query('SET FOREIGN_KEY_CHECKS = 1')
  })

  afterAll(async () => {
    await database.close()
  })

  it('注册后可以用恢复密钥取得同一角色', async () => {
    const registered = await authentication.register('test_account', '测试道友')
    const identity = await authentication.authenticate('test_account', registered.recoverySecret)
    expect(identity.characterId).toBe(registered.character.id)
    expect(identity.publicId).toBe(registered.character.publicId)
    expect(identity.role).toBe('PLAYER')
  })

  it('账本转账守恒并按 requestId 幂等', async () => {
    const registered = await authentication.register('ledger_user', '账本道友')
    const first = await database.transaction(async transaction => {
      const player = await ledger.getCharacterWallet(registered.character.id, 'MUNDANE', transaction)
      const system = await ledger.getSystemWallet('MUNDANE', transaction)
      return ledger.transfer({
        fromAccountId: system.id,
        toAccountId: player!.id,
        currency: 'MUNDANE',
        amount: 200_000n,
        reason: 'INTEGRATION_TEST',
        requestId: 'integration-request-id',
      }, transaction)
    })
    const duplicate = await database.transaction(async transaction => {
      const player = await ledger.getCharacterWallet(registered.character.id, 'MUNDANE', transaction)
      const system = await ledger.getSystemWallet('MUNDANE', transaction)
      return ledger.transfer({
        fromAccountId: system.id,
        toAccountId: player!.id,
        currency: 'MUNDANE',
        amount: 200_000n,
        reason: 'INTEGRATION_TEST',
        requestId: 'integration-request-id',
      }, transaction)
    })

    expect(first.toBalance).toBe(200_000n)
    expect(duplicate.duplicate).toBe(true)
    expect(duplicate.toBalance).toBe(200_000n)
    const entries = await LedgerEntry.findAll()
    expect(entries).toHaveLength(2)
    expect(entries.reduce((sum, entry) => sum + BigInt(entry.amount), 0n)).toBe(0n)
  })

  it('拒绝同一钱包向自身转账', async () => {
    const registered = await authentication.register('same_wallet', '自转道友')
    await expect(database.transaction(async transaction => {
      const player = await ledger.getCharacterWallet(registered.character.id, 'MUNDANE', transaction)
      return ledger.transfer({
        fromAccountId: player!.id,
        toAccountId: player!.id,
        currency: 'MUNDANE',
        amount: 1n,
        reason: 'INVALID_SELF_TRANSFER',
        requestId: 'same-wallet-request',
      }, transaction)
    })).rejects.toMatchObject({ code: 'SAME_ACCOUNT' })
  })
})

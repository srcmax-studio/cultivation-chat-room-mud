import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AuthenticationService } from '../../src/application/auth/AuthenticationService.js'
import { LedgerService } from '../../src/application/economy/LedgerService.js'
import type { AppConfig } from '../../src/bootstrap/config.js'
import { Database } from '../../src/infrastructure/database/Database.js'
import { LedgerEntry } from '../../src/infrastructure/database/models/LedgerEntry.js'
import { AppLogger } from '../../src/infrastructure/logging/AppLogger.js'
import { ContentLoader } from '../../src/content/catalog/ContentLoader.js'
import { InventoryService } from '../../src/application/inventory/InventoryService.js'
import { QuestService } from '../../src/application/quest/QuestService.js'
import { WorldService } from '../../src/application/world/WorldService.js'
import { CultivationService } from '../../src/application/cultivation/CultivationService.js'
import { AcademyService } from '../../src/application/academy/AcademyService.js'
import { QuestInstance } from '../../src/infrastructure/database/models/QuestInstance.js'
import { CultivationRecord } from '../../src/infrastructure/database/models/CultivationRecord.js'
import { CharacterCultivation } from '../../src/infrastructure/database/models/CharacterCultivation.js'

const enabled = Boolean(process.env.TEST_DB_NAME)

describe.skipIf(! enabled)('reborn database integration', () => {
  let database: Database
  let ledger: LedgerService
  let authentication: AuthenticationService
  let quests: QuestService
  let world: WorldService
  let cultivation: CultivationService
  let academy: AcademyService

  beforeAll(async () => {
    const config: AppConfig = {
      environment: 'test',
      timeZone: 'Asia/Shanghai',
      contentDirectory: 'content',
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
    const catalog = new ContentLoader().load(config.contentDirectory)
    const inventory = new InventoryService(catalog)
    authentication = new AuthenticationService(database, ledger, catalog)
    quests = new QuestService(catalog, ledger, inventory)
    world = new WorldService(catalog, quests)
    cultivation = new CultivationService(catalog, world, quests)
    academy = new AcademyService(catalog)
  })

  beforeEach(async () => {
    await database.sequelize.query('SET FOREIGN_KEY_CHECKS = 0')
    for (const table of [
      'academy_enrollments',
      'quest_instances',
      'retreat_instances',
      'breakthrough_instances',
      'cultivation_records',
      'character_techniques',
      'character_cultivations',
      'character_profiles',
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

  it('持久化完成探索、任务、修炼与书院闭环', async () => {
    const registered = await authentication.register('m2_player', '云舟')
    const characterId = registered.character.id
    await database.transaction(async transaction => {
      await quests.accept(characterId, 'newcomer_path', 'city_square', transaction)
      await world.move(characterId, 'north', transaction)
      await world.talk(characterId, 'registrar', transaction)
      await cultivation.practice(characterId, 'basic_breathing', transaction)
      await cultivation.meditate(characterId, 5, transaction)
      await quests.submit(characterId, 'newcomer_path', 'm2-integration', transaction)
      await academy.enroll(characterId, transaction)
      await academy.study(characterId, 'cultivation_safety', transaction)
    })

    expect(await QuestInstance.findOne({ where: { characterId, questId: 'newcomer_path' } }))
      .toMatchObject({ status: 'COMPLETED' })
    expect(await CultivationRecord.count({ where: { characterId, type: 'MEDITATION' } })).toBe(1)
    expect(await CharacterCultivation.findByPk(characterId)).toMatchObject({
      cultivation: '65', primaryPath: 'MAGIC', activeTechniqueId: 'basic_breathing',
    })
    expect(await academy.status(characterId)).toContain('1/3')
  })
})

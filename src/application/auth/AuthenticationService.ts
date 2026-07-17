import { randomBytes } from 'node:crypto'
import type { Transaction } from 'sequelize'
import { Account, type AccountRole } from '../../infrastructure/database/models/Account.js'
import { Character } from '../../infrastructure/database/models/Character.js'
import type { Database } from '../../infrastructure/database/Database.js'
import type { LedgerService } from '../economy/LedgerService.js'
import { AuthenticationError } from './AuthenticationError.js'
import { CredentialService } from './CredentialService.js'
import type { ContentCatalog } from '../../content/catalog/ContentCatalog.js'
import { CharacterCultivation } from '../../infrastructure/database/models/CharacterCultivation.js'
import { CharacterProfile } from '../../infrastructure/database/models/CharacterProfile.js'
import { CURRENCIES } from '../../infrastructure/database/models/WalletAccount.js'
import { CharacterProgress } from '../../infrastructure/database/models/V1Models.js'

export interface RegistrationResult {
  account: Account
  character: Character
  recoverySecret: string
}

export interface AuthenticatedIdentity {
  accountId: string
  characterId: string
  characterName: string
  publicId: string
  role: AccountRole
  bannedUntil: Date | null
}

const ACCOUNT_PATTERN = /^[\p{L}\p{N}_-]{3,24}$/u
const CHARACTER_PATTERN = /^[\p{L}\p{N}_-]{2,20}$/u

export class AuthenticationService {
  private readonly credentials = new CredentialService()

  constructor(
    private readonly database: Database,
    private readonly ledger: LedgerService,
    private readonly catalog: ContentCatalog,
  ) {}

  async register(usernameInput: string, characterName: string): Promise<RegistrationResult> {
    const username = usernameInput.toLocaleLowerCase('en-US')
    if (! ACCOUNT_PATTERN.test(username) || ! CHARACTER_PATTERN.test(characterName)) {
      throw new AuthenticationError(
        '账号需为 3–24 位、角色名需为 2–20 位，且只能包含文字、数字、下划线或连字符。',
        'INVALID_INPUT',
      )
    }

    const recoverySecret = this.credentials.generateSecret()
    const secretHash = await this.credentials.hash(recoverySecret)

    return this.database.transaction(async transaction => {
      const existing = await Account.findOne({ where: { username }, transaction })
      if (existing) {
        throw new AuthenticationError('该账号已经存在。', 'ACCOUNT_EXISTS')
      }

      const account = await Account.create({
        username,
        secretHash,
        role: 'PLAYER',
        bannedUntil: null,
      }, { transaction })
      const character = await Character.create({
        accountId: account.id,
        publicId: await this.createPublicId(transaction),
        name: characterName,
        energy: 200,
        knowledge: '0',
        rank: 1,
        inventoryData: '{"version":1,"stacks":[]}',
        dailyRewardClaimedOn: null,
        lastWorkedAt: null,
      }, { transaction })

      for (const currency of CURRENCIES) {
        await this.ledger.getOrCreateWallet('CHARACTER', character.id, currency, transaction)
        await this.ledger.getSystemWallet(currency, transaction)
      }
      await CharacterProfile.create({
        characterId: character.id,
        roomId: this.catalog.defaultRoomId,
      }, { transaction })
      await CharacterCultivation.create({
        characterId: character.id,
        realmId: this.catalog.realms[0]!.id,
        stage: 0,
        cultivation: '0',
        mind: 10,
        body: 10,
        primaryPath: null,
        activeTechniqueId: null,
        activeMartialArtId: null,
      }, { transaction })
      await CharacterProgress.create({
        characterId: character.id,
        tutorialStep: 0,
        hunger: 100,
        spiritualPower: 100,
        daoheartData: '{}',
        statusEffectsData: '[]',
        cooldownsData: '{}',
        professionsData: '{}',
        achievementsData: '[]',
        lastRecoveredAt: new Date(),
      }, { transaction })
      return { account, character, recoverySecret }
    })
  }

  async authenticate(usernameInput: string, secret: string): Promise<AuthenticatedIdentity> {
    const username = usernameInput.toLocaleLowerCase('en-US')
    const account = await Account.findOne({ where: { username } })
    if (! account || ! await this.credentials.verify(secret, account.secretHash)) {
      throw new AuthenticationError('账号或恢复密钥不正确。', 'INVALID_CREDENTIALS')
    }
    const character = await Character.findOne({ where: { accountId: account.id } })
    if (! character) {
      throw new AuthenticationError('账号尚未绑定角色。', 'INVALID_CREDENTIALS')
    }
    return {
      accountId: account.id,
      characterId: character.id,
      characterName: character.name,
      publicId: character.publicId,
      role: account.role,
      bannedUntil: account.bannedUntil,
    }
  }

  private async createPublicId(transaction: Transaction): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const publicId = randomBytes(5).toString('hex').toUpperCase()
      if (! await Character.findOne({ where: { publicId }, transaction })) {
        return publicId
      }
    }
    throw new Error('无法生成唯一角色编号。')
  }
}

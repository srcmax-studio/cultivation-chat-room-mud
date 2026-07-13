import type { Sequelize } from 'sequelize'
import { Account } from './Account.js'
import { AuditLog } from './AuditLog.js'
import { Character } from './Character.js'
import { LedgerEntry } from './LedgerEntry.js'
import { LedgerTransaction } from './LedgerTransaction.js'
import { SessionRecord } from './SessionRecord.js'
import { WalletAccount } from './WalletAccount.js'
import { AcademyEnrollment } from './AcademyEnrollment.js'
import { BreakthroughInstance } from './BreakthroughInstance.js'
import { CharacterCultivation } from './CharacterCultivation.js'
import { CharacterProfile } from './CharacterProfile.js'
import { CharacterTechnique } from './CharacterTechnique.js'
import { QuestInstance } from './QuestInstance.js'
import { RetreatInstance } from './RetreatInstance.js'
import { CultivationRecord } from './CultivationRecord.js'

export function initializeModels(sequelize: Sequelize): void {
  Account.initialize(sequelize)
  Character.initialize(sequelize)
  WalletAccount.initialize(sequelize)
  LedgerTransaction.initialize(sequelize)
  LedgerEntry.initialize(sequelize)
  AuditLog.initialize(sequelize)
  SessionRecord.initialize(sequelize)
  CharacterProfile.initialize(sequelize)
  CharacterCultivation.initialize(sequelize)
  CharacterTechnique.initialize(sequelize)
  BreakthroughInstance.initialize(sequelize)
  RetreatInstance.initialize(sequelize)
  QuestInstance.initialize(sequelize)
  AcademyEnrollment.initialize(sequelize)
  CultivationRecord.initialize(sequelize)
}

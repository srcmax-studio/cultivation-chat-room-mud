import type { Sequelize } from 'sequelize'
import { Account } from './Account.js'
import { AuditLog } from './AuditLog.js'
import { Character } from './Character.js'
import { LedgerEntry } from './LedgerEntry.js'
import { LedgerTransaction } from './LedgerTransaction.js'
import { SessionRecord } from './SessionRecord.js'
import { WalletAccount } from './WalletAccount.js'

export function initializeModels(sequelize: Sequelize): void {
  Account.initialize(sequelize)
  Character.initialize(sequelize)
  WalletAccount.initialize(sequelize)
  LedgerTransaction.initialize(sequelize)
  LedgerEntry.initialize(sequelize)
  AuditLog.initialize(sequelize)
  SessionRecord.initialize(sequelize)
}

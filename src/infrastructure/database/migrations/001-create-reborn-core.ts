import { DataTypes, type QueryInterface } from 'sequelize'
import type { Migration } from './Migration.js'

async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.createTable('accounts', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    username: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    secret_hash: { type: DataTypes.STRING(255), allowNull: false },
    role: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'PLAYER' },
    banned_until: { type: DataTypes.DATE, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' })

  await queryInterface.createTable('characters', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    account_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      unique: true,
      references: { model: 'accounts', key: 'id' },
      onDelete: 'CASCADE',
    },
    public_id: { type: DataTypes.STRING(16), allowNull: false, unique: true },
    name: { type: DataTypes.STRING(64), allowNull: false },
    energy: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 200 },
    knowledge: { type: DataTypes.DECIMAL(65, 0), allowNull: false, defaultValue: '0' },
    rank: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    inventory_data: {
      type: DataTypes.TEXT('long'),
      allowNull: false,
      defaultValue: '{"version":1,"stacks":[]}',
    },
    daily_reward_claimed_on: { type: DataTypes.DATEONLY, allowNull: true },
    last_worked_at: { type: DataTypes.DATE, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' })
  await queryInterface.addIndex('characters', ['name'])

  await queryInterface.createTable('wallet_accounts', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    owner_type: { type: DataTypes.STRING(16), allowNull: false },
    owner_id: { type: DataTypes.STRING(64), allowNull: false },
    currency: { type: DataTypes.STRING(32), allowNull: false },
    balance: { type: DataTypes.DECIMAL(65, 0), allowNull: false, defaultValue: '0' },
    allow_negative: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' })
  await queryInterface.addIndex(
    'wallet_accounts',
    ['owner_type', 'owner_id', 'currency'],
    { unique: true, name: 'wallet_owner_currency_unique' },
  )

  await queryInterface.createTable('ledger_transactions', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    reason: { type: DataTypes.STRING(64), allowNull: false },
    metadata: { type: DataTypes.TEXT, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' })

  await queryInterface.createTable('ledger_entries', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    transaction_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: 'ledger_transactions', key: 'id' },
      onDelete: 'CASCADE',
    },
    account_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: 'wallet_accounts', key: 'id' },
    },
    amount: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' })
  await queryInterface.addIndex('ledger_entries', ['transaction_id'])
  await queryInterface.addIndex('ledger_entries', ['account_id'])

  await queryInterface.createTable('audit_logs', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false },
    account_id: { type: DataTypes.STRING(36), allowNull: true },
    character_id: { type: DataTypes.STRING(36), allowNull: true },
    command_name: { type: DataTypes.STRING(64), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    duration_ms: { type: DataTypes.INTEGER, allowNull: false },
    error_code: { type: DataTypes.STRING(64), allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' })
  await queryInterface.addIndex('audit_logs', ['request_id'])
  await queryInterface.addIndex('audit_logs', ['character_id', 'created_at'])

  await queryInterface.createTable('sessions', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    account_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: 'accounts', key: 'id' },
      onDelete: 'CASCADE',
    },
    character_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: 'characters', key: 'id' },
      onDelete: 'CASCADE',
    },
    connection_id: { type: DataTypes.STRING(64), allowNull: false },
    remote_address: { type: DataTypes.STRING(128), allowNull: false },
    disconnected_at: { type: DataTypes.DATE, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' })
  await queryInterface.addIndex('sessions', ['account_id', 'created_at'])
  await queryInterface.addIndex('sessions', ['connection_id'])
}

async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.dropTable('sessions')
  await queryInterface.dropTable('audit_logs')
  await queryInterface.dropTable('ledger_entries')
  await queryInterface.dropTable('ledger_transactions')
  await queryInterface.dropTable('wallet_accounts')
  await queryInterface.dropTable('characters')
  await queryInterface.dropTable('accounts')
}

export const createRebornCoreMigration: Migration = {
  name: '001-create-reborn-core',
  up,
  down,
}

import { DataTypes, type QueryInterface } from 'sequelize'
import type { Migration } from './Migration.js'

const timestamps = {
  created_at: { type: DataTypes.DATE, allowNull: false },
  updated_at: { type: DataTypes.DATE, allowNull: false },
}

const tableOptions = { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' }

const characterReference = {
  type: DataTypes.STRING(36),
  allowNull: false,
  references: { model: 'characters', key: 'id' },
  onDelete: 'CASCADE',
}

async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.createTable('character_profiles', {
    character_id: { ...characterReference, primaryKey: true },
    room_id: { type: DataTypes.STRING(64), allowNull: false },
    root_bone: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    spiritual_awareness: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    comprehension: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    luck: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    willpower: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    agility: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    merit: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    karma: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    ...timestamps,
  }, tableOptions)
  await queryInterface.addIndex('character_profiles', ['room_id'])

  await queryInterface.createTable('character_cultivations', {
    character_id: { ...characterReference, primaryKey: true },
    realm_id: { type: DataTypes.STRING(64), allowNull: false, defaultValue: 'mortal' },
    stage: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    cultivation: { type: DataTypes.DECIMAL(65, 0), allowNull: false, defaultValue: '0' },
    mind: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    body: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    primary_path: { type: DataTypes.STRING(16), allowNull: true },
    active_technique_id: { type: DataTypes.STRING(64), allowNull: true },
    ...timestamps,
  }, tableOptions)

  await queryInterface.createTable('character_techniques', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    character_id: characterReference,
    technique_id: { type: DataTypes.STRING(64), allowNull: false },
    proficiency: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    ...timestamps,
  }, tableOptions)
  await queryInterface.addIndex('character_techniques', ['character_id', 'technique_id'], { unique: true })

  await queryInterface.createTable('cultivation_records', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    character_id: characterReference,
    type: { type: DataTypes.STRING(16), allowNull: false },
    technique_id: { type: DataTypes.STRING(64), allowNull: false },
    minutes: { type: DataTypes.INTEGER, allowNull: false },
    cultivation_gain: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
    context_data: { type: DataTypes.TEXT, allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, tableOptions)
  await queryInterface.addIndex('cultivation_records', ['character_id', 'created_at'])

  await queryInterface.createTable('breakthrough_instances', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    character_id: characterReference,
    from_realm_id: { type: DataTypes.STRING(64), allowNull: false },
    to_realm_id: { type: DataTypes.STRING(64), allowNull: false },
    seed: { type: DataTypes.STRING(64), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    snapshot_data: { type: DataTypes.TEXT, allowNull: false },
    outcome_data: { type: DataTypes.TEXT, allowNull: true },
    resolved_at: { type: DataTypes.DATE, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, tableOptions)
  await queryInterface.addIndex('breakthrough_instances', ['character_id', 'status'])

  await queryInterface.createTable('retreat_instances', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    character_id: characterReference,
    technique_id: { type: DataTypes.STRING(64), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    started_at: { type: DataTypes.DATE, allowNull: false },
    stopped_at: { type: DataTypes.DATE, allowNull: true },
    settled_cultivation: { type: DataTypes.DECIMAL(65, 0), allowNull: false, defaultValue: '0' },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, tableOptions)
  await queryInterface.addIndex('retreat_instances', ['character_id', 'status'])

  await queryInterface.createTable('quest_instances', {
    id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
    character_id: characterReference,
    quest_id: { type: DataTypes.STRING(64), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    progress_data: { type: DataTypes.TEXT, allowNull: false },
    accepted_at: { type: DataTypes.DATE, allowNull: false },
    completed_at: { type: DataTypes.DATE, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, tableOptions)
  await queryInterface.addIndex('quest_instances', ['character_id', 'quest_id'], { unique: true })

  await queryInterface.createTable('academy_enrollments', {
    character_id: { ...characterReference, primaryKey: true },
    completed_courses_data: { type: DataTypes.TEXT, allowNull: false, defaultValue: '[]' },
    enrolled_at: { type: DataTypes.DATE, allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
  }, tableOptions)
}

async function down(queryInterface: QueryInterface): Promise<void> {
  for (const table of [
    'academy_enrollments', 'quest_instances', 'retreat_instances', 'breakthrough_instances',
    'cultivation_records', 'character_techniques', 'character_cultivations', 'character_profiles',
  ]) {
    await queryInterface.dropTable(table)
  }
}

export const createM2GameplayMigration: Migration = {
  name: '002-create-m2-gameplay',
  up,
  down,
}

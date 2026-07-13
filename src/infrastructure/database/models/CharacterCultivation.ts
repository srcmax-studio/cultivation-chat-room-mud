import { DataTypes, Model, type Sequelize } from 'sequelize'
import type { CultivationPath } from '../../../content/catalog/ContentTypes.js'

export class CharacterCultivation extends Model {
  declare characterId: string
  declare realmId: string
  declare stage: number
  declare cultivation: string
  declare mind: number
  declare body: number
  declare primaryPath: CultivationPath | null
  declare activeTechniqueId: string | null
  declare activeMartialArtId: string | null

  static initialize(sequelize: Sequelize): void {
    CharacterCultivation.init({
      characterId: { type: DataTypes.STRING(36), primaryKey: true, field: 'character_id' },
      realmId: { type: DataTypes.STRING(64), allowNull: false, defaultValue: 'mortal', field: 'realm_id' },
      stage: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      cultivation: { type: DataTypes.DECIMAL(65, 0), allowNull: false, defaultValue: '0' },
      mind: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
      body: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
      primaryPath: { type: DataTypes.STRING(16), allowNull: true, field: 'primary_path' },
      activeTechniqueId: { type: DataTypes.STRING(64), allowNull: true, field: 'active_technique_id' },
      activeMartialArtId: { type: DataTypes.STRING(64), allowNull: true, field: 'active_martial_art_id' },
    }, { sequelize, tableName: 'character_cultivations', underscored: true })
  }
}

import { DataTypes, Model, type Sequelize } from 'sequelize'

export class Character extends Model {
  declare id: string
  declare accountId: string
  declare publicId: string
  declare name: string
  declare energy: number
  declare knowledge: string
  declare rank: number
  declare inventoryData: string
  declare dailyRewardClaimedOn: string | null
  declare lastWorkedAt: Date | null
  declare createdAt: Date
  declare updatedAt: Date

  static initialize(sequelize: Sequelize): void {
    Character.init({
      id: {
        type: DataTypes.STRING(36),
        primaryKey: true,
        defaultValue: DataTypes.UUIDV4,
      },
      accountId: {
        type: DataTypes.STRING(36),
        allowNull: false,
        unique: true,
        field: 'account_id',
      },
      publicId: {
        type: DataTypes.STRING(16),
        allowNull: false,
        unique: true,
        field: 'public_id',
      },
      name: {
        type: DataTypes.STRING(64),
        allowNull: false,
      },
      energy: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 200,
      },
      knowledge: {
        type: DataTypes.DECIMAL(65, 0),
        allowNull: false,
        defaultValue: '0',
      },
      rank: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      inventoryData: {
        type: DataTypes.TEXT('long'),
        allowNull: false,
        defaultValue: '{"version":1,"stacks":[]}',
        field: 'inventory_data',
      },
      dailyRewardClaimedOn: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'daily_reward_claimed_on',
      },
      lastWorkedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'last_worked_at',
      },
    }, {
      sequelize,
      tableName: 'characters',
      underscored: true,
      indexes: [{ fields: ['name'] }],
    })
  }
}

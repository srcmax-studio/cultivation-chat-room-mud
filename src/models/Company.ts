import { BelongsToGetAssociationMixin, BelongsToSetAssociationMixin, DataTypes, Model } from 'sequelize'
import { ORMService } from '../ORMService.js'
import { User } from './User.js'
import Util from '../util/Util.js'

export class Company extends Model {
  declare name: string;
  declare balance: bigint;
  declare totalInvestment: bigint;
  /**
   * Income per minute(每秒收入)
   */
  declare ipm: bigint;
  declare claimCap: number;
  declare lastClaimedAt: Date | string;
  declare listed: number;

  // Departments Levels
  declare research: number;
  declare marketing: number;
  declare administration: number;

  declare ceoIncome: bigint;

  static onInit() {
    const sequelize = ORMService.getInstance();

    Company.init({
      name: {
        type: DataTypes.STRING,
        unique: true
      },
      balance: {
        type: DataTypes.TEXT('long'),
        defaultValue: '100',
        get() {
          return BigInt(this.getDataValue('balance'));
        }
      },
      totalInvestment: {
        type: DataTypes.TEXT('long'),
        defaultValue: '0',
        get() {
          return BigInt(this.getDataValue('totalInvestment'));
        }
      },
      ipm: {
        type: DataTypes.TEXT('long'),
        defaultValue: '0',
        get() {
          return BigInt(this.getDataValue('ipm'));
        }
      },
      claimCap: {
        type: DataTypes.INTEGER,
        defaultValue: 10
      },
      lastClaimedAt: {
        type: DataTypes.DATE,
        defaultValue: new Date()
      },
      listed: {
        type: DataTypes.INTEGER,
        defaultValue: 0
      },
      research: {
        type: DataTypes.INTEGER,
        defaultValue: 0
      },
      marketing: {
        type: DataTypes.INTEGER,
        defaultValue: 0
      },
      administration: {
        type: DataTypes.INTEGER,
        defaultValue: 0
      },
      ceoIncome: {
        type: DataTypes.TEXT('long'),
        defaultValue: '0',
        get() {
          return BigInt(this.getDataValue('ceoIncome'));
        }
      }
    }, {
      sequelize,
      modelName: 'Company'
    })

    User.hasOne(Company, { foreignKey: 'ownerId' });
    Company.belongsTo(User, { as: 'owner' });
  }

  declare getOwner: BelongsToGetAssociationMixin<User>;
  declare setOwner: BelongsToSetAssociationMixin<User, Number>;

  minutesSinceLastClaimed(): number {
    const minutes = Util.getMinutesPassed(new Date(this.lastClaimedAt));
    return minutes > this.claimCap ? this.claimCap : minutes;
  }

  listedOn(): string {
    switch (this.listed) {
      case 1:
        return 'NASDAQ';
      case 2:
        return 'STAR';
      case 3:
        return 'SSE';
    }
    return '';
  }
}

import {
  BelongsToGetAssociationMixin,
  BelongsToSetAssociationMixin,
  DataTypes,
  HasOneGetAssociationMixin,
  Model
} from "sequelize";
import { Inventory } from '../inventory/Inventory.js'
import { ORMService } from '../ORMService.js'
import Configurations from '../../resources/Configurations.js'
import Util from '../util/Util.js'
import { RankSet } from '../util/game/RankSet.js'
import type { Company } from './Company.js'
import { LargeCalc } from '../util/LargeCalc.js'
import { EducationPhases } from '../util/game/EducationPhases.js'

export class User extends Model {
  declare id: string;

  // Currencies
  declare gold: bigint;
  declare diamond: bigint;
  declare crystal: bigint;
  declare energy: number;

  // Identities
  declare isAdmin: boolean;
  declare isCultivator: boolean;
  declare premiumRank: number;
  declare donated: number;

  // Timestamps
  declare lastWorkedAt: string | Date;
  declare lastStudiedAt: string | Date;
  declare lastMatchmakedAt: string | Date;
  declare dailyRewardClaimedOn: string | Date;

  declare inventory: Inventory;

  // RobABank
  declare robABankStartedAt: string | Date | null;
  declare robABankBet: bigint | null;
  declare bannedUntil: string | Date | null;

  // Education
  declare knowledge: bigint;
  declare educationPhase: number;
  declare educationTerm: number;

  // Others
  declare rank: number;

  static onInit() {
    const sequelize = ORMService.getInstance();

    User.init({
      id: {
        type: DataTypes.STRING,
        allowNull: false,
        primaryKey: true
      },
      gold: {
        type: DataTypes.TEXT("long"),
        defaultValue: '0',
        get() {
          return BigInt(this.getDataValue('gold'));
        }
      },
      diamond: {
        type: DataTypes.TEXT("long"),
        defaultValue: '0',
        get() {
          return BigInt(this.getDataValue('diamond'));
        }
      },
      knowledge: {
        type: DataTypes.TEXT("long"),
        defaultValue: '0',
        get() {
          return BigInt(this.getDataValue('knowledge'));
        }
      },
      crystal: {
        type: DataTypes.TEXT("long"),
        defaultValue: '0',
        get() {
          return BigInt(this.getDataValue('crystal'));
        }
      },
      energy: {
        type: DataTypes.INTEGER,
        defaultValue: 200
      },
      dailyRewardClaimedOn: {
        type: DataTypes.DATEONLY,
        allowNull: true
      },
      lastWorkedAt: {
        type: DataTypes.DATE,
        allowNull: true
      },
      lastStudiedAt: {
        type: DataTypes.DATE,
        allowNull: true
      },
      lastMatchmakedAt: {
        type: DataTypes.DATE,
        allowNull: true
      },
      isAdmin: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
      },
      isCultivator: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
      },
      inventory: {
        type: DataTypes.TEXT("long"),
        defaultValue: JSON.stringify(new Inventory()),
        get() {
          const inventory = Object.setPrototypeOf(JSON.parse(this.getDataValue('inventory')), Inventory.prototype);
          return inventory.deserialize();
        },
        set(value: Inventory) {
          this.setDataValue('inventory', JSON.stringify(value.serialize()));
        }
      },
      rank: {
        type: DataTypes.INTEGER,
        defaultValue: 0
      },
      robABankStartedAt: {
        type: DataTypes.DATE,
        allowNull: true
      },
      robABankBet: {
        type: DataTypes.TEXT("long"),
        allowNull: true,
        get() {
          return BigInt(this.getDataValue('robABankBet'));
        }
      },
      bannedUntil: {
        type: DataTypes.DATE,
        allowNull: true
      },
      premiumRank: {
        type: DataTypes.INTEGER,
        defaultValue: 0
      },
      donated: {
        type: DataTypes.FLOAT(20, 2),
        defaultValue: 0.00
      },

      // Education
      educationPhase: {
        type: DataTypes.INTEGER,
        defaultValue: 0
      },
      educationTerm: {
        type: DataTypes.INTEGER,
        defaultValue: 0
      }
    }, {
      sequelize,
      modelName: 'User'
    });

    User.belongsTo(User, { as: 'partner' });
  }

  declare getPartner: BelongsToGetAssociationMixin<User>;
  declare setPartner: BelongsToSetAssociationMixin<User, number>;

  declare getCompany: HasOneGetAssociationMixin<Company>;

  minutesSinceLastWorked(): number {
    return Util.getMinutesPassed(new Date(this.lastWorkedAt));
  }

  minutesSinceLastMatchmaked(): number {
    return Util.getMinutesPassed(new Date(this.lastMatchmakedAt));
  }

  minutesSinceLastStudied(): number {
    return Util.getMinutesPassed(new Date(this.lastStudiedAt));
  }


  canWork(): boolean {
    return this.minutesSinceLastWorked() >= Configurations.WORK_WAIT_MINUTES;
  }

  getRankText(): string | undefined {
    if (this.rank < 1) {
      this.rank = 1;
    }
    if (this.rank > RankSet.ranks.length) {
      this.rank = RankSet.ranks.length;
    }
    return RankSet.ranks[this.rank - 1];
  }

  getGoldMultiplier(): number {
    return this.premiumRank === 2 ? 1.5 : (this.premiumRank === 1 ? 1.2 : 1);
  }

  getDiamondMultiplier(): number {
    return this.premiumRank === 2 ? 1.3 : (this.premiumRank === 1 ? 1.1 : 1);
  }

  applyGoldMultiplier(value: bigint): bigint {
    return LargeCalc.multiply(value, this.getGoldMultiplier());
  }

  applyDiamondMultiplier(value: bigint): bigint {
    return LargeCalc.multiply(value, this.getDiamondMultiplier());
  }

  getEducationPhase() {
    return EducationPhases.get(this.educationPhase);
  }

  getEducationPhaseName(): string {
    const phase = this.getEducationPhase();
    return phase ? phase.phase : '未入学';
  }

  getEducationLevelText(): string {
    const phase = this.getEducationPhase();
    return phase ? phase.levels[this.educationTerm] : '';
  }
}

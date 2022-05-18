import { BelongsToGetAssociationMixin, DataTypes, Model } from 'sequelize'
import { ORMService } from '../ORMService.js'
import { User } from './User.js'
import { Query } from '../util/Query.js'

export class GoldTransaction extends Model {
  declare amount: number;
  declare createdAt: Date | string;

  static onInit() {
    const sequelize = ORMService.getInstance();

    GoldTransaction.init({
      amount: {
        type: DataTypes.INTEGER
      }
    }, {
      sequelize,
      modelName: 'GoldTransactions'
    })

    GoldTransaction.belongsTo(User, { as: 'sender' });
    GoldTransaction.belongsTo(User, { as: 'receiver' });
  }

  static async sumSentToday(user: User) {
    return await GoldTransaction.sum('amount', {
      where: {
        senderId: user.id,
        createdAt: Query.today()
      }
    });
  }

  static async sumReceivedToday(user: User) {
    return await GoldTransaction.sum('amount', {
      where: {
        receiverId: user.id,
        createdAt: Query.today()
      }
    });
  }

  declare getSender: BelongsToGetAssociationMixin<User>;
  declare getReceiver: BelongsToGetAssociationMixin<User>;
}

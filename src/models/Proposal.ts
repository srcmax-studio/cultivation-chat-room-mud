import { BelongsToGetAssociationMixin, Model } from 'sequelize'
import { User } from './User.js'
import { ORMService } from '../ORMService.js'

export class Proposal extends Model {
  static onInit() {
    const sequelize = ORMService.getInstance();

    Proposal.init({}, {
      sequelize,
      modelName: 'Proposal'
    })

    Proposal.belongsTo(User, { as: 'proposer' });
    Proposal.belongsTo(User, { as: 'proposee' });
  }

  declare getProposer: BelongsToGetAssociationMixin<User>;
  declare getProposee: BelongsToGetAssociationMixin<User>;
}

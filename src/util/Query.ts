import { Op } from 'sequelize'

export class Query {
  static today(): any {
    return {
      [Op.gt]: new Date().setHours(0, 0, 0, 0),
      [Op.lt]: new Date()
    }
  }
}

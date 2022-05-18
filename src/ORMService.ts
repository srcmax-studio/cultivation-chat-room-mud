import { Sequelize } from "sequelize";

export class ORMService {
  private static instance: Sequelize;

  static init() {
    this.instance = new Sequelize({
      dialect: 'mariadb',
      database: 'cultivation_chat_room',
      username: 'root',
      password: 'root',
      logging: false,
      dialectOptions: {
        autoJsonMap: false,
      }
    });
  }

  static getInstance(): Sequelize {
    return this.instance
  }

  static async syncModels(alter = false): Promise<void> {
    await this.getInstance().sync({ alter: alter });
  }
}

import { Sequelize } from "sequelize";

export class ORMService {
  private static instance: Sequelize;

  static init() {
    // @ts-ignore
    this.instance = new Sequelize({
      dialect: process.env.DB_DIALECT,
      database: process.env.DB_NAME,
      username: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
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

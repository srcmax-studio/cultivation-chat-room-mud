import { QueryTypes, type Sequelize, type Transaction } from "sequelize";

interface DatabaseEpochRow {
  database_epoch_ms: string | number;
}

/** 生产运行态唯一可信时钟；通过 epoch 毫秒避免会话时区或字符串解析回退。 */
export class DatabaseClock {
  constructor(private readonly sequelize: Sequelize) {}

  async now(transaction?: Transaction): Promise<Date> {
    const row = await this.sequelize.query<DatabaseEpochRow>(
      "SELECT CAST(ROUND(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3)) * 1000) AS UNSIGNED) AS database_epoch_ms",
      { type: QueryTypes.SELECT, plain: true, transaction },
    );
    const epoch = Number(row?.database_epoch_ms);
    if (!Number.isSafeInteger(epoch) || epoch <= 0) {
      throw new Error("数据库未返回有效的 epoch 毫秒时间。");
    }
    return new Date(epoch);
  }
}

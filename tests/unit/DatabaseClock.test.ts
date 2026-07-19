import { describe, expect, it, vi } from "vitest";
import type { Sequelize } from "sequelize";
import { DatabaseClock } from "../../src/infrastructure/database/DatabaseClock.js";

describe("DatabaseClock", () => {
  it("只接受数据库 epoch 毫秒并原样构造 UTC 时刻", async () => {
    const query = vi.fn().mockResolvedValue({ database_epoch_ms: "1784410800123" });
    const clock = new DatabaseClock({ query } as unknown as Sequelize);

    expect((await clock.now()).getTime()).toBe(1_784_410_800_123);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("UNIX_TIMESTAMP"),
      expect.objectContaining({ plain: true }),
    );
  });

  it("数据库未返回有效 epoch 时拒绝使用本机时间回退", async () => {
    for (const value of [undefined, "invalid", "0", String(Number.MAX_SAFE_INTEGER + 1)]) {
      const clock = new DatabaseClock({
        query: vi.fn().mockResolvedValue(value === undefined ? null : { database_epoch_ms: value }),
      } as unknown as Sequelize);
      await expect(clock.now()).rejects.toThrow(/epoch 毫秒/u);
    }
  });
});

import { describe, expect, it } from "vitest";
import { resolveQuestPeriod } from "../../src/domain/quest/QuestPeriodPolicy.js";
import type { SeasonDefinition } from "../../src/content/catalog/ContentTypes.js";

const season: SeasonDefinition = {
  id: "v15_celestial_ladder",
  name: "巡天问衡",
  current: true,
  startingPoints: 1200,
  winPoints: 30,
  lossPoints: 22,
  startsAt: "2026-07-18T00:00:00.000Z",
  endsAt: "2027-01-18T00:00:00.000Z",
  questIds: ["weekly", "seasonal"],
  description: "测试赛季",
};

describe("QuestPeriodPolicy", () => {
  it("按数据库时间和上海本地零点解析日周期", () => {
    const period = resolveQuestPeriod("daily", {
      period: "DAILY",
      timezone: "Asia/Shanghai",
    }, new Date("2026-07-19T03:00:00.000Z"));

    expect(period).toMatchObject({
      periodKey: "D:2026-07-19",
      period: "DAILY",
      timezone: "Asia/Shanghai",
      seasonId: null,
      active: true,
    });
    expect(period.startsAt.toISOString()).toBe("2026-07-18T16:00:00.000Z");
    expect(period.endsAt.toISOString()).toBe("2026-07-19T16:00:00.000Z");
    expect(period.seed).toMatch(/^[a-f0-9]{64}$/u);
  });

  it("日界采用排他截止并在上海零点切换稳定 key", () => {
    const schedule = { period: "DAILY" as const, timezone: "Asia/Shanghai" };
    const before = resolveQuestPeriod(
      "daily",
      schedule,
      new Date("2026-07-18T15:59:59.999Z"),
    );
    const boundary = resolveQuestPeriod(
      "daily",
      schedule,
      new Date("2026-07-18T16:00:00.000Z"),
    );

    expect(before.periodKey).toBe("D:2026-07-18");
    expect(before.endsAt.toISOString()).toBe("2026-07-18T16:00:00.000Z");
    expect(boundary.periodKey).toBe("D:2026-07-19");
    expect(boundary.startsAt.toISOString()).toBe(before.endsAt.toISOString());
    expect(boundary.seed).not.toBe(before.seed);
  });

  it("周周期固定从本地周一开始并把赛季写入稳定 key", () => {
    const period = resolveQuestPeriod("weekly", {
      period: "WEEKLY",
      timezone: "Asia/Shanghai",
      seasonId: season.id,
    }, new Date("2026-07-19T03:00:00.000Z"), season);

    expect(period.periodKey).toBe("W:2026-07-13:v15_celestial_ladder");
    expect(period.startsAt.toISOString()).toBe("2026-07-18T00:00:00.000Z");
    expect(period.endsAt.toISOString()).toBe("2026-07-19T16:00:00.000Z");
    expect(period.active).toBe(true);
  });

  it("周界在上海周一零点切换且不重叠", () => {
    const schedule = { period: "WEEKLY" as const, timezone: "Asia/Shanghai" };
    const before = resolveQuestPeriod(
      "weekly",
      schedule,
      new Date("2026-07-19T15:59:59.999Z"),
    );
    const boundary = resolveQuestPeriod(
      "weekly",
      schedule,
      new Date("2026-07-19T16:00:00.000Z"),
    );

    expect(before.periodKey).toBe("W:2026-07-13");
    expect(before.endsAt.toISOString()).toBe("2026-07-19T16:00:00.000Z");
    expect(boundary.periodKey).toBe("W:2026-07-20");
    expect(boundary.startsAt.toISOString()).toBe(before.endsAt.toISOString());
    expect(boundary.seed).not.toBe(before.seed);
  });

  it("赛季周期 key 不包含运行态 revision 并直接冻结赛季边界", () => {
    const period = resolveQuestPeriod("seasonal", {
      period: "SEASONAL",
      timezone: "Asia/Shanghai",
      seasonId: season.id,
    }, new Date("2026-07-19T03:00:00.000Z"), season);

    expect(period.periodKey).toBe("S:v15_celestial_ladder");
    expect(period.startsAt.toISOString()).toBe(season.startsAt);
    expect(period.endsAt.toISOString()).toBe(season.endsAt);
    expect(period.active).toBe(true);
  });

  it("使用 IANA 时区规则处理夏令时日周期", () => {
    const period = resolveQuestPeriod("dst", {
      period: "DAILY",
      timezone: "America/New_York",
    }, new Date("2025-03-09T12:00:00.000Z"));

    expect(period.startsAt.toISOString()).toBe("2025-03-09T05:00:00.000Z");
    expect(period.endsAt.toISOString()).toBe("2025-03-10T04:00:00.000Z");
    expect(period.endsAt.getTime() - period.startsAt.getTime()).toBe(23 * 60 * 60 * 1000);
  });

  it("拒绝缺少赛季或无效数据库时间", () => {
    expect(() => resolveQuestPeriod("seasonal", {
      period: "SEASONAL",
      timezone: "Asia/Shanghai",
      seasonId: season.id,
    }, new Date("2026-07-19T03:00:00.000Z"))).toThrow(/赛季.*不存在/u);
    expect(() => resolveQuestPeriod("daily", {
      period: "DAILY",
      timezone: "Asia/Shanghai",
    }, new Date("invalid"))).toThrow(/数据库时间无效/u);
  });
});

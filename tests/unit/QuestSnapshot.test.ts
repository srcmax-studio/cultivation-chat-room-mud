import { describe, expect, it } from "vitest";
import {
  parseQuestDefinitionSnapshot,
  parseQuestSubmissionResult,
  serializeQuestDefinitionSnapshot,
  serializeQuestSubmissionResult,
} from "../../src/domain/quest/QuestSnapshot.js";
import type { QuestDefinition } from "../../src/content/catalog/ContentTypes.js";

const definition: QuestDefinition = {
  id: "daily_test",
  title: "每日复核",
  category: "DAILY",
  description: "冻结定义",
  startRoom: "square",
  schedule: { period: "DAILY", timezone: "Asia/Shanghai" },
  steps: [{ id: "visit", type: "VISIT", target: "square", amount: 1, text: "抵达广场。" }],
  rewards: { mundane: "10", items: [{ itemId: "token", quantity: 1 }] },
};
const rewardItems = [{
  id: "token",
  name: "令牌",
  unit: "枚",
  price: "0",
  description: "任务奖励",
  effect: { type: "NONE" as const },
  category: "MATERIAL" as const,
}];

describe("QuestSnapshot", () => {
  it("往返冻结任务定义且不与运行时对象共享引用", () => {
    const raw = serializeQuestDefinitionSnapshot(definition, rewardItems);
    const restored = parseQuestDefinitionSnapshot(raw);
    restored.definition.steps[0]!.text = "已变更";
    restored.rewardItems[0]!.name = "已变更";

    expect(JSON.parse(raw).definition.steps[0].text).toBe("抵达广场。");
    expect(JSON.parse(raw).rewardItems[0].name).toBe("令牌");
    expect(definition.steps[0]!.text).toBe("抵达广场。");
  });

  it("拒绝损坏或未知版本的定义快照", () => {
    expect(() => parseQuestDefinitionSnapshot("{"))
      .toThrow(/不是有效 JSON/u);
    expect(() => parseQuestDefinitionSnapshot(JSON.stringify({
      version: 2,
      definition,
      rewardItems,
    }))).toThrow(/结构或版本无效/u);
    expect(() => parseQuestDefinitionSnapshot(JSON.stringify({
      version: 1,
      definition: { ...definition, steps: [] },
      rewardItems,
    }))).toThrow(/结构或版本无效/u);
    expect(() => parseQuestDefinitionSnapshot(JSON.stringify({
      version: 1,
      definition: { ...definition, rewards: { mundane: "-1" } },
      rewardItems: [],
    }))).toThrow(/结构或版本无效/u);
    expect(() => parseQuestDefinitionSnapshot(JSON.stringify({
      version: 1,
      definition,
      rewardItems: [],
    }))).toThrow(/缺少或重复奖励物品/u);
  });

  it("提交结果支持断线后的原文重放并拒绝损坏数据", () => {
    const raw = serializeQuestSubmissionResult({
      version: 1,
      questId: definition.id,
      instanceId: "instance-1",
      message: "奖励已发放。",
      submittedAt: "2026-07-19T03:00:00.000Z",
      ledgerTransactionIds: ["ledger-1"],
    });
    expect(parseQuestSubmissionResult(raw)).toMatchObject({
      message: "奖励已发放。",
      ledgerTransactionIds: ["ledger-1"],
    });
    expect(() => parseQuestSubmissionResult("{}"))
      .toThrow(/结构或版本无效/u);
  });
});

import { describe, expect, it } from "vitest";
import type {
  EnemyDefinition,
  ExpeditionDefinition,
  ItemDefinitionData,
  MartialArtDefinition,
} from "../../src/content/catalog/ContentTypes.js";
import {
  createExpeditionSnapshot,
  parseExpeditionSnapshot,
} from "../../src/domain/expedition/ExpeditionSnapshot.js";

const definition: ExpeditionDefinition = {
  id: "snapshot_trial",
  name: "快照试炼",
  entryRoomId: "trial_gate",
  realmRequired: "mortal",
  durationMinutes: 30,
  description: "验证秘境运行定义完整冻结。",
  stages: [
    {
      id: "first",
      name: "初境",
      unlockMinute: 0,
      extractionFailureBps: 2_500,
      enemyId: "snapshot_enemy",
      rewards: [
        { itemId: "snapshot_reward", quantity: 2, chance: 1 },
        { itemId: "snapshot_reward", quantity: 1, chance: 0.5 },
      ],
      description: "第一阶段。",
    },
  ],
};

const enemy: EnemyDefinition = {
  id: "snapshot_enemy",
  name: "快照敌人",
  realmId: "mortal",
  maxHealth: 100,
  attack: 10,
  spiritualPower: 8,
  defense: 5,
  speed: 4,
  martialArtId: "snapshot_art",
  description: "用于测试。",
};

const martialArt: MartialArtDefinition = {
  id: "snapshot_art",
  name: "定影拳",
  path: "BODY",
  realmRequired: "mortal",
  energyCost: 3,
  power: 9,
  description: "用于测试。",
};

const rewardItem: ItemDefinitionData = {
  id: "snapshot_reward",
  name: "定影石",
  unit: "枚",
  price: "10",
  description: "用于测试。",
  effect: { type: "NONE" },
};

function catalog() {
  return {
    findEnemy: (id: string) => id === enemy.id ? enemy : undefined,
    findMartialArt: (id: string) => id === martialArt.id ? martialArt : undefined,
    findItem: (id: string) => id === rewardItem.id ? rewardItem : undefined,
  };
}

describe("ExpeditionSnapshot", () => {
  it("完整冻结引用定义、去重并与 Catalog 后续修改隔离", () => {
    const snapshot = createExpeditionSnapshot(definition, catalog());
    expect(snapshot).toMatchObject({
      version: 1,
      definition: { id: definition.id },
      enemies: [{ id: enemy.id }],
      martialArts: [{ id: martialArt.id }],
      rewardItems: [{ id: rewardItem.id }],
    });
    expect(snapshot.rewardItems).toHaveLength(1);

    try {
      enemy.attack = 999;
      martialArt.name = "已热更新武技";
      rewardItem.name = "已热更新奖励";
      expect(snapshot.enemies[0]!.attack).toBe(10);
      expect(snapshot.martialArts[0]!.name).toBe("定影拳");
      expect(snapshot.rewardItems[0]!.name).toBe("定影石");
    } finally {
      enemy.attack = 10;
      martialArt.name = "定影拳";
      rewardItem.name = "定影石";
    }
  });

  it("深度拒绝非法概率、缺失引用和损坏数组", () => {
    const snapshot = createExpeditionSnapshot(definition, catalog());
    const invalidBps = structuredClone(snapshot);
    invalidBps.definition.stages[0]!.extractionFailureBps = 10_001;
    expect(() => parseExpeditionSnapshot(
      JSON.stringify(invalidBps),
      definition.id,
    )).toThrow(/0\.\.10000/u);

    const missingEnemy = structuredClone(snapshot);
    missingEnemy.enemies = [];
    expect(() => parseExpeditionSnapshot(
      JSON.stringify(missingEnemy),
      definition.id,
    )).toThrow(/缺少敌人/u);

    expect(() => parseExpeditionSnapshot(
      JSON.stringify({ ...snapshot, rewardItems: [null] }),
      definition.id,
    )).toThrow(/奖励物品定义无效/u);
  });
});

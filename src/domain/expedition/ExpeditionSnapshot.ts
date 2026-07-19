import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  EnemyDefinition,
  ExpeditionDefinition,
  ExpeditionStageDefinition,
  ItemDefinitionData,
  MartialArtDefinition,
} from "../../content/catalog/ContentTypes.js";
import { resolveExtractionFailureBps } from "./ExpeditionMath.js";

export interface ExpeditionSnapshot {
  version: 1;
  definition: ExpeditionDefinition;
  enemies: EnemyDefinition[];
  martialArts: MartialArtDefinition[];
  rewardItems: ItemDefinitionData[];
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function recordsById(values: unknown[], label: string): Map<string, UnknownRecord> {
  const output = new Map<string, UnknownRecord>();
  for (const value of values) {
    if (!isRecord(value) || !isNonEmptyString(value.id)) {
      throw new Error(`快照${label}定义无效。`);
    }
    if (output.has(value.id)) throw new Error(`快照${label} ID 重复：${value.id}`);
    output.set(value.id, value);
  }
  return output;
}

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

export function createExpeditionSnapshot(
  definition: ExpeditionDefinition,
  catalog: Pick<
    ContentCatalog,
    "findEnemy" | "findItem" | "findMartialArt"
  >,
): ExpeditionSnapshot {
  const enemies = unique(
    definition.stages.flatMap((stage) => stage.enemyId ? [stage.enemyId] : []),
  ).map((enemyId) => {
    const enemy = catalog.findEnemy(enemyId);
    if (!enemy) throw new Error(`秘境敌人不存在：${enemyId}`);
    return structuredClone(enemy);
  });
  const martialArts = unique(
    enemies.flatMap((enemy) => enemy.martialArtId ? [enemy.martialArtId] : []),
  ).map((martialArtId) => {
    const martialArt = catalog.findMartialArt(martialArtId);
    if (!martialArt) throw new Error(`秘境敌人武技不存在：${martialArtId}`);
    return structuredClone(martialArt);
  });
  const rewardItems = unique(
    definition.stages.flatMap((stage) =>
      stage.rewards.map((reward) => reward.itemId),
    ),
  ).map((itemId) => {
    const item = catalog.findItem(itemId);
    if (!item) throw new Error(`秘境奖励物品不存在：${itemId}`);
    return structuredClone(item);
  });
  return validateExpeditionSnapshot({
    version: 1,
    definition: structuredClone(definition),
    enemies,
    martialArts,
    rewardItems,
  }, definition.id);
}

export function parseExpeditionSnapshot(
  serialized: string,
  definitionId: string,
): ExpeditionSnapshot {
  return validateExpeditionSnapshot(JSON.parse(serialized), definitionId);
}

export function validateExpeditionSnapshot(
  raw: unknown,
  definitionId: string,
): ExpeditionSnapshot {
  if (!isRecord(raw)) throw new Error("快照必须是对象。");
  const definition = raw.definition;
  if (
    raw.version !== 1 ||
    !isRecord(definition) ||
    definition.id !== definitionId ||
    !isNonEmptyString(definition.name) ||
    !isNonEmptyString(definition.entryRoomId) ||
    !isNonEmptyString(definition.realmRequired) ||
    !isSafeInteger(definition.durationMinutes) ||
    definition.durationMinutes < 1 ||
    typeof definition.description !== "string" ||
    !Array.isArray(definition.stages) ||
    definition.stages.length === 0 ||
    !Array.isArray(raw.enemies) ||
    !Array.isArray(raw.martialArts) ||
    !Array.isArray(raw.rewardItems)
  ) throw new Error("快照头或秘境定义无效。");

  const enemies = recordsById(raw.enemies, "敌人");
  const martialArts = recordsById(raw.martialArts, "武技");
  const rewardItems = recordsById(raw.rewardItems, "奖励物品");
  const stageIds = new Set<string>();
  for (const stage of definition.stages) {
    if (
      !isRecord(stage) ||
      !isNonEmptyString(stage.id) ||
      !isNonEmptyString(stage.name) ||
      !isSafeInteger(stage.unlockMinute) ||
      stage.unlockMinute < 0 ||
      !Array.isArray(stage.rewards) ||
      typeof stage.description !== "string"
    ) throw new Error("快照阶段无效。");
    if (stageIds.has(stage.id)) throw new Error(`快照阶段 ID 重复：${stage.id}`);
    stageIds.add(stage.id);
    resolveExtractionFailureBps(stage as Pick<
      ExpeditionStageDefinition,
      "danger" | "extractionFailureBps"
    >);
    if (stage.enemyId !== undefined && !isNonEmptyString(stage.enemyId)) {
      throw new Error(`快照阶段敌人引用无效：${stage.id}`);
    }
    if (isNonEmptyString(stage.enemyId)) {
      const enemy = enemies.get(stage.enemyId);
      if (!enemy) throw new Error(`快照缺少敌人：${stage.enemyId}`);
      if (
        !isNonEmptyString(enemy.name) ||
        !isNonEmptyString(enemy.realmId) ||
        typeof enemy.description !== "string" ||
        ![
          enemy.maxHealth,
          enemy.attack,
          enemy.spiritualPower,
          enemy.defense,
          enemy.speed,
        ].every(isFiniteNumber)
      ) throw new Error(`快照敌人数值无效：${enemy.id}`);
      if (
        enemy.martialArtId !== undefined &&
        !isNonEmptyString(enemy.martialArtId)
      ) throw new Error(`快照敌人武技引用无效：${enemy.id}`);
      if (isNonEmptyString(enemy.martialArtId)) {
        const martialArt = martialArts.get(enemy.martialArtId);
        if (!martialArt) {
          throw new Error(`快照缺少敌人武技：${enemy.martialArtId}`);
        }
        if (
          !isNonEmptyString(martialArt.name) ||
          !isFiniteNumber(martialArt.energyCost) ||
          martialArt.energyCost < 0 ||
          !isFiniteNumber(martialArt.power)
        ) {
          throw new Error(`快照敌人武技无效：${enemy.martialArtId}`);
        }
      }
    }
    for (const reward of stage.rewards) {
      if (!isRecord(reward) || !isNonEmptyString(reward.itemId)) {
        throw new Error(`快照奖励无效：${stage.id}`);
      }
      const item = rewardItems.get(reward.itemId);
      if (
        !item ||
        !isNonEmptyString(item.name) ||
        !isNonEmptyString(item.unit) ||
        typeof item.price !== "string" ||
        typeof item.description !== "string" ||
        !isRecord(item.effect) ||
        !isSafeInteger(reward.quantity) ||
        reward.quantity < 1 ||
        !isFiniteNumber(reward.chance) ||
        reward.chance < 0 ||
        reward.chance > 1
      ) throw new Error(`快照奖励无效：${reward.itemId}`);
      if (
        item.stackLimit !== undefined &&
        (!isSafeInteger(item.stackLimit) || item.stackLimit < 1)
      ) {
        throw new Error(`快照奖励物品堆叠上限无效：${reward.itemId}`);
      }
    }
  }
  for (const enemy of enemies.values()) {
    if (
      enemy.martialArtId !== undefined &&
      isNonEmptyString(enemy.martialArtId) &&
      !martialArts.has(enemy.martialArtId)
    ) {
      throw new Error(`快照缺少敌人武技：${enemy.martialArtId}`);
    }
  }
  return raw as unknown as ExpeditionSnapshot;
}

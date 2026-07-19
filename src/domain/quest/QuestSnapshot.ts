import type {
  ItemDefinitionData,
  QuestDefinition,
} from "../../content/catalog/ContentTypes.js";

export class QuestSnapshotError extends Error {}

export interface QuestSubmissionResultSnapshot {
  version: 1;
  questId: string;
  instanceId: string;
  message: string;
  submittedAt: string;
  ledgerTransactionIds: string[];
}

export interface QuestDefinitionSnapshot {
  definition: QuestDefinition;
  rewardItems: ItemDefinitionData[];
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function unsigned(value: unknown): value is string {
  return typeof value === "string" && /^\d+$/u.test(value);
}

function validQuest(value: unknown): value is QuestDefinition {
  const quest = record(value);
  if (
    !quest ||
    !nonEmpty(quest.id) ||
    !nonEmpty(quest.title) ||
    !nonEmpty(quest.description) ||
    ![
      "NORMAL", "LONG", "BRANCH", "GROUP", "SECT", "PRODUCTION",
      "DAILY", "WEEKLY", "WORLD",
    ].includes(String(quest.category)) ||
    (quest.startRoom !== undefined && !nonEmpty(quest.startRoom)) ||
    !Array.isArray(quest.steps) ||
    quest.steps.length === 0
  ) return false;

  const schedule = quest.schedule === undefined ? undefined : record(quest.schedule);
  if (schedule && (
    !["DAILY", "WEEKLY", "SEASONAL"].includes(String(schedule.period)) ||
    !nonEmpty(schedule.timezone) ||
    (schedule.seasonId !== undefined && !nonEmpty(schedule.seasonId))
  )) return false;
  if (quest.schedule !== undefined && !schedule) return false;

  const stepIds = new Set<string>();
  for (const candidate of quest.steps) {
    const step = record(candidate);
    if (
      !step ||
      !nonEmpty(step.id) ||
      stepIds.has(step.id) ||
      !["VISIT", "TALK", "PRACTICE", "MEDITATE", "INTERACT", "CRAFT", "COMBAT", "CHOOSE", "EVENT"].includes(String(step.type)) ||
      (step.target !== undefined && !nonEmpty(step.target)) ||
      !Number.isSafeInteger(step.amount) ||
      Number(step.amount) < 1 ||
      !nonEmpty(step.text)
    ) return false;
    stepIds.add(step.id);
  }
  const rewards = record(quest.rewards);
  if (!rewards) return false;
  for (const field of ["mundane", "spiritStone", "cultivation"] as const) {
    if (rewards[field] !== undefined && !unsigned(rewards[field])) return false;
  }
  if (rewards.items !== undefined && (
    !Array.isArray(rewards.items) ||
    rewards.items.some(candidate => {
      const item = record(candidate);
      return !item || !nonEmpty(item.itemId) ||
        !Number.isSafeInteger(item.quantity) || Number(item.quantity) < 1;
    })
  )) return false;
  return true;
}

function validRewardItem(value: unknown): value is ItemDefinitionData {
  const item = record(value);
  const effect = record(item?.effect);
  if (
    !item ||
    !nonEmpty(item.id) ||
    !nonEmpty(item.name) ||
    !nonEmpty(item.unit) ||
    !unsigned(item.price) ||
    typeof item.description !== "string" ||
    !effect ||
    !["NONE", "ENERGY", "KNOWLEDGE", "RANK"].includes(String(effect.type)) ||
    (item.unique !== undefined && typeof item.unique !== "boolean") ||
    (item.stackLimit !== undefined &&
      (!Number.isSafeInteger(item.stackLimit) || Number(item.stackLimit) < 1)) ||
    (item.expiresAfterMinutes !== undefined &&
      (!Number.isSafeInteger(item.expiresAfterMinutes) || Number(item.expiresAfterMinutes) < 1))
  ) return false;
  if (effect.type === "KNOWLEDGE") return unsigned(effect.amount);
  if (["ENERGY", "RANK"].includes(String(effect.type))) {
    return Number.isSafeInteger(effect.amount) && Number(effect.amount) > 0;
  }
  return effect.amount === undefined;
}

export function serializeQuestDefinitionSnapshot(
  quest: QuestDefinition,
  rewardItems: readonly ItemDefinitionData[],
): string {
  return JSON.stringify({
    version: 1,
    definition: structuredClone(quest),
    rewardItems: structuredClone(rewardItems),
  });
}

export function parseQuestDefinitionSnapshot(raw: string): QuestDefinitionSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new QuestSnapshotError("任务定义快照不是有效 JSON。");
  }
  const envelope = record(parsed);
  if (
    envelope?.version !== 1 ||
    !validQuest(envelope.definition) ||
    !Array.isArray(envelope.rewardItems) ||
    !envelope.rewardItems.every(validRewardItem)
  ) {
    throw new QuestSnapshotError("任务定义快照结构或版本无效。");
  }
  const rewardItems = structuredClone(envelope.rewardItems);
  const expectedIds = new Set(
    envelope.definition.rewards.items?.map(reward => reward.itemId) ?? [],
  );
  if (
    rewardItems.length !== expectedIds.size ||
    rewardItems.some(item => !expectedIds.delete(item.id)) ||
    expectedIds.size > 0
  ) {
    throw new QuestSnapshotError("任务定义快照缺少或重复奖励物品定义。");
  }
  return {
    definition: structuredClone(envelope.definition),
    rewardItems,
  };
}

export function serializeQuestSubmissionResult(
  result: QuestSubmissionResultSnapshot,
): string {
  return JSON.stringify(result);
}

export function parseQuestSubmissionResult(raw: string): QuestSubmissionResultSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new QuestSnapshotError("任务提交结果快照不是有效 JSON。");
  }
  const result = record(parsed);
  if (
    result?.version !== 1 ||
    !nonEmpty(result.questId) ||
    !nonEmpty(result.instanceId) ||
    !nonEmpty(result.message) ||
    !nonEmpty(result.submittedAt) ||
    !Number.isFinite(Date.parse(result.submittedAt)) ||
    !Array.isArray(result.ledgerTransactionIds) ||
    !result.ledgerTransactionIds.every(nonEmpty)
  ) {
    throw new QuestSnapshotError("任务提交结果快照结构或版本无效。");
  }
  return structuredClone(result) as unknown as QuestSubmissionResultSnapshot;
}

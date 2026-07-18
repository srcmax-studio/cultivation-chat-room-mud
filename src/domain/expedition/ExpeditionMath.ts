import type { ExpeditionStageDefinition } from "../../content/catalog/ContentTypes.js";

export const PROBABILITY_BASIS_POINTS = 10_000;

export function resolveExtractionFailureBps(
  stage: Pick<ExpeditionStageDefinition, "danger" | "extractionFailureBps">,
): number {
  if (stage.extractionFailureBps !== undefined) {
    if (
      !Number.isSafeInteger(stage.extractionFailureBps) ||
      stage.extractionFailureBps < 0 ||
      stage.extractionFailureBps > PROBABILITY_BASIS_POINTS
    ) {
      throw new RangeError("秘境撤离失败率基点必须位于 0..10000。");
    }
    return stage.extractionFailureBps;
  }
  if (
    stage.danger === undefined ||
    !Number.isFinite(stage.danger) ||
    stage.danger < 0
  ) {
    throw new RangeError("旧版秘境 danger 必须是非负有限数。");
  }
  // 只用于 v1.5 历史实例：0..1 保留旧概率，旧的 3..15 保留“必败”行为。
  return Math.round(
    Math.min(1, stage.danger) * PROBABILITY_BASIS_POINTS,
  );
}

export function passesExtractionRisk(
  roll: number,
  failureBps: number,
): boolean {
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) {
    throw new RangeError("固定随机值必须位于 [0,1)。");
  }
  if (
    !Number.isSafeInteger(failureBps) ||
    failureBps < 0 ||
    failureBps > PROBABILITY_BASIS_POINTS
  ) {
    throw new RangeError("撤离失败率基点必须位于 0..10000。");
  }
  return roll >= failureBps / PROBABILITY_BASIS_POINTS;
}

/** 秘境有效窗口统一为 [startedAt, deadlineAt)，截止时刻本身不再开放。 */
export function isExpeditionWindowOpen(now: Date, deadlineAt: Date): boolean {
  const nowMs = now.getTime();
  const deadlineMs = deadlineAt.getTime();
  if (!Number.isFinite(nowMs) || !Number.isFinite(deadlineMs)) {
    throw new RangeError("秘境时间必须是有效日期。");
  }
  return nowMs < deadlineMs;
}

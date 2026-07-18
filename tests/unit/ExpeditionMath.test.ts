import { describe, expect, it } from "vitest";
import {
  isExpeditionWindowOpen,
  passesExtractionRisk,
  resolveExtractionFailureBps,
} from "../../src/domain/expedition/ExpeditionMath.js";

describe("ExpeditionMath", () => {
  it("以显式基点表示撤离失败率并保留旧实例回放", () => {
    expect(resolveExtractionFailureBps({ extractionFailureBps: 0 })).toBe(0);
    expect(resolveExtractionFailureBps({ extractionFailureBps: 7_500 })).toBe(7_500);
    expect(resolveExtractionFailureBps({ extractionFailureBps: 10_000 })).toBe(10_000);
    expect(resolveExtractionFailureBps({ danger: 0.3 })).toBe(3_000);
    expect(resolveExtractionFailureBps({ danger: 3 })).toBe(10_000);
  });

  it("在阈值等号处成功并保证 0% 必成功、100% 必失败", () => {
    expect(passesExtractionRisk(0, 0)).toBe(true);
    expect(passesExtractionRisk(0.2999, 3_000)).toBe(false);
    expect(passesExtractionRisk(0.3, 3_000)).toBe(true);
    expect(passesExtractionRisk(0.999999, 10_000)).toBe(false);
  });

  it("拒绝越界、非整数和非有限概率", () => {
    expect(() => resolveExtractionFailureBps({ extractionFailureBps: -1 })).toThrow(RangeError);
    expect(() => resolveExtractionFailureBps({ extractionFailureBps: 10_001 })).toThrow(RangeError);
    expect(() => resolveExtractionFailureBps({ extractionFailureBps: 0.5 })).toThrow(RangeError);
    expect(() => resolveExtractionFailureBps({ danger: Number.NaN })).toThrow(RangeError);
    expect(() => passesExtractionRisk(1, 0)).toThrow(RangeError);
  });

  it("以左闭右开窗口处理截止时刻等号", () => {
    const deadline = new Date("2026-07-19T12:00:00.000Z");
    expect(isExpeditionWindowOpen(
      new Date("2026-07-19T11:59:59.999Z"),
      deadline,
    )).toBe(true);
    expect(isExpeditionWindowOpen(new Date(deadline), deadline)).toBe(false);
    expect(isExpeditionWindowOpen(
      new Date("2026-07-19T12:00:00.001Z"),
      deadline,
    )).toBe(false);
    expect(() => isExpeditionWindowOpen(new Date(Number.NaN), deadline)).toThrow(
      RangeError,
    );
  });
});

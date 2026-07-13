import { describe, expect, it } from "vitest";
import { ContentLoader } from "../../src/content/catalog/ContentLoader.js";
import { LegacyCompatibilityService } from "../../src/application/compatibility/LegacyCompatibilityService.js";
describe("LegacyCompatibilityService", () => {
  const service = new LegacyCompatibilityService(
    new ContentLoader().load("content"),
  );
  it("通过内容包转换旧币种、物品和教育阶段", () => {
    expect(service.currency("gold")).toBe("MUNDANE");
    expect(service.item("MVPStarCard")).toBe("rank_card");
    expect(service.education(2, 2).courseIds).toEqual([
      "cultivation_safety",
      "spirit_law",
      "field_survival",
    ]);
  });
});

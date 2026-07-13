import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ContentLoader } from "../../src/content/catalog/ContentLoader.js";
import { ContentValidationError } from "../../src/content/catalog/ContentValidationError.js";
import type {
  ContentPackData,
  GameContentData,
} from "../../src/content/catalog/ContentTypes.js";

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

describe("ContentLoader", () => {
  it("加载并索引 M2 内容目录", () => {
    const catalog = new ContentLoader().load("content");
    expect(catalog.rooms).toHaveLength(30);
    expect(catalog.items).toHaveLength(70);
    expect(catalog.martialArts).toHaveLength(15);
    expect(catalog.loadedPacks.map((pack) => pack.id)).toEqual([
      "changning_north",
      "m4_mvp_world",
      "s3_s9_foundation",
    ]);
    expect(catalog.getRoom("market")?.exits).toContainEqual({
      direction: "north",
      target: "north_gate",
    });
    expect(catalog.realms.map((realm) => realm.id)).toEqual([
      "mortal",
      "breath",
      "meridian",
      "foundation",
      "golden_core",
      "nascent_soul",
      "spirit_transformation",
      "void_refining",
    ]);
    expect(catalog.findTechnique("基础纳息法")?.id).toBe("basic_breathing");
    expect(catalog.findQuest("灵网新人登记")?.category).toBe("LONG");
    expect(catalog.findGlossary("灵石")?.id).toBe("spirit_stone_currency");
    expect(
      catalog.findBreakthroughEvent("foundation", "golden_core")?.successText,
    ).toContain("凝丹");
    expect(catalog.findItem("云纹木剑")?.equipment?.bonuses.attack).toBe(8);
  });

  it("已发布道具和装备的描述包含实际效果数值", () => {
    const catalog = new ContentLoader().load("content");
    for (const item of catalog.items) {
      if (item.effect.type !== "NONE") {
        expect(item.description, `${item.id} 未写明消耗效果`).toContain(
          String(item.effect.amount),
        );
      }
      if (item.category === "KEY") {
        expect(item.purchasable, `${item.id} 关键物品不应公开售卖`).toBe(
          false,
        );
      }
      for (const [bonus, value] of Object.entries(
        item.equipment?.bonuses ?? {},
      )) {
        const displayed =
          bonus === "cultivationEfficiencyBps" ? `${value / 100}%` : String(value);
        expect(item.description, `${item.id} 未写明装备属性`).toContain(
          displayed,
        );
      }
    }
  });

  it("可直接导入类型化数据包且拒绝静默覆盖 ID", () => {
    const base = JSON.parse(
      readFileSync("content/game-content.json", "utf8"),
    ) as GameContentData;
    const pack: ContentPackData = {
      schemaVersion: 1,
      packId: "unit_test_pack",
      name: "单元测试内容包",
      items: [
        {
          id: "unit_test_item",
          name: "测试灵果",
          unit: "枚",
          price: "1",
          description: "用于验证直接数据导入。",
          effect: { type: "ENERGY", amount: 1 },
        },
      ],
    };
    const catalog = new ContentLoader().loadData(base, [pack]);
    expect(catalog.findItem("测试灵果")?.id).toBe("unit_test_item");
    expect(() =>
      new ContentLoader().loadData(base, [
        { ...pack, items: [base.items[0]!] },
      ]),
    ).toThrow(/重复定义 ID/u);
    expect(() =>
      new ContentLoader().loadData(base, [
        { ...pack, rooms: "invalid" } as unknown as ContentPackData,
      ]),
    ).toThrow(/rooms 必须是数组/u);
    expect(() =>
      new ContentLoader().loadData(base, [
        {
          ...pack,
          expeditions: [
            {
              id: "invalid_expedition",
              name: "损坏秘境",
              entryRoomId: "city_square",
              realmRequired: "mortal",
              durationMinutes: 10,
              description: "用于验证嵌套结构校验。",
              stages: [{ id: "broken", rewards: "invalid" }],
            },
          ],
        } as unknown as ContentPackData,
      ]),
    ).toThrow(/字段不完整的秘境/u);
  });

  it("拒绝不完整的内容包并返回可读错误", () => {
    const directory = mkdtempSync(join(tmpdir(), "mud-content-"));
    directories.push(directory);
    writeFileSync(
      join(directory, "game-content.json"),
      JSON.stringify({ schemaVersion: 1 }),
    );
    expect(() => new ContentLoader().load(directory)).toThrow(
      ContentValidationError,
    );
  });
});

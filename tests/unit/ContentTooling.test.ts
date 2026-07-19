import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ContentLoader } from "../../src/content/catalog/ContentLoader.js";
import type {
  ContentPackData,
  GameContentData,
} from "../../src/content/catalog/ContentTypes.js";
import { FormalContentSchema } from "../../src/content/catalog/FormalContentSchema.js";
import { ContentTooling } from "../../src/content/tooling/ContentTooling.js";

const v1Pack: ContentPackData = {
  schemaVersion: 1,
  packId: "legacy_fixture",
  name: "旧版夹具",
  recipes: [{
    id: "legacy_recipe",
    name: "旧版配方",
    professionId: "alchemy",
    durationMinutes: 1,
    inputs: [],
    outputs: [{ itemId: "spirit_tea", quantity: 1 }],
    roomTags: ["legacy"],
    description: "测试升级。",
  }],
};

const v2Pack: ContentPackData = {
  $schema: "../schema/content-pack-v2.schema.json",
  schemaVersion: 2,
  packId: "v2_fixture",
  packVersion: "1.0.0",
  gameVersion: ">=1.2.0 <2.0.0",
  name: "二版夹具",
  description: "测试正式 Schema 与工具链。",
  items: [{
    id: "v2_fixture_item",
    name: "二版灵材",
    unit: "份",
    price: "10",
    description: "用于测试的灵材。",
    effect: { type: "NONE" },
    category: "MATERIAL",
  }],
};

describe("Schema v2 content tooling", () => {
  it("正式 draft-2020-12 Schema 接受合法包并拒绝未知字段", () => {
    const schema = new FormalContentSchema();
    expect(schema.validate(v2Pack)).toMatchObject({ valid: true, problems: [] });
    const invalid = schema.validate({ ...v2Pack, executable: "rm -rf /" });
    expect(invalid.valid).toBe(false);
    expect(invalid.problems).toContainEqual(expect.objectContaining({
      keyword: "additionalProperties",
    }));
    const invalidRoom = schema.validate({
      ...v2Pack,
      rooms: [{
        id: "invalid_gate_room",
        areaId: "schema_fixture",
        name: "非法门禁房间",
        description: "验证直接房间同样使用严格门禁结构。",
        aura: 0,
        danger: 0,
        exits: [],
        npcs: [],
        objects: [],
        entryConditions: [{ type: "TIME", value: "DAY", extra: true }],
      }],
    });
    expect(invalidRoom.valid).toBe(false);
    const excessiveConditions = schema.validate({
      ...v2Pack,
      roomExtensions: [{
        roomId: "spirit_office",
        entryConditions: Array.from({ length: 9 }, (_, index) => ({
          type: "QUEST",
          value: `quota_quest_${index}`,
        })),
      }],
    });
    expect(excessiveConditions.problems).toContainEqual(expect.objectContaining({
      keyword: "maxItems",
    }));
  });

  it("兼容 Schema v1、报告废弃字段并可升级为 v2", () => {
    const tooling = new ContentTooling();
    const loader = new ContentLoader();
    expect(loader.packDiagnostics(v1Pack)).toContainEqual(expect.objectContaining({
      code: "SCHEMA_V1_COMPATIBILITY",
    }));
    const upgraded = tooling.upgrade(v1Pack);
    expect(upgraded).toMatchObject({
      schemaVersion: 2,
      packVersion: "1.0.0",
      gameVersion: ">=1.0.0 <2.0.0",
    });
    expect(loader.packDiagnostics(upgraded)).toContainEqual(expect.objectContaining({
      code: "DEPRECATED_RECIPE_ROOM_TAGS",
    }));
    expect(new FormalContentSchema().validate(upgraded).valid).toBe(true);

    const base = loader.readBase("content");
    const installed = loader.readPacks("content");
    const legacyGate: ContentPackData = {
      schemaVersion: 1,
      packId: "legacy_gate_fixture",
      name: "旧版数字门禁夹具",
      roomExtensions: [{
        roomId: "spirit_office",
        entryConditions: [{
          type: "REALM",
          value: 7,
          operator: "GTE",
        } as never, {
          type: "ITEM",
          value: " BAMBOO_DEW ",
          operator: "HAS",
        } as never],
      }],
    };
    expect(tooling.inspect(legacyGate, base, installed).diagnostics)
      .toContainEqual(expect.objectContaining({
        code: "LEGACY_ROOM_ENTRY_CONDITION",
      }));
    expect(tooling.upgrade(legacyGate, base, installed)).toMatchObject({
      schemaVersion: 2,
      roomExtensions: [{
        roomId: "spirit_office",
        entryConditions: [
          { type: "REALM", value: "void_refining" },
          { type: "ITEM", value: "bamboo_dew" },
        ],
      }],
    });
    expect(tooling.diff(
      legacyGate,
      tooling.upgrade(legacyGate, base, installed),
      base,
      installed,
    )).toEqual([]);
  });

  it("生成依赖图、差异、预览和稳定种子", () => {
    const tooling = new ContentTooling();
    const base = JSON.parse(readFileSync("content/game-content.json", "utf8")) as GameContentData;
    const installed = new ContentLoader().readPacks("content");
    const closure = installed.find(pack => pack.packId === "v16_gameplay_closure")!;
    expect(tooling.inspect(closure).definitions.expeditionExtensions).toBe(6);
    const dependent = {
      ...v2Pack,
      packId: "v2_dependent",
      dependencies: [{ packId: "v2_fixture", version: "^1.0.0" }],
      items: [],
    } satisfies ContentPackData;
    const graph = tooling.dependencyGraph([dependent, v2Pack], "1.2.0");
    expect(graph.nodes.map(node => node.packId)).toEqual(["v2_fixture", "v2_dependent"]);
    expect(graph.edges).toContainEqual(expect.objectContaining({ type: "required" }));

    const changed = {
      ...v2Pack,
      items: [
        { ...v2Pack.items![0]!, description: "已调整的灵材。" },
        { ...v2Pack.items![0]!, id: "v2_fixture_item_extra", name: "额外灵材" },
      ],
    };
    expect(tooling.diff(v2Pack, changed)).toContainEqual({
      section: "items",
      added: ["v2_fixture_item_extra"],
      removed: [],
      changed: ["v2_fixture_item"],
    });
    const duplicatedRoomExtension = {
      ...v2Pack,
      roomExtensions: [{
        roomId: "spirit_office",
        entryConditions: [{ type: "REALM" as const, value: "breath" }],
      }, {
        roomId: "spirit_office",
        objects: [{
          id: "diff_fixture_object",
          name: "差异夹具",
          description: "验证相同扩展目标不会被静默覆盖。",
        }],
      }],
    };
    expect(tooling.diff(duplicatedRoomExtension, {
      ...duplicatedRoomExtension,
      roomExtensions: [{
        ...duplicatedRoomExtension.roomExtensions[0],
        entryConditions: [{ type: "REALM", value: "foundation" }],
      }, duplicatedRoomExtension.roomExtensions[1]],
    })).toContainEqual({
      section: "roomExtensions",
      added: [],
      removed: [],
      changed: ["spirit_office"],
    });
    expect(tooling.preview(base, installed, v2Pack, "1.6.0").impact.items.delta).toBe(1);
    const v12 = installed.find(pack => pack.packId === "v12_four_arts")!;
    expect(tooling.preview(base, installed, v12, "1.6.0").impact.items.delta).toBe(0);
    expect(tooling.compatibility(base, installed, v2Pack, "1.6.0").compatible).toBe(true);
    expect(tooling.deterministicSeed("stable", 4)).toEqual(
      tooling.deterministicSeed("stable", 4),
    );
    expect(tooling.deterministicSeed("stable", 4)).not.toEqual(
      tooling.deterministicSeed("different", 4),
    );
  });
});

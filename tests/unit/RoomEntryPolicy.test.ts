import { describe, expect, it } from "vitest";
import { ContentLoader } from "../../src/content/catalog/ContentLoader.js";
import { ContentCatalog } from "../../src/content/catalog/ContentCatalog.js";
import { RoomEntryPolicy } from "../../src/domain/world/RoomEntryPolicy.js";

const catalog = new ContentLoader().load("content");
const policy = new RoomEntryPolicy();

describe("RoomEntryPolicy", () => {
  it("按角色里程碑计算门禁失败和完整地图可达性", () => {
    const early = policy.reachable(catalog, {
      realmId: "breath",
      itemIds: new Set(),
      completedQuestIds: new Set(),
    });
    expect(early.reachable.has("artisan_crossroads")).toBe(false);
    expect(early.reachable.has("law_fragment_court")).toBe(false);
    expect(early.blockers.get("artisan_crossroads")?.map(row => row.code))
      .toEqual(["ROOM_REALM_REQUIRED", "ROOM_QUEST_REQUIRED"]);

    const allConditions = catalog.rooms.flatMap(
      room => room.entryConditions ?? [],
    );
    const complete = policy.reachable(catalog, {
      realmId: "true_immortal",
      itemIds: new Set(allConditions
        .filter(condition => condition.type === "ITEM")
        .map(condition => condition.value)),
      completedQuestIds: new Set(allConditions
        .filter(condition => condition.type === "QUEST")
        .map(condition => condition.value)),
    });
    expect(complete.reachable.size).toBe(catalog.rooms.length);
    expect(complete.blockers.size).toBe(0);
  });

  it("并行门禁会为同一不可达深区保留全部相关阻断原因", () => {
    const rooms = [
      {
        id: "parallel_start",
        areaId: "parallel_fixture",
        name: "并行起点",
        description: "两条门禁路径的共同起点。",
        aura: 0,
        danger: 0,
        exits: [
          { direction: "east", target: "parallel_gate_a" },
          { direction: "north", target: "parallel_gate_b" },
        ],
        npcs: [],
        objects: [],
      },
      ...["a", "b"].map((suffix, index) => ({
        id: `parallel_gate_${suffix}`,
        areaId: "parallel_fixture",
        name: `并行门禁 ${suffix}`,
        description: "两条替代路径之一。",
        aura: 0,
        danger: 0,
        exits: [
          { direction: index === 0 ? "west" : "south", target: "parallel_start" },
          { direction: "east", target: "parallel_deep" },
        ],
        npcs: [],
        objects: [],
        entryConditions: [{ type: "REALM" as const, value: "breath" }],
      })),
      {
        id: "parallel_deep",
        areaId: "parallel_fixture",
        name: "并行深区",
        description: "任一路径合格后均可抵达。",
        aura: 0,
        danger: 0,
        exits: [
          { direction: "west", target: "parallel_gate_a" },
          { direction: "northwest", target: "parallel_gate_b" },
        ],
        npcs: [],
        objects: [],
      },
    ];
    const parallelCatalog = new ContentCatalog({
      schemaVersion: 1,
      defaultRoomId: "parallel_start",
      items: [...catalog.items],
      rooms,
      realms: [...catalog.realms],
      techniques: [...catalog.techniques],
      martialArts: [...catalog.martialArts],
      enemies: [...catalog.enemies],
      expeditions: [...catalog.expeditions],
      companyIndustries: [...catalog.companyIndustries],
      legacyAliases: [...catalog.legacyAliases],
      breakthroughEvents: [...catalog.breakthroughEvents],
      glossary: [...catalog.glossary],
      quests: [...catalog.quests],
      academyCourses: [...catalog.academyCourses],
    });
    const result = policy.reachable(parallelCatalog, {
      realmId: "mortal",
      itemIds: new Set(),
      completedQuestIds: new Set(),
    });
    const relevant = [...result.blockers.keys()].filter(gateRoomId =>
      policy.blockedRegion(
        parallelCatalog,
        gateRoomId,
        result.reachable,
      ).has("parallel_deep"),
    );
    expect(relevant.sort()).toEqual(["parallel_gate_a", "parallel_gate_b"]);
  });
});

import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
    expect(catalog.rooms).toHaveLength(80);
    expect(catalog.items).toHaveLength(150);
    expect(catalog.martialArts).toHaveLength(30);
    expect(catalog.techniques).toHaveLength(50);
    expect(catalog.loadedPacks.map((pack) => pack.id)).toEqual([
      "changning_north",
      "m4_mvp_world",
      "s3_s9_foundation",
      "v1_systems",
      "v12_four_arts",
      "v13_multiplayer_world",
      "v15_endgame",
      "v16_gameplay_closure",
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
      "dao_integration",
      "mahayana",
      "tribulation_crossing",
      "true_immortal",
    ]);
    for (const [index, realm] of catalog.realms.slice(0, -1).entries()) {
      const nextRealm = catalog.realms[index + 1]!;
      expect(realm.breakthrough, `${realm.id} 缺少突破条件`).not.toBeNull();
      expect(nextRealm.order, `${realm.id} 后的境界顺序不连续`).toBe(
        realm.order + 1,
      );
      expect(
        catalog.findBreakthroughEvent(realm.id, nextRealm.id),
        `${realm.id} -> ${nextRealm.id} 缺少突破事件`,
      ).toBeDefined();
    }
    expect(catalog.getRealm("void_refining")?.breakthrough).toEqual({
      cultivation: "10000000",
      mind: 180,
      body: 155,
    });
    expect(catalog.findTechnique("基础纳息法")?.id).toBe("basic_breathing");
    expect(catalog.findQuest("灵网新人登记")?.category).toBe("LONG");
    expect(
      catalog.findQuest("samsara_memory_recovery")?.steps.find(
        (step) => step.id === "recover",
      ),
    ).toMatchObject({
      type: "MEDITATE",
      target: "samsara_well",
      amount: 3,
    });
    expect(catalog.getRoom("comet_mine")?.objects).toContainEqual(
      expect.objectContaining({ id: "comet_crack" }),
    );
    expect(catalog.getRoom("boundary_watch")?.objects).toContainEqual(
      expect.objectContaining({ id: "boundary_reading" }),
    );
    for (const [roomId, conditions] of [
      ["artisan_crossroads", [
        { type: "REALM", value: "meridian" },
        { type: "QUEST", value: "equipment_orientation" },
      ]],
      ["heaven_gate_transit", [{ type: "REALM", value: "void_refining" }]],
      ["star_sea_beacon", [{ type: "QUEST", value: "heaven_gate_registration" }]],
      ["dao_ruins_gate", [
        { type: "REALM", value: "dao_integration" },
        { type: "QUEST", value: "starsea_navigation" },
      ]],
      ["causality_bridge", [{ type: "QUEST", value: "dao_ruins_entry" }]],
      ["myriad_mirror_hall", [{ type: "QUEST", value: "dao_ruins_entry" }]],
      ["origin_furnace", [{ type: "REALM", value: "mahayana" }]],
      ["final_tribulation_field", [
        { type: "REALM", value: "tribulation_crossing" },
        { type: "QUEST", value: "origin_furnace_vigil" },
      ]],
      ["ascendant_platform", [
        { type: "REALM", value: "true_immortal" },
        { type: "QUEST", value: "season_heaven_trial" },
      ]],
    ] as const) {
      expect(catalog.getRoom(roomId)?.entryConditions).toEqual(conditions);
    }
    const reachableWithoutKeys = (realmId: string): Set<string> => {
      const reached = new Set([catalog.defaultRoomId]);
      const pending = [catalog.defaultRoomId];
      while (pending.length) {
        const room = catalog.getRoom(pending.shift()!);
        for (const exit of room?.exits ?? []) {
          const destination = catalog.getRoom(exit.target);
          const canEnter = (destination?.entryConditions ?? []).every(
            (condition) => condition.type === "REALM" &&
              catalog.getRealm(realmId)!.order >=
                (catalog.getRealm(condition.value)?.order ?? Number.MAX_SAFE_INTEGER),
          );
          if (destination && canEnter && !reached.has(destination.id)) {
            reached.add(destination.id);
            pending.push(destination.id);
          }
        }
      }
      return reached;
    };
    const earlyReachable = reachableWithoutKeys("breath");
    expect(earlyReachable.has("artisan_crossroads")).toBe(false);
    expect(earlyReachable.has("heaven_gate_transit")).toBe(false);
    expect(Math.max(...[...earlyReachable].map(
      (roomId) => catalog.getRoom(roomId)!.aura,
    ))).toBeLessThanOrEqual(10);
    expect(
      catalog.expeditions.flatMap((expedition) => expedition.stages).every(
        (stage) =>
          Number.isSafeInteger(stage.extractionFailureBps) &&
          stage.extractionFailureBps! >= 0 &&
          stage.extractionFailureBps! <= 10_000,
      ),
    ).toBe(true);
    expect(
      catalog.findExpedition("tide_ruins")?.stages[0]?.extractionFailureBps,
    ).toBe(1_000);
    expect(
      catalog.findExpedition("origin_furnace_stabilization")?.stages[1]
        ?.extractionFailureBps,
    ).toBe(7_500);
    expect(catalog.findGlossary("灵石")?.id).toBe("spirit_stone_currency");
    expect(
      catalog.findBreakthroughEvent("foundation", "golden_core")?.successText,
    ).toContain("凝丹");
    expect(catalog.findItem("云纹木剑")?.equipment?.bonuses.attack).toBe(8);
    expect(catalog.findTechnique("掌心雷引")?.kind).toBe("ACTIVE");
    expect(catalog.findCaveDwelling("云栖静室")?.levels).toHaveLength(3);
    expect(catalog.currentSeason()?.id).toBe("v15_celestial_ladder");
    expect(catalog.findSeason("灵网初启")?.current).toBe(false);
    expect(catalog.currentSeason()?.rewardTiers).toHaveLength(3);
    expect(catalog.findProfession("alchemy")?.levels).toHaveLength(4);
    expect(catalog.findGatheringZone("青萝药源地")?.nodes).toHaveLength(3);
    expect(catalog.findProductionOrder("丹院温脉补给")?.period).toBe("DAILY");
    expect(catalog.sectLevels).toHaveLength(5);
    expect(catalog.sectRoles).toHaveLength(4);
    expect(catalog.teamRaids).toHaveLength(3);
    expect(catalog.worldBosses).toHaveLength(4);
    expect(catalog.multiplayerEvents).toHaveLength(6);
    expect(catalog.findSectRole("宗主")?.id).toBe("owner");
    expect(catalog.findTeamRaid("四艺遗坊·炉心联锁")?.stages.length).toBeGreaterThan(1);
  });

  it("加载 Schema v2 并记录兼容警告和性能指标", () => {
    const base = JSON.parse(
      readFileSync("content/game-content.json", "utf8"),
    ) as GameContentData;
    const pack: ContentPackData = {
      $schema: "../schema/content-pack-v2.schema.json",
      schemaVersion: 2,
      packId: "schema_v2_metrics",
      packVersion: "1.0.0",
      gameVersion: ">=1.2.0 <2.0.0",
      name: "Schema v2 指标夹具",
      craftingProfessions: [{
        id: "alchemy",
        name: "炼丹",
        category: "ALCHEMY",
        description: "测试职业。",
      }],
      recipes: [{
        id: "deprecated_room_recipe",
        name: "旧房间标签配方",
        professionId: "alchemy",
        durationMinutes: 1,
        inputs: [],
        outputs: [{ itemId: "spirit_tea", quantity: 1 }],
        roomTags: ["legacy"],
        description: "验证废弃字段告警。",
      }],
    };
    const catalog = new ContentLoader().loadData(base, [pack], {
      gameVersion: "1.2.0",
      allowIncompleteRealmProgression: true,
    });
    expect(catalog.loadedPacks[0]).toMatchObject({
      id: "schema_v2_metrics",
      schemaVersion: 2,
    });
    expect(catalog.diagnostics).toContainEqual(expect.objectContaining({
      code: "DEPRECATED_RECIPE_ROOM_TAGS",
    }));
    expect(catalog.loadMetrics).toMatchObject({ packCount: 1 });
    expect(catalog.loadMetrics.definitionCount).toBeGreaterThan(0);
    expect(catalog.loadMetrics.durationMs).toBeGreaterThanOrEqual(0);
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
    const catalog = new ContentLoader().loadData(base, [pack], {
      allowIncompleteRealmProgression: true,
    });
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

  it("按版本依赖确定性排序并拒绝缺失、循环、冲突和校验值错误", () => {
    const base = JSON.parse(
      readFileSync("content/game-content.json", "utf8"),
    ) as GameContentData;
    const foundation: ContentPackData = {
      schemaVersion: 1,
      packId: "foundation_pack",
      packVersion: "1.2.0",
      gameVersion: ">=1.0.0 <2.0.0",
      name: "基础包",
    };
    const extension: ContentPackData = {
      schemaVersion: 1,
      packId: "extension_pack",
      packVersion: "2.0.0",
      name: "扩展包",
      dependencies: [{ packId: "foundation_pack", version: "^1.0.0" }],
    };
    const catalog = new ContentLoader().loadData(base, [extension, foundation], {
      allowIncompleteRealmProgression: true,
    });
    expect(catalog.loadedPacks.map(pack => pack.id)).toEqual([
      "foundation_pack",
      "extension_pack",
    ]);
    expect(catalog.loadedPacks[0]?.checksum).toMatch(/^sha256:[0-9a-f]{64}$/u);

    expect(() =>
      new ContentLoader().loadData(base, [extension]),
    ).toThrow(/缺少依赖/u);
    expect(() =>
      new ContentLoader().loadData(base, [
        { ...foundation, dependencies: [{ packId: "extension_pack", version: "*" }] },
        extension,
      ]),
    ).toThrow(/循环/u);
    expect(() =>
      new ContentLoader().loadData(base, [
        foundation,
        { ...extension, conflicts: [{ packId: "foundation_pack" }] },
      ]),
    ).toThrow(/冲突/u);
    expect(() =>
      new ContentLoader().loadData(base, [{ ...foundation, checksum: "sha256:deadbeef" }]),
    ).toThrow(/校验值不匹配/u);
  });

  it("拒绝缺少中间突破条件或相邻突破事件的境界链", () => {
    const loader = new ContentLoader();
    const base = loader.readBase("content");
    const packs = loader.readPacks("content");
    expect(() => loader.loadData(base)).toThrow(
      /境界链 mortal -> breath 缺少相邻突破事件/u,
    );
    expect(() =>
      loader.loadData(base, [], { allowIncompleteRealmProgression: true }),
    ).not.toThrow();
    const endgame = packs.find((pack) => pack.packId === "v15_endgame")!;
    const withoutVoidBreakthrough: ContentPackData = {
      ...endgame,
      realmExtensions: endgame.realmExtensions?.filter(
        (extension) => extension.realmId !== "void_refining",
      ),
    };
    expect(() =>
      loader.loadData(base, [
        ...packs.filter((pack) => pack.packId !== endgame.packId),
        withoutVoidBreakthrough,
      ]),
    ).toThrow(/非最终境界 void_refining 缺少进入 dao_integration 的突破条件/u);

    const withoutAdjacentEvent: ContentPackData = {
      ...endgame,
      breakthroughEvents: endgame.breakthroughEvents?.filter(
        (event) => event.id !== "void_to_dao_confluence",
      ),
    };
    expect(() =>
      loader.loadData(base, [
        ...packs.filter((pack) => pack.packId !== endgame.packId),
        withoutAdjacentEvent,
      ]),
    ).toThrow(/境界链 void_refining -> dao_integration 缺少相邻突破事件/u);

    const duplicateRealmExtension: ContentPackData = {
      ...endgame,
      realmExtensions: [
        ...endgame.realmExtensions!,
        endgame.realmExtensions![0]!,
      ],
    };
    expect(() =>
      loader.loadData(base, [
        ...packs.filter((pack) => pack.packId !== endgame.packId),
        duplicateRealmExtension,
      ]),
    ).toThrow(/境界被重复扩展：void_refining/u);
  });

  it("显式组合任务扩展并拒绝重复、缺失步骤和孤儿事件目标", () => {
    const loader = new ContentLoader();
    const base = loader.readBase("content");
    const packs = loader.readPacks("content");
    const closure = packs.find(
      (pack) => pack.packId === "v16_gameplay_closure",
    )!;
    const legacyPacks = packs.filter((pack) => pack.packId !== closure.packId);
    const legacyCatalog = loader.loadData(base, legacyPacks, {
      gameVersion: "1.5.0",
    });
    expect(legacyCatalog.diagnostics).toContainEqual(expect.objectContaining({
      code: "LEGACY_QUEST_EVENT_TARGETS",
    }));
    expect(legacyCatalog.diagnostics).toContainEqual(expect.objectContaining({
      code: "LEGACY_EXPEDITION_DANGER",
    }));
    expect(legacyCatalog.diagnostics).toContainEqual(expect.objectContaining({
      code: "LEGACY_QUEST_SCHEDULE",
    }));
    const legacyEnabled = loader.load("content", {
      enabledPackIds: new Set(legacyPacks.map((pack) => pack.packId)),
      gameVersion: "1.5.0",
    });
    expect(legacyEnabled.loadedPacks.map((pack) => pack.id)).not.toContain(
      "v16_gameplay_closure",
    );
    expect(legacyEnabled.diagnostics).toContainEqual(expect.objectContaining({
      code: "LEGACY_QUEST_EVENT_TARGETS",
    }));
    expect(() => loader.loadData(base, legacyPacks, {
      gameVersion: "1.6.0",
    })).toThrow(/MEDITATE 房间没有运行时生产者：memory_sequence/u);
    expect(() => loader.loadData(base, legacyPacks, {
      gameVersion: "1.5.0",
      allowLegacyQuestEventTargets: false,
    })).toThrow(/MEDITATE 房间没有运行时生产者：memory_sequence/u);
    const loadClosure = (candidate: ContentPackData) =>
      loader.loadData(base, [
        ...legacyPacks,
        candidate,
      ]);
    const scheduled = loadClosure(closure);
    expect(scheduled.findQuest("logistics_daily_trial")?.schedule).toEqual({
      period: "DAILY",
      timezone: "Asia/Shanghai",
    });
    expect(scheduled.findQuest("season_ladder_placement")?.schedule).toEqual({
      period: "WEEKLY",
      timezone: "Asia/Shanghai",
      seasonId: "v15_celestial_ladder",
    });
    expect(scheduled.findQuest("season_heaven_trial")?.schedule?.period).toBe("SEASONAL");
    expect(() => loadClosure({
      ...closure,
      questExtensions: closure.questExtensions!.filter(extension =>
        extension.questId !== "logistics_daily_trial"),
    })).toThrow(/logistics_daily_trial 必须声明显式 schedule/u);
    expect(() => loadClosure({
      ...closure,
      questExtensions: closure.questExtensions!.map(extension =>
        extension.questId === "logistics_daily_trial"
          ? { ...extension, schedule: { period: "DAILY", timezone: "Mars/Olympus" } }
          : extension),
    })).toThrow(/周期时区无效：Mars\/Olympus/u);
    expect(() => loadClosure({
      ...closure,
      questExtensions: closure.questExtensions!.map(extension =>
        extension.questId === "season_ladder_placement"
          ? { ...extension, schedule: { ...extension.schedule!, period: "DAILY" } }
          : extension),
    })).toThrow(/DAILY 周期与分类 WEEKLY 不一致/u);
    const withTarget = (
      questId: string,
      stepId: string,
      target: string,
    ): ContentPackData => ({
      ...closure,
      questExtensions: closure.questExtensions!.map((extension) =>
        extension.questId === questId
          ? {
              ...extension,
              stepExtensions: extension.stepExtensions!.map((step) =>
                step.stepId === stepId ? { ...step, target } : step,
              ),
            }
          : extension,
      ),
    });

    expect(() => loadClosure(withTarget(
      "samsara_memory_recovery",
      "recover",
      "missing_meditation_room",
    ))).toThrow(/MEDITATE 房间没有运行时生产者：missing_meditation_room/u);
    expect(() => loadClosure(withTarget(
      "thunderwood_phase_study",
      "fight_sprite",
      "missing_combat_target",
    ))).toThrow(/COMBAT 目标没有运行时生产者：missing_combat_target/u);
    expect(() => loadClosure(withTarget(
      "four_arts_mastery_path",
      "complete_ruins",
      "missing_event_target",
    ))).toThrow(/EVENT 目标没有运行时生产者：missing_event_target/u);
    expect(() => loadClosure({
      ...closure,
      questExtensions: closure.questExtensions!.map((extension) =>
        extension.questId === "thunderwood_phase_study"
          ? {
              ...extension,
              stepExtensions: extension.stepExtensions!.map((step) => ({
                ...step,
                type: "CHOOSE" as const,
              })),
            }
          : extension,
      ),
    })).toThrow(/CHOOSE 步骤没有运行时生产者/u);
    expect(() => loadClosure({
      ...closure,
      questExtensions: closure.questExtensions!.map((extension) =>
        extension.questId === "samsara_memory_recovery"
          ? {
              ...extension,
              stepExtensions: extension.stepExtensions!.map((step) => ({
                ...step,
                type: "CRAFT" as const,
                target: "immortal_cloud_robe",
              })),
            }
          : extension,
      ),
    })).toThrow(/CRAFT 目标没有运行时生产者：immortal_cloud_robe/u);
    expect(() => loadClosure({
      ...closure,
      questExtensions: [
        ...closure.questExtensions!,
        closure.questExtensions![0]!,
      ],
    })).toThrow(/重复声明任务扩展：thunderwood_phase_study/u);
    expect(() => loadClosure({
      ...closure,
      questExtensions: closure.questExtensions!.map((extension, index) =>
        index === 0
          ? {
              ...extension,
              stepExtensions: [{ stepId: "missing_step", text: "不存在。" }],
            }
          : extension,
      ),
    })).toThrow(/扩展了任务 thunderwood_phase_study 中不存在的步骤：missing_step/u);
    expect(() => loadClosure({
      ...closure,
      questExtensions: closure.questExtensions!.map((extension, index) =>
        index === 0
          ? {
              ...extension,
              stepExtensions: [
                extension.stepExtensions![0]!,
                extension.stepExtensions![0]!,
              ],
            }
          : extension,
      ),
    })).toThrow(/任务 thunderwood_phase_study 的步骤被重复扩展：fight_sprite/u);

    const firstExtension = closure.questExtensions![0]!;
    const splitClosure: ContentPackData = {
      ...closure,
      questExtensions: closure.questExtensions!.map((extension, index) =>
        index === 0
          ? {
              questId: extension.questId,
              stepExtensions: extension.stepExtensions,
            }
          : extension,
      ),
    };
    const followup: ContentPackData = {
      $schema: "../schema/content-pack-v2.schema.json",
      schemaVersion: 2,
      packId: "quest_extension_followup",
      packVersion: "1.0.0",
      gameVersion: ">=1.6.0 <2.0.0",
      name: "任务扩展组合夹具",
      dependencies: [{
        packId: closure.packId,
        version: `^${closure.packVersion}`,
      }],
      questExtensions: [{
        questId: firstExtension.questId,
        description: firstExtension.description,
      }],
    };
    const splitCatalog = loader.loadData(
      base,
      [...legacyPacks, splitClosure, followup],
      { gameVersion: "1.6.0" },
    );
    expect(splitCatalog.findQuest(firstExtension.questId)?.description).toBe(
      firstExtension.description,
    );
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, {
        ...followup,
        packId: "quest_extension_description_conflict",
        questExtensions: [{
          questId: firstExtension.questId,
          description: "冲突描述。",
        }],
      }],
      { gameVersion: "1.6.0" },
    )).toThrow(/任务扩展字段重复：thunderwood_phase_study:description/u);
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, {
        ...followup,
        packId: "quest_extension_target_null",
        questExtensions: [{
          questId: firstExtension.questId,
          stepExtensions: [{ stepId: "fight_sprite", target: null }],
        }],
      }, {
        ...followup,
        packId: "quest_extension_target_conflict",
        questExtensions: [{
          questId: firstExtension.questId,
          stepExtensions: [{
            stepId: "fight_sprite",
            target: "thunderwood_sprite",
          }],
        }],
      }],
      { gameVersion: "1.6.0" },
    )).toThrow(/任务扩展字段重复：thunderwood_phase_study:step:fight_sprite:target/u);
    expect(() => loader.loadData(base, [...legacyPacks, {
      schemaVersion: 1,
      packId: "empty_quest_extension",
      name: "空任务扩展夹具",
      questExtensions: [{
        questId: "thunderwood_phase_study",
        title: " ",
      }],
    }], { gameVersion: "1.5.0" })).toThrow(/questExtensions 字段不完整/u);
  });

  it("显式组合秘境撤离率扩展并拒绝缺失、冲突和越界基点", () => {
    const loader = new ContentLoader();
    const base = loader.readBase("content");
    const packs = loader.readPacks("content");
    const closure = packs.find(
      (pack) => pack.packId === "v16_gameplay_closure",
    )!;
    const legacyPacks = packs.filter((pack) => pack.packId !== closure.packId);
    const loadClosure = (candidate: ContentPackData) =>
      loader.loadData(base, [...legacyPacks, candidate], {
        gameVersion: "1.6.0",
      });
    const withBps = (extractionFailureBps: number): ContentPackData => ({
      ...closure,
      expeditionExtensions: closure.expeditionExtensions!.map(
        (extension, index) => index === 0
          ? {
              ...extension,
              stageExtensions: extension.stageExtensions.map((stage, stageIndex) =>
                stageIndex === 0 ? { ...stage, extractionFailureBps } : stage,
              ),
            }
          : extension,
      ),
    });

    expect(() => loader.loadData(base, legacyPacks, {
      gameVersion: "1.6.0",
      allowLegacyQuestEventTargets: true,
    })).toThrow(/秘境 tide_ruins 的阶段 shore 引用或数值无效/u);
    for (const invalid of [
      -1,
      10_001,
      0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      expect(() => loadClosure(withBps(invalid))).toThrow(
        /expeditionExtensions 字段不完整/u,
      );
    }
    expect(() => loadClosure({
      ...closure,
      expeditionExtensions: closure.expeditionExtensions!.map(
        (extension, index) => index === 0
          ? {
              ...extension,
              stageExtensions: extension.stageExtensions.slice(1),
            }
          : extension,
      ),
    })).toThrow(/秘境 tide_ruins 的阶段 shore 引用或数值无效/u);
    expect(() => loadClosure({
      ...closure,
      expeditionExtensions: [
        ...closure.expeditionExtensions!,
        closure.expeditionExtensions![0]!,
      ],
    })).toThrow(/重复声明秘境扩展：tide_ruins/u);
    expect(() => loadClosure({
      ...closure,
      expeditionExtensions: closure.expeditionExtensions!.map(
        (extension, index) => index === 0
          ? {
              ...extension,
              stageExtensions: [
                ...extension.stageExtensions,
                extension.stageExtensions[0]!,
              ],
            }
          : extension,
      ),
    })).toThrow(/秘境 tide_ruins 的阶段被重复扩展：shore/u);
    expect(() => loadClosure({
      ...closure,
      expeditionExtensions: [
        ...closure.expeditionExtensions!,
        {
          expeditionId: "missing_expedition",
          stageExtensions: [{ stageId: "missing", extractionFailureBps: 1 }],
        },
      ],
    })).toThrow(/扩展了不存在的秘境：missing_expedition/u);
    expect(() => loadClosure({
      ...closure,
      expeditionExtensions: closure.expeditionExtensions!.map(
        (extension, index) => index === 0
          ? {
              ...extension,
              stageExtensions: [{
                stageId: "missing_stage",
                extractionFailureBps: 1,
              }],
            }
          : extension,
      ),
    })).toThrow(/秘境 tide_ruins 中不存在的阶段：missing_stage/u);

    const followup: ContentPackData = {
      schemaVersion: 2,
      packId: "expedition_extension_conflict",
      packVersion: "1.0.0",
      gameVersion: ">=1.6.0 <2.0.0",
      name: "秘境扩展冲突夹具",
      dependencies: [{ packId: closure.packId, version: "^1.6.0" }],
      expeditionExtensions: [{
        expeditionId: "tide_ruins",
        stageExtensions: [{ stageId: "shore", extractionFailureBps: 2_000 }],
      }],
    };
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, followup],
      { gameVersion: "1.6.0" },
    )).toThrow(
      /秘境扩展字段重复：tide_ruins:stage:shore:extractionFailureBps/u,
    );
  });

  it("组合房间准入扩展并拒绝非法引用、重复字段和未支持条件", () => {
    const loader = new ContentLoader();
    const base = loader.readBase("content");
    const packs = loader.readPacks("content");
    const closure = packs.find(
      (pack) => pack.packId === "v16_gameplay_closure",
    )!;
    const legacyPacks = packs.filter((pack) => pack.packId !== closure.packId);
    const loadClosure = (candidate: ContentPackData) => loader.loadData(
      base,
      [...legacyPacks, candidate],
      { gameVersion: "1.6.0" },
    );
    const replaceHeavenCondition = (
      type: "REALM" | "ITEM" | "QUEST",
      value: string,
    ): ContentPackData => ({
      ...closure,
      roomExtensions: closure.roomExtensions!.map((extension) =>
        extension.roomId === "heaven_gate_transit"
          ? { ...extension, entryConditions: [{ type, value }] }
          : extension,
      ),
    });

    for (const [type, value] of [
      ["REALM", "missing_realm"],
      ["ITEM", "missing_item"],
      ["QUEST", "missing_quest"],
    ] as const) {
      expect(() => loadClosure(replaceHeavenCondition(type, value))).toThrow(
        new RegExp(`房间 heaven_gate_transit 的 ${type} 准入目标不存在：${value}`, "u"),
      );
    }

    const malformedPack = (condition: Record<string, unknown>): ContentPackData => ({
      schemaVersion: 1,
      packId: `invalid_room_condition_${String(condition.type).toLowerCase()}`,
      name: "非法房间准入夹具",
      roomExtensions: [{
        roomId: "spirit_office",
        entryConditions: [condition] as never,
      }],
    });
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, malformedPack({ type: "TIME", value: "DAY" })],
      { gameVersion: "1.6.0" },
    )).toThrow(/LEGACY_ROOM_CONDITION_UNSUPPORTED/u);
    const legacyCatalog = loader.loadData(
      base,
      [...legacyPacks, closure, malformedPack({
        type: "REALM",
        value: 7,
        key: "realmOrder",
        operator: "GTE",
      })],
      { gameVersion: "1.6.0" },
    );
    expect(legacyCatalog.getRoom("spirit_office")?.entryConditions).toContainEqual({
      type: "REALM",
      value: "void_refining",
    });
    expect(legacyCatalog.diagnostics).toContainEqual(expect.objectContaining({
      code: "LEGACY_ROOM_ENTRY_CONDITION",
      packId: "invalid_room_condition_realm",
    }));
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, malformedPack({
        type: "REALM",
        value: 99,
        operator: "GTE",
      })],
      { gameVersion: "1.6.0" },
    )).toThrow(/旧境界顺序：99/u);
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, malformedPack({
        type: "REALM",
        value: true,
        operator: "GTE",
      })],
      { gameVersion: "1.6.0" },
    )).toThrow(/roomExtensions 准入条件字段不完整/u);

    const strictV2 = {
      ...malformedPack({
        type: "REALM",
        value: "void_refining",
        operator: "GTE",
      }),
      schemaVersion: 2,
      packId: "strict_v2_room_condition",
      packVersion: "1.0.0",
      gameVersion: ">=1.6.0 <2.0.0",
    } satisfies ContentPackData;
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, strictV2],
      { gameVersion: "1.6.0" },
    )).toThrow(/roomExtensions 准入条件字段不完整/u);

    const duplicate: ContentPackData = {
      schemaVersion: 1,
      packId: "duplicate_room_condition",
      name: "重复房间准入夹具",
      roomExtensions: [{
        roomId: "city_square",
        entryConditions: [
          { type: "REALM", value: "void_refining" },
          { type: "REALM", value: "void_refining" },
        ],
      }],
    };
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, duplicate],
      { gameVersion: "1.6.0" },
    )).toThrow(/房间 city_square 重复声明准入条件/u);

    const directDuplicate: ContentPackData = {
      schemaVersion: 1,
      packId: "direct_duplicate_room_condition",
      name: "直接房间重复门禁夹具",
      rooms: [{
        id: "duplicate_gate_room",
        areaId: "integration",
        name: "重复门禁室",
        description: "用于验证最终目录重复校验。",
        aura: 0,
        danger: 0,
        exits: [],
        npcs: [],
        objects: [],
        entryConditions: [
          { type: "REALM", value: "void_refining" },
          { type: "REALM", value: "void_refining" },
        ],
      }],
    };
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, directDuplicate],
      { gameVersion: "1.6.0" },
    )).toThrow(/房间 duplicate_gate_room 重复声明准入条件/u);

    const unsafeDefault: ContentPackData = {
      schemaVersion: 1,
      packId: "unsafe_default_room_condition",
      name: "默认房间门禁夹具",
      roomExtensions: [{
        roomId: "city_square",
        entryConditions: [{ type: "QUEST", value: "newcomer_path" }],
      }],
    };
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, unsafeDefault],
      { gameVersion: "1.6.0" },
    )).toThrow(/默认房间必须始终可进入：city_square/u);

    const additionalCondition: ContentPackData = {
      schemaVersion: 2,
      packId: "room_condition_addition",
      packVersion: "1.0.0",
      gameVersion: ">=1.6.0 <2.0.0",
      name: "房间准入追加夹具",
      dependencies: [{ packId: closure.packId, version: "^1.6.0" }],
      roomExtensions: [{
        roomId: "heaven_gate_transit",
        entryConditions: [{ type: "ITEM", value: "starsea_pass" }],
      }],
    };
    expect(loader.loadData(
      base,
      [...legacyPacks, closure, additionalCondition],
      { gameVersion: "1.6.0" },
    ).getRoom("heaven_gate_transit")?.entryConditions).toEqual([
      { type: "REALM", value: "void_refining" },
      { type: "ITEM", value: "starsea_pass" },
    ]);

    const duplicateAcrossPacks: ContentPackData = {
      ...additionalCondition,
      packId: "room_condition_duplicate",
      name: "房间准入重复夹具",
      roomExtensions: [{
        roomId: "heaven_gate_transit",
        entryConditions: [{ type: "REALM", value: "void_refining" }],
      }],
    };
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, duplicateAcrossPacks],
      { gameVersion: "1.6.0" },
    )).toThrow(/房间 heaven_gate_transit 重复声明准入条件/u);

    const overQuota: ContentPackData = {
      ...additionalCondition,
      packId: "room_condition_over_quota",
      name: "房间准入配额夹具",
      roomExtensions: [{
        roomId: "heaven_gate_transit",
        entryConditions: [
          "mortal",
          "breath",
          "meridian",
          "foundation",
          "golden_core",
          "nascent_soul",
          "spirit_transformation",
          "dao_integration",
        ].map(value => ({ type: "REALM" as const, value })),
      }],
    };
    expect(() => loader.loadData(
      base,
      [...legacyPacks, closure, overQuota],
      { gameVersion: "1.6.0" },
    )).toThrow(/房间 heaven_gate_transit 的准入条件超过上限 8/u);
  });

  it("归一化 Schema v1 基础内容中的旧房间门禁", () => {
    const loader = new ContentLoader();
    const base = structuredClone(loader.readBase("content"));
    const room = base.rooms.find(candidate => candidate.id === "spirit_office")!;
    room.entryConditions = [{
      type: "REALM",
      value: 1,
      operator: "GTE",
    } as never];
    const catalog = loader.loadData(base, loader.readPacks("content"), {
      gameVersion: "1.6.0",
    });
    expect(catalog.getRoom("spirit_office")?.entryConditions).toEqual([{
      type: "REALM",
      value: "breath",
    }]);
    expect(catalog.diagnostics).toContainEqual(expect.objectContaining({
      code: "LEGACY_ROOM_ENTRY_CONDITION",
      packId: "game-content",
    }));
  });

  it("加载声明 contentFiles 的目录内容包", () => {
    const directory = mkdtempSync(join(tmpdir(), "mud-directory-pack-"));
    directories.push(directory);
    cpSync("content/packs", join(directory, "packs"), { recursive: true });
    mkdirSync(join(directory, "packs", "directory_pack"), { recursive: true });
    writeFileSync(
      join(directory, "game-content.json"),
      readFileSync("content/game-content.json", "utf8"),
    );
    writeFileSync(
      join(directory, "packs", "directory_pack", "manifest.json"),
      JSON.stringify({
        schemaVersion: 1,
        packId: "directory_pack",
        packVersion: "1.0.0",
        gameVersion: "^1.0.0",
        name: "目录包",
        contentFiles: ["items.json"],
      }),
    );
    writeFileSync(
      join(directory, "packs", "directory_pack", "items.json"),
      JSON.stringify({
        items: [{
          id: "directory_item",
          name: "目录灵果",
          unit: "枚",
          price: "1",
          description: "恢复 1 点体力。",
          effect: { type: "ENERGY", amount: 1 },
        }],
      }),
    );
    const catalog = new ContentLoader().load(directory);
    expect(catalog.findItem("目录灵果")?.id).toBe("directory_item");
  });

  it("校验主动被动术法、洞府等级和唯一当前赛季", () => {
    const base = JSON.parse(
      readFileSync("content/game-content.json", "utf8"),
    ) as GameContentData;
    expect(() =>
      new ContentLoader().loadData(base, [{
        schemaVersion: 1,
        packId: "invalid_ability",
        name: "损坏术法包",
        techniques: [{
          id: "broken_active",
          name: "损坏主动术法",
          path: "MAGIC",
          realmRequired: "mortal",
          efficiency: 1,
          kind: "ACTIVE",
          combatBonuses: { attack: 1 },
          description: "缺少激活规则。",
        }],
      }]),
    ).toThrow(/功法 broken_active/u);
    expect(() =>
      new ContentLoader().loadData(base, [{
        schemaVersion: 1,
        packId: "invalid_cave",
        name: "损坏洞府包",
        caveDwellings: [{
          id: "broken_cave",
          name: "损坏洞府",
          realmRequired: "mortal",
          levels: [{
            level: 2,
            name: "跳级洞府",
            cost: { currency: "MUNDANE", amount: "1" },
            cultivationEfficiencyBps: 1,
          }],
          description: "等级不连续。",
        }],
      }]),
    ).toThrow(/洞府 broken_cave/u);
    expect(() =>
      new ContentLoader().loadData(base, [{
        schemaVersion: 1,
        packId: "invalid_seasons",
        name: "损坏赛季包",
        seasons: [
          {
            id: "season_a",
            name: "甲赛季",
            current: true,
            startingPoints: 1000,
            winPoints: 25,
            lossPoints: 20,
            description: "甲。",
          },
          {
            id: "season_b",
            name: "乙赛季",
            current: true,
            startingPoints: 1000,
            winPoints: 25,
            lossPoints: 20,
            description: "乙。",
          },
        ],
      }]),
    ).toThrow(/只能有一个当前定义/u);
  });
});

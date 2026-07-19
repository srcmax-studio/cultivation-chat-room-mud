import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { performance } from "node:perf_hooks";
import semver from "semver";
import { ContentCatalog } from "./ContentCatalog.js";
import { ContentComposer } from "./ContentComposer.js";
import { ContentValidationError } from "./ContentValidationError.js";
import { normalizeLegacyRoomEntryConditions } from "./LegacyContentNormalizer.js";
import type {
  ContentPackData,
  ContentDiagnostic,
  GameContentData,
  QuestStepDefinition,
  SeasonDefinition,
} from "./ContentTypes.js";
import { ContentPackResolver } from "./ContentPackResolver.js";
import { FormalContentSchema } from "./FormalContentSchema.js";
import { MAX_ROOM_ENTRY_CONDITIONS } from "./ContentTypes.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function containsTerminalControlCharacter(value: string): boolean {
  return [...value].some(character => {
    const code = character.codePointAt(0)!;
    return code <= 0x1f || code === 0x7f;
  });
}

function isQuestSchedule(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return (
    keys.every(key => ["period", "timezone", "seasonId"].includes(key)) &&
    keys.includes("period") &&
    keys.includes("timezone") &&
    ["DAILY", "WEEKLY", "SEASONAL"].includes(String(value.period)) &&
    isNonEmptyString(value.timezone) &&
    (value.seasonId === undefined || isNonEmptyString(value.seasonId))
  );
}

function isRoomEntryCondition(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return (
    keys.length === 2 &&
    keys.includes("type") &&
    keys.includes("value") &&
    ["REALM", "ITEM", "QUEST"].includes(String(value.type)) &&
    isNonEmptyString(value.value)
  );
}

function isLegacyRoomEntryCondition(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  if (
    !keys.includes("type") ||
    !keys.includes("value") ||
    keys.some(key => !["type", "value", "key", "operator"].includes(key)) ||
    !isNonEmptyString(value.type) ||
    (value.key !== undefined && typeof value.key !== "string") ||
    (value.operator !== undefined &&
      !["EQ", "NE", "GTE", "LTE", "HAS"].includes(String(value.operator)))
  ) {
    return false;
  }
  if (!["REALM", "ITEM", "QUEST"].includes(value.type)) {
    // 让归一化器给旧版未知类型返回可定位的兼容错误，避免在此处退化成泛化字段错误。
    return true;
  }
  if (value.type !== "REALM") return isNonEmptyString(value.value);
  return isNonEmptyString(value.value) ||
    (typeof value.value === "number" &&
      Number.isSafeInteger(value.value) &&
      value.value >= 0);
}

function uniqueIds(
  section: string,
  values: Array<{ id: string }>,
  problems: string[],
): Set<string> {
  const ids = new Set<string>();
  for (const value of values) {
    const id = value.id?.trim().toLocaleLowerCase("en-US");
    if (!id || ids.has(id)) {
      problems.push(`${section} 存在空 ID 或重复 ID：${value.id}`);
    }
    ids.add(id);
  }
  return ids;
}

interface QuestTargetReferences {
  roomIds: Set<string>;
  techniqueIds: Set<string>;
  npcIds: Set<string>;
  objectIds: Set<string>;
  craftIds: Set<string>;
  combatIds: Set<string>;
  eventIds: Set<string>;
}

const LEGACY_QUEST_EVENT_TARGETS = new Set([
  "samsara_memory_recovery:recover:MEDITATE:memory_sequence",
  "comet_mining_safety:survey:INTERACT:comet_crack",
  "season_boundary_patrol:readings:INTERACT:boundary_reading",
]);

function validateStepTarget(
  step: QuestStepDefinition,
  references: QuestTargetReferences,
  problems: string[],
  questId: string,
  allowLegacyEventTargets: boolean,
): void {
  const legacyTarget = allowLegacyEventTargets && LEGACY_QUEST_EVENT_TARGETS.has(
    `${questId}:${step.id}:${step.type}:${step.target ?? ""}`,
  );
  if (step.amount < 1 || !Number.isSafeInteger(step.amount)) {
    problems.push(`任务 ${questId} 的步骤 ${step.id} 数量无效。`);
  }
  if (
    step.type === "VISIT" &&
    (!step.target || !references.roomIds.has(step.target))
  ) {
    problems.push(`任务 ${questId} 的 VISIT 目标不存在：${step.target}`);
  }
  if (
    step.type === "PRACTICE" &&
    (!step.target || !references.techniqueIds.has(step.target))
  ) {
    problems.push(`任务 ${questId} 的 PRACTICE 目标不存在：${step.target}`);
  }
  if (
    step.type === "TALK" &&
    (!step.target || !references.npcIds.has(step.target))
  ) {
    problems.push(`任务 ${questId} 的 TALK 目标不存在：${step.target}`);
  }
  if (
    step.type === "MEDITATE" &&
    step.target !== undefined &&
    !references.roomIds.has(step.target) &&
    !legacyTarget
  ) {
    problems.push(`任务 ${questId} 的 MEDITATE 房间没有运行时生产者：${step.target}`);
  }
  if (
    step.type === "INTERACT" &&
    (!step.target || !references.objectIds.has(step.target)) &&
    !legacyTarget
  ) {
    problems.push(`任务 ${questId} 的 INTERACT 目标没有运行时生产者：${step.target}`);
  }
  if (
    step.type === "CRAFT" &&
    (!step.target || !references.craftIds.has(step.target))
  ) {
    problems.push(`任务 ${questId} 的 CRAFT 目标没有运行时生产者：${step.target}`);
  }
  if (
    step.type === "COMBAT" &&
    (!step.target || !references.combatIds.has(step.target))
  ) {
    problems.push(`任务 ${questId} 的 COMBAT 目标没有运行时生产者：${step.target}`);
  }
  if (
    step.type === "EVENT" &&
    (!step.target || !references.eventIds.has(step.target))
  ) {
    problems.push(`任务 ${questId} 的 EVENT 目标没有运行时生产者：${step.target}`);
  }
  if (step.type === "CHOOSE") {
    problems.push(`任务 ${questId} 的 CHOOSE 步骤没有运行时生产者：${step.target}`);
  }
}

export class ContentLoader {
  private readonly formalSchema: FormalContentSchema;

  constructor(schemaFile?: string) {
    this.formalSchema = new FormalContentSchema(schemaFile);
  }

  load(
    directory: string,
    options: { enabledPackIds?: ReadonlySet<string>; gameVersion?: string } = {},
  ): ContentCatalog {
    const data = this.readBase(directory);
    const packs = this.readPacks(directory);
    const enabled = options.enabledPackIds
      ? packs.filter(pack => options.enabledPackIds!.has(pack.packId))
      : packs;
    return this.loadData(data, enabled, {
      enforceReleaseQuotas: true,
      gameVersion: options.gameVersion,
    });
  }

  readBase(directory: string): GameContentData {
    const raw = this.readJson(join(directory, "game-content.json"));
    return this.validateShape(raw, {
      allowLegacyRoomEntryConditions:
        isRecord(raw) && Number(raw.schemaVersion) === 1,
    });
  }

  readPacks(directory: string): ContentPackData[] {
    const packDirectory = join(directory, "packs");
    return existsSync(packDirectory) ? this.readPackDirectory(packDirectory) : [];
  }

  /** 直接导入内存数据结构；适合测试、编辑器、插件和未来管理后台。 */
  loadData(
    data: GameContentData,
    packs: readonly ContentPackData[] = [],
    options: {
      enforceReleaseQuotas?: boolean;
      gameVersion?: string;
      allowIncompleteRealmProgression?: boolean;
      allowLegacyQuestEventTargets?: boolean;
    } = {},
  ): ContentCatalog {
    const startedAt = performance.now();
    const shapedBase = this.validateShape(data, {
      allowLegacyRoomEntryConditions: data.schemaVersion === 1,
    });
    const validatedPacks = packs.map((pack) => this.validatePackShape(pack));
    const orderedPacks = new ContentPackResolver().resolve(
      validatedPacks,
      options.gameVersion ?? "1.6.0",
    );
    const legacyNormalization = normalizeLegacyRoomEntryConditions(
      shapedBase,
      orderedPacks,
    );
    const base = this.validateShape(legacyNormalization.base ?? shapedBase);
    const composed = new ContentComposer().compose(
      base,
      legacyNormalization.packs,
    );
    const validated = this.validateShape(composed.data);
    const gameVersion = options.gameVersion ?? "1.6.0";
    const allowLegacyQuestEventTargets =
      options.allowLegacyQuestEventTargets ??
      (
        semver.lt(gameVersion, "1.6.0") &&
        !composed.packs.some((pack) => pack.id === "v16_gameplay_closure")
      );
    this.validateReferences(
      validated,
      options.enforceReleaseQuotas ?? false,
      gameVersion,
      options.allowIncompleteRealmProgression !== true,
      allowLegacyQuestEventTargets,
    );
    const definitionCount = Object.values(validated)
      .filter(Array.isArray)
      .reduce((total, entries) => total + entries.length, 0);
    const diagnostics = [
      ...validatedPacks.flatMap(pack => this.packDiagnostics(pack)),
      ...legacyNormalization.conversions.map(conversion => ({
        severity: "warning" as const,
        code: "LEGACY_ROOM_ENTRY_CONDITION",
        packId: conversion.packId,
        path: `room:${conversion.roomId}:entryConditions`,
        message: `内容包 ${conversion.packId} 的房间 ${conversion.roomId} 已将旧准入值 ${conversion.originalValue} 归一化为 ${conversion.normalizedValue}。`,
      })),
    ];
    if (
      allowLegacyQuestEventTargets &&
      validated.quests.some((quest) => quest.steps.some((step) =>
        LEGACY_QUEST_EVENT_TARGETS.has(
          `${quest.id}:${step.id}:${step.type}:${step.target ?? ""}`,
        ),
      ))
    ) {
      diagnostics.push({
        severity: "warning",
        code: "LEGACY_QUEST_EVENT_TARGETS",
        message: "兼容载入 v1.5 历史任务事件目标；启用 v16_gameplay_closure 后将使用可执行生产链。",
      });
    }
    if (
      semver.lt(gameVersion, "1.6.0") &&
      validated.expeditions.some((expedition) =>
        expedition.stages.some((stage) =>
          stage.extractionFailureBps === undefined,
        ),
      )
    ) {
      diagnostics.push({
        severity: "warning",
        code: "LEGACY_EXPEDITION_DANGER",
        message: "兼容载入 v1.5 历史秘境 danger；v1.6 内容必须显式提供 extractionFailureBps。",
      });
    }
    if (
      semver.lt(gameVersion, "1.6.0") &&
      validated.quests.some(quest =>
        ["DAILY", "WEEKLY", "WORLD"].includes(quest.category) &&
        !quest.schedule)
    ) {
      diagnostics.push({
        severity: "warning",
        code: "LEGACY_QUEST_SCHEDULE",
        message: "兼容载入未声明 schedule 的 v1.5 周期任务；v1.6 必须显式声明数据库周期。",
      });
    }
    return new ContentCatalog(
      validated,
      composed.packs,
      diagnostics,
      {
        durationMs: Math.round((performance.now() - startedAt) * 1000) / 1000,
        packCount: composed.packs.length,
        definitionCount,
      },
    );
  }

  validatePack(raw: unknown): ContentPackData {
    return this.validatePackShape(raw);
  }

  packDiagnostics(pack: ContentPackData): ContentDiagnostic[] {
    const diagnostics: ContentDiagnostic[] = [];
    if (pack.schemaVersion === 1) {
      diagnostics.push({
        severity: "warning",
        code: "SCHEMA_V1_COMPATIBILITY",
        packId: pack.packId,
        path: "schemaVersion",
        message: `内容包 ${pack.packId} 使用兼容 Schema v1；建议升级到 Schema v2。`,
      });
    }
    for (const [index, recipe] of (pack.recipes ?? []).entries()) {
      if (pack.schemaVersion === 2 && recipe.roomTags?.length) {
        diagnostics.push({
          severity: "warning",
          code: "DEPRECATED_RECIPE_ROOM_TAGS",
          packId: pack.packId,
          path: `recipes[${index}].roomTags`,
          message: `配方 ${recipe.id} 的 roomTags 已废弃，请改用 allowedRoomIds。`,
        });
      }
    }
    return diagnostics;
  }

  private readJson(file: string): unknown {
    try {
      return JSON.parse(readFileSync(file, "utf8")) as unknown;
    } catch (error) {
      throw new ContentValidationError([
        `无法读取 ${file}：${error instanceof Error ? error.message : String(error)}`,
      ]);
    }
  }

  private readPackDirectory(directory: string): ContentPackData[] {
    return readdirSync(directory)
      .sort((left, right) => left.localeCompare(right, "en-US"))
      .flatMap(name => {
        const path = join(directory, name);
        if (statSync(path).isDirectory()) return [this.readDirectoryPack(path)];
        if (name.endsWith(".json")) {
          return [this.validatePackShape(this.readJson(path))];
        }
        return [];
      });
  }

  private readDirectoryPack(directory: string): ContentPackData {
    const manifest = this.readJson(join(directory, "manifest.json"));
    if (!isRecord(manifest) || !Array.isArray(manifest.contentFiles)) {
      throw new ContentValidationError([
        `目录内容包 ${directory} 的 manifest.json 必须声明 contentFiles。`,
      ]);
    }
    const merged: Record<string, unknown> = { ...manifest };
    for (const file of manifest.contentFiles.map(String)) {
      const target = resolve(directory, file);
      const root = `${resolve(directory)}${sep}`;
      if (!target.startsWith(root)) {
        throw new ContentValidationError([`内容文件不得离开内容包目录：${file}`]);
      }
      const content = this.readJson(target);
      if (!isRecord(content)) {
        throw new ContentValidationError([`内容文件必须是 JSON 对象：${file}`]);
      }
      for (const [key, value] of Object.entries(content)) {
        if (!Array.isArray(value)) continue;
        merged[key] = [...((merged[key] as unknown[] | undefined) ?? []), ...value];
      }
    }
    return this.validatePackShape(merged);
  }

  private validatePackShape(raw: unknown): ContentPackData {
    if (
      !isRecord(raw) ||
      ![1, 2].includes(Number(raw.schemaVersion)) ||
      typeof raw.packId !== "string" ||
      typeof raw.name !== "string"
    ) {
      throw new ContentValidationError([
        "内容包必须提供 schemaVersion=1 或 2、packId 和 name。",
      ]);
    }
    for (const key of [
      "items",
      "itemExtensions",
      "rooms",
      "roomExtensions",
      "realms",
      "realmExtensions",
      "techniques",
      "martialArts",
      "quests",
      "questExtensions",
      "academyCourses",
      "enemies",
      "expeditions",
      "expeditionExtensions",
      "companyIndustries",
      "legacyAliases",
      "breakthroughEvents",
      "glossary",
      "dialogues",
      "lootTables",
      "recipes",
      "craftingProfessions",
      "craftingProfessionExtensions",
      "encounters",
      "dynamicEvents",
      "worldEvents",
      "sectFacilities",
      "daoheartEvents",
      "tribulations",
      "localizations",
      "caveDwellings",
      "seasons",
      "gatheringZones",
      "alchemyProperties",
      "affixPools",
      "formations",
      "dailyCommissions",
      "productionOrders",
      "materialSources",
      "shopEconomies",
      "equipmentSets",
      "sectRoles",
      "sectLevels",
      "sectTasks",
      "sectResearch",
      "teamRaids",
      "worldBosses",
      "multiplayerEvents",
    ]) {
      if (raw[key] !== undefined && !Array.isArray(raw[key])) {
        throw new ContentValidationError([
          `内容包 ${raw.packId} 的 ${key} 必须是数组。`,
        ]);
      }
    }
    for (const key of ["dependencies", "optionalDependencies", "conflicts", "loadAfter", "contentFiles"]) {
      if (raw[key] !== undefined && !Array.isArray(raw[key])) {
        throw new ContentValidationError([
          `内容包 ${raw.packId} 的 ${key} 必须是数组。`,
        ]);
      }
    }
    for (const key of ["$schema", "packVersion", "gameVersion", "author", "license", "checksum"]) {
      if (raw[key] !== undefined && typeof raw[key] !== "string") {
        throw new ContentValidationError([
          `内容包 ${raw.packId} 的 ${key} 必须是字符串。`,
        ]);
      }
    }
    if (
      raw.schemaVersion === 2 &&
      (typeof raw.packVersion !== "string" || typeof raw.gameVersion !== "string")
    ) {
      throw new ContentValidationError([
        `Schema v2 内容包 ${raw.packId} 必须声明 packVersion 和 gameVersion。`,
      ]);
    }
    const legacyRoomConditions = raw.schemaVersion === 1;
    for (const extension of (raw.roomExtensions ?? []) as unknown[]) {
      if (
        !isRecord(extension) ||
        !isNonEmptyString(extension.roomId) ||
        (extension.entryConditions !== undefined &&
          (!Array.isArray(extension.entryConditions) ||
            extension.entryConditions.length === 0 ||
            !extension.entryConditions.every(condition =>
              legacyRoomConditions
                ? isLegacyRoomEntryCondition(condition)
                : isRoomEntryCondition(condition))))
      ) {
        throw new ContentValidationError([
          `内容包 ${raw.packId} 的 roomExtensions 准入条件字段不完整。`,
        ]);
      }
    }
    for (const room of (raw.rooms ?? []) as unknown[]) {
      if (
        isRecord(room) &&
        room.entryConditions !== undefined &&
        (!Array.isArray(room.entryConditions) ||
          !room.entryConditions.every(condition =>
            legacyRoomConditions
              ? isLegacyRoomEntryCondition(condition)
              : isRoomEntryCondition(condition)))
      ) {
        throw new ContentValidationError([
          `内容包 ${raw.packId} 的 rooms 准入条件字段不完整。`,
        ]);
      }
    }
    for (const extension of (raw.questExtensions ?? []) as unknown[]) {
      if (
        !isRecord(extension) ||
        !isNonEmptyString(extension.questId) ||
        (extension.title !== undefined && !isNonEmptyString(extension.title)) ||
        (extension.description !== undefined &&
          !isNonEmptyString(extension.description)) ||
        (extension.schedule !== undefined &&
          !isQuestSchedule(extension.schedule)) ||
        (extension.title === undefined &&
          extension.description === undefined &&
          extension.schedule === undefined &&
          extension.stepExtensions === undefined) ||
        (extension.stepExtensions !== undefined &&
          (!Array.isArray(extension.stepExtensions) ||
            !extension.stepExtensions.every((step) =>
              isRecord(step) &&
              isNonEmptyString(step.stepId) &&
              (step.type === undefined ||
                ["VISIT", "TALK", "PRACTICE", "MEDITATE", "INTERACT", "CRAFT", "COMBAT", "CHOOSE", "EVENT"].includes(String(step.type))) &&
              (step.target === undefined ||
                step.target === null ||
                isNonEmptyString(step.target)) &&
              (step.amount === undefined ||
                (Number.isSafeInteger(step.amount) && Number(step.amount) >= 1)) &&
              (step.text === undefined || isNonEmptyString(step.text)) &&
              [step.type, step.target, step.amount, step.text].some(
                (value) => value !== undefined,
              ),
            )))
      ) {
        throw new ContentValidationError([
          `内容包 ${raw.packId} 的 questExtensions 字段不完整。`,
        ]);
      }
    }
    for (const extension of (raw.expeditionExtensions ?? []) as unknown[]) {
      if (
        !isRecord(extension) ||
        !isNonEmptyString(extension.expeditionId) ||
        !Array.isArray(extension.stageExtensions) ||
        extension.stageExtensions.length === 0 ||
        !extension.stageExtensions.every((stage) =>
          isRecord(stage) &&
          isNonEmptyString(stage.stageId) &&
          Number.isSafeInteger(stage.extractionFailureBps) &&
          Number(stage.extractionFailureBps) >= 0 &&
          Number(stage.extractionFailureBps) <= 10_000,
        )
      ) {
        throw new ContentValidationError([
          `内容包 ${raw.packId} 的 expeditionExtensions 字段不完整。`,
        ]);
      }
    }
    if (raw.schemaVersion === 2) this.formalSchema.assert(raw);
    return raw as unknown as ContentPackData;
  }

  private validateShape(
    raw: unknown,
    options: { allowLegacyRoomEntryConditions?: boolean } = {},
  ): GameContentData {
    const problems: string[] = [];
    if (!isRecord(raw) || ![1, 2].includes(Number(raw.schemaVersion))) {
      throw new ContentValidationError(["schemaVersion 必须为 1 或 2。"]);
    }
    for (const key of [
      "items",
      "rooms",
      "realms",
      "techniques",
      "martialArts",
      "enemies",
      "expeditions",
      "companyIndustries",
      "legacyAliases",
      "breakthroughEvents",
      "glossary",
      "quests",
      "academyCourses",
    ]) {
      if (!Array.isArray(raw[key])) {
        problems.push(`${key} 必须是数组。`);
      }
    }
    for (const key of [
      "dialogues",
      "lootTables",
      "recipes",
      "craftingProfessions",
      "encounters",
      "dynamicEvents",
      "worldEvents",
      "sectFacilities",
      "daoheartEvents",
      "tribulations",
      "localizations",
      "caveDwellings",
      "seasons",
      "gatheringZones",
      "alchemyProperties",
      "affixPools",
      "formations",
      "dailyCommissions",
      "productionOrders",
      "materialSources",
      "shopEconomies",
      "equipmentSets",
      "sectRoles",
      "sectLevels",
      "sectTasks",
      "sectResearch",
      "teamRaids",
      "worldBosses",
      "multiplayerEvents",
    ]) {
      if (raw[key] === undefined) raw[key] = [];
      else if (!Array.isArray(raw[key])) problems.push(`${key} 必须是数组。`);
    }
    if (typeof raw.defaultRoomId !== "string") {
      problems.push("defaultRoomId 必须是字符串。");
    }
    if (problems.length) {
      throw new ContentValidationError(problems);
    }

    const data = raw as unknown as GameContentData;
    for (const item of data.items) {
      if (
        !isRecord(item) ||
        !isRecord(item.effect) ||
        ![item.id, item.name, item.unit, item.price, item.description].every(
          (value) => typeof value === "string",
        ) ||
        !["NONE", "ENERGY", "KNOWLEDGE", "RANK"].includes(
          String(item.effect.type),
        ) ||
        (item.category !== undefined &&
          !["CONSUMABLE", "EQUIPMENT", "MATERIAL", "KEY"].includes(
            String(item.category),
          )) ||
        (item.equipment !== undefined &&
          (!isRecord(item.equipment) ||
            !["WEAPON", "ARMOR", "ACCESSORY", "FOOTWEAR"].includes(
              String(item.equipment.slot),
            ) ||
            !isRecord(item.equipment.bonuses))) ||
        (item.gatheringTool !== undefined &&
          (!isRecord(item.gatheringTool) ||
            !Array.isArray(item.gatheringTool.professionIds) ||
            !item.gatheringTool.professionIds.every(id => typeof id === "string") ||
            !Number.isSafeInteger(item.gatheringTool.tier) ||
            item.gatheringTool.tier < 1))
      ) {
        problems.push("items 中存在字段不完整的物品。");
      }
    }
    for (const room of data.rooms) {
      if (
        !isRecord(room) ||
        ![room.id, room.areaId, room.name, room.description].every(
          (value) => typeof value === "string",
        ) ||
        typeof room.aura !== "number" ||
        typeof room.danger !== "number" ||
        !Array.isArray(room.exits) ||
        !Array.isArray(room.npcs) ||
        !Array.isArray(room.objects) ||
        (room.entryConditions !== undefined &&
          (!Array.isArray(room.entryConditions) ||
            !room.entryConditions.every(condition =>
              options.allowLegacyRoomEntryConditions
                ? isLegacyRoomEntryCondition(condition)
                : isRoomEntryCondition(condition)))) ||
        !room.exits.every(
          (exit) =>
            isRecord(exit) &&
            typeof exit.direction === "string" &&
            typeof exit.target === "string",
        ) ||
        ![...room.npcs, ...room.objects].every(
          (actor) =>
            isRecord(actor) &&
            typeof actor.id === "string" &&
            typeof actor.name === "string" &&
            typeof actor.description === "string",
        )
      ) {
        problems.push("rooms 中存在字段不完整的房间、出口或场景对象。");
      }
    }
    for (const realm of data.realms) {
      if (
        !isRecord(realm) ||
        typeof realm.id !== "string" ||
        typeof realm.name !== "string" ||
        typeof realm.order !== "number" ||
        !Array.isArray(realm.stages) ||
        !realm.stages.every((stage) => typeof stage === "string") ||
        (realm.breakthrough !== null && !isRecord(realm.breakthrough))
      ) {
        problems.push("realms 中存在字段不完整的境界。");
      }
    }
    for (const technique of data.techniques) {
      const kind = technique.kind ?? "PRIMARY";
      const activation = technique.activation;
      const bonuses = technique.combatBonuses;
      if (
        !isRecord(technique) ||
        ![
          technique.id,
          technique.name,
          technique.realmRequired,
          technique.description,
        ].every((value) => typeof value === "string") ||
        !["SWORD", "BODY", "MAGIC", "ALCHEMY", "ARTIFACT", "FORMATION", "TALISMAN", "BEAST", "GHOST", "TECHNOLOGY"].includes(String(technique.path)) ||
        !["PRIMARY", "ACTIVE", "PASSIVE"].includes(kind) ||
        typeof technique.efficiency !== "number" ||
        (activation !== undefined &&
          (!isRecord(activation) ||
            typeof activation.spiritualPowerCost !== "number" ||
            typeof activation.cooldownMinutes !== "number" ||
            typeof activation.durationMinutes !== "number")) ||
        (bonuses !== undefined && !isRecord(bonuses))
      ) {
        problems.push("techniques 中存在字段不完整的功法。");
      }
    }
    for (const martialArt of data.martialArts) {
      if (
        !isRecord(martialArt) ||
        ![
          martialArt.id,
          martialArt.name,
          martialArt.realmRequired,
          martialArt.description,
        ].every((value) => typeof value === "string") ||
        !["SWORD", "BODY", "MAGIC", "ALCHEMY", "ARTIFACT", "FORMATION", "TALISMAN", "BEAST", "GHOST", "TECHNOLOGY"].includes(String(martialArt.path)) ||
        typeof martialArt.energyCost !== "number" ||
        typeof martialArt.power !== "number"
      ) {
        problems.push("martialArts 中存在字段不完整的武技。");
      }
    }
    for (const enemy of data.enemies) {
      if (
        !isRecord(enemy) ||
        ![enemy.id, enemy.name, enemy.realmId, enemy.description].every(
          (value) => typeof value === "string",
        ) ||
        ![
          enemy.maxHealth,
          enemy.attack,
          enemy.spiritualPower,
          enemy.defense,
          enemy.speed,
        ].every((value) => typeof value === "number")
      ) {
        problems.push("enemies 中存在字段不完整的敌人。");
      }
    }
    for (const expedition of data.expeditions) {
      if (
        !isRecord(expedition) ||
        ![
          expedition.id,
          expedition.name,
          expedition.entryRoomId,
          expedition.realmRequired,
          expedition.description,
        ].every((value) => typeof value === "string") ||
        typeof expedition.durationMinutes !== "number" ||
        !Array.isArray(expedition.stages) ||
        !expedition.stages.every(
          (stage) =>
            isRecord(stage) &&
            typeof stage.id === "string" &&
            typeof stage.name === "string" &&
            typeof stage.description === "string" &&
            typeof stage.unlockMinute === "number" &&
            (typeof stage.danger === "number" ||
              typeof stage.extractionFailureBps === "number") &&
            (stage.danger === undefined || typeof stage.danger === "number") &&
            (stage.extractionFailureBps === undefined ||
              typeof stage.extractionFailureBps === "number") &&
            (stage.enemyId === undefined ||
              typeof stage.enemyId === "string") &&
            Array.isArray(stage.rewards) &&
            stage.rewards.every(
              (reward) =>
                isRecord(reward) &&
                typeof reward.itemId === "string" &&
                typeof reward.quantity === "number" &&
                typeof reward.chance === "number",
            ),
        )
      ) {
        problems.push("expeditions 中存在字段不完整的秘境。");
      }
    }
    for (const industry of data.companyIndustries) {
      if (
        !isRecord(industry) ||
        ![
          industry.id,
          industry.name,
          industry.minimumCapital,
          industry.description,
        ].every((value) => typeof value === "string") ||
        ![
          industry.cycleMinutes,
          industry.baseReturnBps,
          industry.riskBps,
        ].every((value) => typeof value === "number")
      ) {
        problems.push("companyIndustries 中存在字段不完整的行业。");
      }
    }
    for (const alias of data.legacyAliases) {
      if (
        !isRecord(alias) ||
        !["ITEM", "CURRENCY", "EDUCATION"].includes(String(alias.type)) ||
        typeof alias.legacyId !== "string" ||
        typeof alias.targetId !== "string"
      ) {
        problems.push("legacyAliases 中存在字段不完整的旧数据映射。");
      }
    }
    for (const event of data.breakthroughEvents) {
      if (
        !isRecord(event) ||
        ![
          event.id,
          event.fromRealmId,
          event.toRealmId,
          event.successText,
          event.failureText,
        ].every((value) => typeof value === "string") ||
        typeof event.chanceModifier !== "number"
      ) {
        problems.push("breakthroughEvents 中存在字段不完整的突破事件。");
      }
    }
    for (const entry of data.glossary) {
      if (
        !isRecord(entry) ||
        ![entry.id, entry.term, entry.description].every(
          (value) => typeof value === "string",
        ) ||
        !["WORLD", "ORGANIZATION", "CURRENCY", "REALM", "PLACE"].includes(
          String(entry.category),
        )
      ) {
        problems.push("glossary 中存在字段不完整的世界观词条。");
      }
    }
    for (const quest of data.quests) {
      if (
        !isRecord(quest) ||
        typeof quest.id !== "string" ||
        typeof quest.title !== "string" ||
        typeof quest.description !== "string" ||
        !["NORMAL", "LONG", "BRANCH", "GROUP", "SECT", "PRODUCTION", "DAILY", "WEEKLY", "WORLD"].includes(String(quest.category)) ||
        !Array.isArray(quest.steps) ||
        (quest.schedule !== undefined && !isQuestSchedule(quest.schedule)) ||
        !isRecord(quest.rewards) ||
        quest.steps.length === 0 ||
        !quest.steps.every(
          (step) =>
            isRecord(step) &&
            typeof step.id === "string" &&
            ["VISIT", "TALK", "PRACTICE", "MEDITATE", "INTERACT", "CRAFT", "COMBAT", "CHOOSE", "EVENT"].includes(
              String(step.type),
            ) &&
            typeof step.amount === "number" &&
            typeof step.text === "string",
        )
      ) {
        problems.push("quests 中存在字段不完整的任务、步骤或奖励。");
      }
    }
    for (const course of data.academyCourses) {
      if (
        !isRecord(course) ||
        ![
          course.id,
          course.name,
          course.knowledgeReward,
          course.description,
        ].every((value) => typeof value === "string") ||
        typeof course.energyCost !== "number"
      ) {
        problems.push("academyCourses 中存在字段不完整的课程。");
      }
    }
    for (const [section, entries] of Object.entries({
      dialogues: data.dialogues ?? [],
      lootTables: data.lootTables ?? [],
      recipes: data.recipes ?? [],
      craftingProfessions: data.craftingProfessions ?? [],
      encounters: data.encounters ?? [],
      dynamicEvents: data.dynamicEvents ?? [],
      worldEvents: data.worldEvents ?? [],
      sectFacilities: data.sectFacilities ?? [],
      daoheartEvents: data.daoheartEvents ?? [],
      tribulations: data.tribulations ?? [],
      localizations: data.localizations ?? [],
      caveDwellings: data.caveDwellings ?? [],
      seasons: data.seasons ?? [],
      gatheringZones: data.gatheringZones ?? [],
      alchemyProperties: data.alchemyProperties ?? [],
      affixPools: data.affixPools ?? [],
      formations: data.formations ?? [],
      dailyCommissions: data.dailyCommissions ?? [],
      productionOrders: data.productionOrders ?? [],
      materialSources: data.materialSources ?? [],
      shopEconomies: data.shopEconomies ?? [],
      equipmentSets: data.equipmentSets ?? [],
      sectRoles: data.sectRoles ?? [],
      sectLevels: data.sectLevels ?? [],
      sectTasks: data.sectTasks ?? [],
      sectResearch: data.sectResearch ?? [],
      teamRaids: data.teamRaids ?? [],
      worldBosses: data.worldBosses ?? [],
      multiplayerEvents: data.multiplayerEvents ?? [],
    })) {
      if (!entries.every(entry => isRecord(entry) && typeof entry.id === "string")) {
        problems.push(`${section} 中存在缺少 ID 的定义。`);
      }
    }
    for (const recipe of data.recipes ?? []) {
      if (
        typeof recipe.name !== "string" ||
        typeof recipe.professionId !== "string" ||
        typeof recipe.description !== "string" ||
        !Number.isSafeInteger(recipe.durationMinutes) ||
        !Array.isArray(recipe.inputs) ||
        !Array.isArray(recipe.outputs)
      ) problems.push(`配方 ${recipe.id} 的字段不完整。`);
    }
    for (const profession of data.craftingProfessions ?? []) {
      if (
        typeof profession.name !== "string" ||
        typeof profession.description !== "string" ||
        !["ALCHEMY", "ARTIFACT", "TALISMAN", "FORMATION", "HERBALISM", "COOKING", "CULTIVATION_PROGRAMMING"].includes(profession.category) ||
        (profession.levels !== undefined && !Array.isArray(profession.levels))
      ) problems.push(`生活职业 ${profession.id} 的字段不完整。`);
    }
    for (const event of data.dynamicEvents ?? []) {
      if (
        typeof event.name !== "string" ||
        typeof event.description !== "string" ||
        !isRecord(event.trigger) ||
        !Array.isArray(event.choices)
      ) problems.push(`动态事件 ${event.id} 的字段不完整。`);
    }
    for (const event of data.worldEvents ?? []) {
      if (
        typeof event.name !== "string" ||
        typeof event.description !== "string" ||
        !Array.isArray(event.phases)
      ) problems.push(`世界事件 ${event.id} 的字段不完整。`);
    }
    for (const cave of data.caveDwellings ?? []) {
      if (
        typeof cave.name !== "string" ||
        typeof cave.realmRequired !== "string" ||
        typeof cave.description !== "string" ||
        !Array.isArray(cave.levels) ||
        !cave.levels.every(level =>
          isRecord(level) &&
          typeof level.name === "string" &&
          typeof level.level === "number" &&
          isRecord(level.cost) &&
          typeof level.cost.currency === "string" &&
          typeof level.cost.amount === "string" &&
          typeof level.cultivationEfficiencyBps === "number",
        )
      ) problems.push(`洞府 ${cave.id} 的字段不完整。`);
    }
    for (const season of data.seasons ?? []) {
      const placement = season.placement;
      const decay = season.decay;
      const inheritance = season.inheritance;
      if (
        typeof season.name !== "string" ||
        typeof season.description !== "string" ||
        typeof season.current !== "boolean" ||
        ![season.startingPoints, season.winPoints, season.lossPoints].every(
          value => typeof value === "number",
        ) ||
        (season.startsAt !== undefined && typeof season.startsAt !== "string") ||
        (season.endsAt !== undefined && typeof season.endsAt !== "string") ||
        (placement !== undefined &&
          (!isRecord(placement) ||
            ![placement.matches, placement.winPoints, placement.lossPoints]
              .every(value => typeof value === "number"))) ||
        (season.divisions !== undefined &&
          (!Array.isArray(season.divisions) ||
            !season.divisions.every(division =>
              isRecord(division) &&
              typeof division.id === "string" &&
              typeof division.name === "string" &&
              typeof division.minimumPoints === "number",
            ))) ||
        (decay !== undefined &&
          (!isRecord(decay) ||
            ![decay.graceHours, decay.intervalHours, decay.pointsPerInterval, decay.minimumPoints]
              .every(value => typeof value === "number"))) ||
        (inheritance !== undefined &&
          (!isRecord(inheritance) ||
            ![inheritance.carryBps, inheritance.minimumPoints, inheritance.maximumPoints]
              .every(value => typeof value === "number"))) ||
        (season.questIds !== undefined && !Array.isArray(season.questIds)) ||
        (season.worldEventIds !== undefined && !Array.isArray(season.worldEventIds)) ||
        (season.worldBossIds !== undefined && !Array.isArray(season.worldBossIds)) ||
        (season.rewardTiers !== undefined && !Array.isArray(season.rewardTiers))
      ) problems.push(`赛季 ${season.id} 的字段不完整。`);
    }
    for (const zone of data.gatheringZones ?? []) {
      if (
        typeof zone.name !== "string" ||
        typeof zone.professionId !== "string" ||
        typeof zone.description !== "string" ||
        !Array.isArray(zone.roomIds) ||
        !Array.isArray(zone.nodes) ||
        !zone.nodes.every(node =>
          isRecord(node) &&
          typeof node.id === "string" &&
          typeof node.name === "string" &&
          typeof node.description === "string" &&
          typeof node.quantityMin === "number" &&
          typeof node.quantityMax === "number" &&
          typeof node.durationMinutes === "number",
        )
      ) problems.push(`采集区域 ${zone.id} 的字段不完整。`);
    }
    for (const property of data.alchemyProperties ?? []) {
      if (
        ![property.name, property.itemId, property.description].every(value => typeof value === "string") ||
        !["WARM", "COOL", "BALANCED", "TOXIC", "CATALYST"].includes(property.nature) ||
        typeof property.potency !== "number"
      ) problems.push(`药性 ${property.id} 的字段不完整。`);
    }
    for (const pool of data.affixPools ?? []) {
      if (
        typeof pool.name !== "string" ||
        typeof pool.description !== "string" ||
        !Array.isArray(pool.affixes) ||
        !Number.isSafeInteger(pool.rolls)
      ) problems.push(`词条池 ${pool.id} 的字段不完整。`);
    }
    for (const formation of data.formations ?? []) {
      if (
        typeof formation.name !== "string" ||
        typeof formation.description !== "string" ||
        !Array.isArray(formation.anchorItemIds) ||
        !Array.isArray(formation.teamEffects) ||
        !Number.isSafeInteger(formation.durationMinutes) ||
        !Number.isSafeInteger(formation.maxParticipants)
      ) problems.push(`阵法 ${formation.id} 的字段不完整。`);
    }
    for (const commission of data.dailyCommissions ?? []) {
      if (
        ![commission.name, commission.professionId, commission.orderId, commission.description]
          .every(value => typeof value === "string")
      ) problems.push(`日常委托 ${commission.id} 的字段不完整。`);
    }
    for (const order of data.productionOrders ?? []) {
      if (
        ![order.name, order.professionId, order.description].every(value => typeof value === "string") ||
        !["DAILY", "REPEATABLE"].includes(order.period) ||
        !Array.isArray(order.inputs) ||
        !isRecord(order.reward) ||
        !Number.isSafeInteger(order.proficiencyReward)
      ) problems.push(`生产订单 ${order.id} 的字段不完整。`);
    }
    for (const source of data.materialSources ?? []) {
      if (
        ![source.itemId, source.sourceId, source.description].every(value => typeof value === "string") ||
        !["GATHERING", "LOOT", "SHOP", "QUEST", "CRAFTING"].includes(source.sourceType)
      ) problems.push(`材料来源 ${source.id} 的字段不完整。`);
    }
    for (const economy of data.shopEconomies ?? []) {
      if (
        typeof economy.name !== "string" ||
        typeof economy.sinkReason !== "string" ||
        typeof economy.description !== "string" ||
        !Array.isArray(economy.itemIds) ||
        ![economy.supplyBps, economy.demandBps, economy.taxBps].every(Number.isSafeInteger)
      ) problems.push(`商店经济 ${economy.id} 的字段不完整。`);
    }
    for (const set of data.equipmentSets ?? []) {
      if (
        typeof set.name !== "string" ||
        typeof set.description !== "string" ||
        !Array.isArray(set.itemIds) ||
        !Array.isArray(set.bonuses)
      ) problems.push(`装备套装 ${set.id} 的字段不完整。`);
    }
    for (const role of data.sectRoles ?? []) {
      if (
        typeof role.name !== "string" ||
        typeof role.description !== "string" ||
        !Number.isSafeInteger(role.rank) ||
        !Array.isArray(role.permissions)
      ) problems.push(`宗门职位 ${role.id} 的字段不完整。`);
    }
    for (const level of data.sectLevels ?? []) {
      if (
        typeof level.name !== "string" ||
        typeof level.description !== "string" ||
        typeof level.experienceRequired !== "string" ||
        ![level.level, level.memberLimit, level.facilitySlots].every(Number.isSafeInteger)
      ) problems.push(`宗门等级 ${level.id} 的字段不完整。`);
    }
    for (const task of data.sectTasks ?? []) {
      if (
        typeof task.name !== "string" ||
        typeof task.description !== "string" ||
        !Number.isSafeInteger(task.levelRequired) ||
        !isRecord(task.objective) ||
        !isRecord(task.reward)
      ) problems.push(`宗门任务 ${task.id} 的字段不完整。`);
    }
    for (const research of data.sectResearch ?? []) {
      if (
        typeof research.name !== "string" ||
        typeof research.description !== "string" ||
        !Number.isSafeInteger(research.levelRequired) ||
        !Number.isSafeInteger(research.durationMinutes) ||
        !Array.isArray(research.prerequisites) ||
        !Array.isArray(research.costs) ||
        !Array.isArray(research.effects)
      ) problems.push(`宗门研究 ${research.id} 的字段不完整。`);
    }
    for (const raid of data.teamRaids ?? []) {
      if (
        typeof raid.name !== "string" ||
        typeof raid.description !== "string" ||
        typeof raid.entryRoomId !== "string" ||
        typeof raid.realmRequired !== "string" ||
        ![raid.minPlayers, raid.maxPlayers, raid.durationMinutes].every(Number.isSafeInteger) ||
        !Array.isArray(raid.stages)
      ) problems.push(`团队秘境 ${raid.id} 的字段不完整。`);
    }
    for (const boss of data.worldBosses ?? []) {
      if (
        typeof boss.name !== "string" ||
        typeof boss.description !== "string" ||
        typeof boss.enemyId !== "string" ||
        typeof boss.targetContribution !== "string" ||
        !Array.isArray(boss.roomIds) ||
        !isRecord(boss.rewards) ||
        ![boss.durationMinutes, boss.minActions, boss.actionCooldownSeconds].every(Number.isSafeInteger)
      ) problems.push(`世界首领 ${boss.id} 的字段不完整。`);
    }
    for (const event of data.multiplayerEvents ?? []) {
      if (
        typeof event.name !== "string" ||
        typeof event.description !== "string" ||
        typeof event.targetContribution !== "string" ||
        !Array.isArray(event.roomIds) ||
        !Array.isArray(event.allowedActions) ||
        !isRecord(event.rewards) ||
        ![event.durationMinutes, event.minActions, event.actionCooldownSeconds].every(Number.isSafeInteger)
      ) problems.push(`多人事件 ${event.id} 的字段不完整。`);
    }
    if (problems.length) {
      throw new ContentValidationError(problems);
    }
    return data;
  }

  private validateReferences(
    data: GameContentData,
    enforceReleaseQuotas: boolean,
    gameVersion: string,
    enforceRealmProgression: boolean,
    allowLegacyQuestEventTargets: boolean,
  ): void {
    const problems: string[] = [];
    const itemIds = uniqueIds("items", data.items, problems);
    const roomIds = uniqueIds("rooms", data.rooms, problems);
    const realmIds = uniqueIds("realms", data.realms, problems);
    const techniqueIds = uniqueIds("techniques", data.techniques, problems);
    uniqueIds("martialArts", data.martialArts, problems);
    const enemyIds = uniqueIds("enemies", data.enemies, problems);
    const expeditionIds = uniqueIds("expeditions", data.expeditions, problems);
    uniqueIds("companyIndustries", data.companyIndustries, problems);
    const questIds = uniqueIds("quests", data.quests, problems);
    uniqueIds("academyCourses", data.academyCourses, problems);
    uniqueIds("breakthroughEvents", data.breakthroughEvents, problems);
    uniqueIds("glossary", data.glossary, problems);
    const dialogues = data.dialogues ?? [];
    const lootTables = data.lootTables ?? [];
    const recipes = data.recipes ?? [];
    const professions = data.craftingProfessions ?? [];
    const encounters = data.encounters ?? [];
    const dynamicEvents = data.dynamicEvents ?? [];
    const worldEvents = data.worldEvents ?? [];
    const facilities = data.sectFacilities ?? [];
    const daoheartEvents = data.daoheartEvents ?? [];
    const tribulations = data.tribulations ?? [];
    const localizations = data.localizations ?? [];
    const caveDwellings = data.caveDwellings ?? [];
    const seasons = data.seasons ?? [];
    const gatheringZones = data.gatheringZones ?? [];
    const alchemyProperties = data.alchemyProperties ?? [];
    const affixPools = data.affixPools ?? [];
    const formations = data.formations ?? [];
    const commissions = data.dailyCommissions ?? [];
    const productionOrders = data.productionOrders ?? [];
    const materialSources = data.materialSources ?? [];
    const shopEconomies = data.shopEconomies ?? [];
    const equipmentSets = data.equipmentSets ?? [];
    const sectRoles = data.sectRoles ?? [];
    const sectLevels = data.sectLevels ?? [];
    const sectTasks = data.sectTasks ?? [];
    const sectResearch = data.sectResearch ?? [];
    const teamRaids = data.teamRaids ?? [];
    const worldBosses = data.worldBosses ?? [];
    const multiplayerEvents = data.multiplayerEvents ?? [];
    uniqueIds("dialogues", dialogues, problems);
    const lootTableIds = uniqueIds("lootTables", lootTables, problems);
    const recipeIds = uniqueIds("recipes", recipes, problems);
    const professionIds = uniqueIds("craftingProfessions", professions, problems);
    uniqueIds("encounters", encounters, problems);
    uniqueIds("dynamicEvents", dynamicEvents, problems);
    uniqueIds("worldEvents", worldEvents, problems);
    uniqueIds("sectFacilities", facilities, problems);
    uniqueIds("daoheartEvents", daoheartEvents, problems);
    uniqueIds("tribulations", tribulations, problems);
    uniqueIds("localizations", localizations, problems);
    uniqueIds("caveDwellings", caveDwellings, problems);
    uniqueIds("seasons", seasons, problems);
    uniqueIds("gatheringZones", gatheringZones, problems);
    const resourceNodeIds = uniqueIds(
      "resourceNodes",
      gatheringZones.flatMap(zone => zone.nodes),
      problems,
    );
    const alchemyPropertyIds = uniqueIds("alchemyProperties", alchemyProperties, problems);
    const affixPoolIds = uniqueIds("affixPools", affixPools, problems);
    const formationIds = uniqueIds("formations", formations, problems);
    uniqueIds("dailyCommissions", commissions, problems);
    const productionOrderIds = uniqueIds("productionOrders", productionOrders, problems);
    uniqueIds("materialSources", materialSources, problems);
    uniqueIds("shopEconomies", shopEconomies, problems);
    uniqueIds("equipmentSets", equipmentSets, problems);
    uniqueIds("sectRoles", sectRoles, problems);
    uniqueIds("sectLevels", sectLevels, problems);
    uniqueIds("sectTasks", sectTasks, problems);
    const sectResearchIds = uniqueIds("sectResearch", sectResearch, problems);
    const teamRaidIds = uniqueIds("teamRaids", teamRaids, problems);
    const worldBossIds = uniqueIds("worldBosses", worldBosses, problems);
    const multiplayerEventIds = uniqueIds("multiplayerEvents", multiplayerEvents, problems);
    const courseIds = new Set(data.academyCourses.map((course) => course.id));

    const npcIds = new Set(
      data.rooms.flatMap((room) => room.npcs.map((npc) => npc.id)),
    );
    const objectIds = new Set(
      data.rooms.flatMap((room) => room.objects.map((object) => object.id)),
    );
    const lootTablesById = new Map(lootTables.map((table) => [table.id, table]));
    const gatheringItemIds = gatheringZones.flatMap((zone) =>
      zone.nodes.flatMap((node) => {
        const table = node.lootTableId
          ? lootTablesById.get(node.lootTableId)
          : undefined;
        return [
          ...(node.itemId ? [node.itemId] : []),
          ...(table?.entries.map((entry) => entry.itemId) ?? []),
          ...(table?.pity ? [table.pity.guaranteedItemId] : []),
        ];
      }),
    );
    const craftIds = new Set([
      ...gatheringItemIds,
      ...recipeIds,
      ...productionOrderIds,
    ]);
    const combatIds = new Set([
      "ranked",
      ...data.expeditions.flatMap((expedition) =>
        expedition.stages.flatMap((stage) => stage.enemyId ? [stage.enemyId] : []),
      ),
    ]);
    const eventIds = new Set([
      ...expeditionIds,
      ...teamRaidIds,
      ...worldBossIds,
      ...multiplayerEventIds,
    ]);
    const questTargetReferences: QuestTargetReferences = {
      roomIds,
      techniqueIds,
      npcIds,
      objectIds,
      craftIds,
      combatIds,
      eventIds,
    };
    const normalizedDefaultRoomId = data.defaultRoomId
      .trim()
      .toLocaleLowerCase("en-US");
    const defaultRoom = data.rooms.find(room =>
      room.id.trim().toLocaleLowerCase("en-US") === normalizedDefaultRoomId,
    );
    if (!roomIds.has(normalizedDefaultRoomId)) {
      problems.push(`默认房间不存在：${data.defaultRoomId}`);
    } else if (
      (defaultRoom?.entryConditions?.length ?? 0) > 0 ||
      (defaultRoom?.activeTime !== undefined && defaultRoom.activeTime !== "ANY")
    ) {
      problems.push(`默认房间必须始终可进入：${data.defaultRoomId}`);
    }
    for (const item of data.items) {
      if (!/^\d+$/u.test(item.price) || BigInt(item.price) < 0n) {
        problems.push(`物品 ${item.id} 的价格无效。`);
      }
      const effectAmountValid =
        item.effect.type === "NONE" ||
        ((item.effect.type === "ENERGY" || item.effect.type === "RANK") &&
          Number.isSafeInteger(item.effect.amount) &&
          item.effect.amount > 0) ||
        (item.effect.type === "KNOWLEDGE" &&
          /^\d+$/u.test(item.effect.amount) &&
          BigInt(item.effect.amount) > 0n);
      if (!effectAmountValid) {
        problems.push(`物品 ${item.id} 的使用效果数值无效。`);
      }
      const category =
        item.category ??
        (item.effect.type === "NONE" ? "MATERIAL" : "CONSUMABLE");
      if (
        (category === "EQUIPMENT" && !item.equipment) ||
        (category !== "EQUIPMENT" && item.equipment) ||
        (category !== "CONSUMABLE" && item.effect.type !== "NONE") ||
        (category === "CONSUMABLE" && item.effect.type === "NONE")
      ) {
        problems.push(`物品 ${item.id} 的分类、装备数据或使用效果不一致。`);
      }
      if (item.equipment) {
        const bonuses = Object.values(item.equipment.bonuses);
        if (
          !bonuses.length ||
          bonuses.some(
            (value) =>
              typeof value !== "number" ||
              !Number.isSafeInteger(value) ||
              value < 0,
          )
        ) {
          problems.push(`装备 ${item.id} 的属性加成无效。`);
        }
      }
    }
    for (const room of data.rooms) {
      const directions = room.exits.map((exit) =>
        exit.direction.trim().toLocaleLowerCase("en-US"),
      );
      const actorIds = [...room.npcs, ...room.objects].map((actor) =>
        actor.id.trim().toLocaleLowerCase("en-US"),
      );
      if (
        new Set(directions).size !== directions.length ||
        new Set(actorIds).size !== actorIds.length
      ) {
        problems.push(`房间 ${room.id} 存在重复出口方向或场景对象 ID。`);
      }
      for (const exit of room.exits) {
        if (!roomIds.has(exit.target.trim().toLocaleLowerCase("en-US"))) {
          problems.push(`房间 ${room.id} 的出口目标不存在：${exit.target}`);
        }
      }
      const conditionKeys = new Set<string>();
      if ((room.entryConditions?.length ?? 0) > MAX_ROOM_ENTRY_CONDITIONS) {
        problems.push(
          `房间 ${room.id} 的准入条件超过上限 ${MAX_ROOM_ENTRY_CONDITIONS}。`,
        );
      }
      for (const condition of room.entryConditions ?? []) {
        const normalizedValue = condition.value
          .trim()
          .toLocaleLowerCase("en-US");
        const key = `${condition.type}:${normalizedValue}`;
        if (conditionKeys.has(key)) {
          problems.push(`房间 ${room.id} 重复声明准入条件：${key}`);
        }
        conditionKeys.add(key);
        const referenceExists =
          (condition.type === "REALM" && realmIds.has(normalizedValue)) ||
          (condition.type === "ITEM" && itemIds.has(normalizedValue)) ||
          (condition.type === "QUEST" && questIds.has(normalizedValue));
        if (!referenceExists) {
          problems.push(
            `房间 ${room.id} 的 ${condition.type} 准入目标不存在：${condition.value}`,
          );
        }
      }
    }
    const realmOrders = new Set<number>();
    for (const realm of data.realms) {
      if (
        !realm.stages.length ||
        !Number.isSafeInteger(realm.order) ||
        realm.order < 0 ||
        realmOrders.has(realm.order) ||
        (realm.breakthrough !== null &&
          (!/^\d+$/u.test(realm.breakthrough.cultivation) ||
            BigInt(realm.breakthrough.cultivation) < 1n ||
            !Number.isSafeInteger(realm.breakthrough.mind) ||
            realm.breakthrough.mind < 0 ||
            !Number.isSafeInteger(realm.breakthrough.body) ||
            realm.breakthrough.body < 0))
      ) {
        problems.push(`境界 ${realm.id} 的顺序或阶段无效。`);
      }
      realmOrders.add(realm.order);
    }
    for (const technique of data.techniques) {
      const kind = technique.kind ?? "PRIMARY";
      const bonusValues = Object.values(technique.combatBonuses ?? {});
      const bonusesValid =
        bonusValues.length > 0 &&
        bonusValues.every(value =>
          typeof value === "number" &&
          Number.isSafeInteger(value) &&
          value >= 0,
        );
      const activation = technique.activation;
      const activationValid =
        activation !== undefined &&
        Number.isSafeInteger(activation.spiritualPowerCost) &&
        activation.spiritualPowerCost > 0 &&
        Number.isSafeInteger(activation.cooldownMinutes) &&
        activation.cooldownMinutes > 0 &&
        Number.isSafeInteger(activation.durationMinutes) &&
        activation.durationMinutes > 0;
      if (
        !realmIds.has(technique.realmRequired) ||
        technique.efficiency <= 0 ||
        (kind === "ACTIVE" && (!activationValid || !bonusesValid)) ||
        (kind === "PASSIVE" && (activation !== undefined || !bonusesValid)) ||
        (kind === "PRIMARY" && activation !== undefined)
      ) {
        problems.push(`功法 ${technique.id} 的境界引用或效率无效。`);
      }
    }
    for (const martialArt of data.martialArts) {
      if (
        !realmIds.has(martialArt.realmRequired) ||
        (martialArt.techniqueRequired &&
          !techniqueIds.has(martialArt.techniqueRequired)) ||
        !Number.isSafeInteger(martialArt.energyCost) ||
        martialArt.energyCost < 0 ||
        !Number.isSafeInteger(martialArt.power) ||
        martialArt.power < 1
      ) {
        problems.push(`武技 ${martialArt.id} 的境界、功法引用或数值无效。`);
      }
    }
    for (const enemy of data.enemies) {
      if (
        !realmIds.has(enemy.realmId) ||
        (enemy.martialArtId &&
          !data.martialArts.some((art) => art.id === enemy.martialArtId)) ||
        enemy.maxHealth < 1 ||
        enemy.attack < 0 ||
        enemy.defense < 0 ||
        enemy.speed < 0
      ) {
        problems.push(`敌人 ${enemy.id} 的引用或数值无效。`);
      }
    }
    for (const expedition of data.expeditions) {
      if (
        !roomIds.has(expedition.entryRoomId) ||
        !realmIds.has(expedition.realmRequired) ||
        expedition.durationMinutes < 1 ||
        !expedition.stages.length
      ) {
        problems.push(`秘境 ${expedition.id} 的入口、境界或时长无效。`);
      }
      uniqueIds(
        `expedition:${expedition.id}:stages`,
        expedition.stages,
        problems,
      );
      for (const stage of expedition.stages) {
        const extractionRiskInvalid = semver.gte(gameVersion, "1.6.0")
          ? !Number.isSafeInteger(stage.extractionFailureBps) ||
            Number(stage.extractionFailureBps) < 0 ||
            Number(stage.extractionFailureBps) > 10_000
          : stage.extractionFailureBps !== undefined
            ? !Number.isSafeInteger(stage.extractionFailureBps) ||
              stage.extractionFailureBps < 0 ||
              stage.extractionFailureBps > 10_000
            : !Number.isFinite(stage.danger) ||
              Number(stage.danger) < 0 ||
              Number(stage.danger) > 20;
        if (
          (stage.enemyId && !enemyIds.has(stage.enemyId)) ||
          !Number.isSafeInteger(stage.unlockMinute) ||
          stage.unlockMinute < 0 ||
          extractionRiskInvalid ||
          stage.rewards.some(
            (reward) =>
              !itemIds.has(reward.itemId) ||
              !Number.isSafeInteger(reward.quantity) ||
              reward.quantity < 1 ||
              !Number.isFinite(reward.chance) ||
              reward.chance < 0 ||
              reward.chance > 1,
          )
        ) {
          problems.push(
            `秘境 ${expedition.id} 的阶段 ${stage.id} 引用或数值无效。`,
          );
        }
      }
    }
    for (const industry of data.companyIndustries) {
      if (
        !/^\d+$/u.test(industry.minimumCapital) ||
        industry.cycleMinutes < 1 ||
        industry.baseReturnBps < 0 ||
        industry.riskBps < 0
      ) {
        problems.push(`公司行业 ${industry.id} 的数值无效。`);
      }
    }
    const legacyAliasKeys = new Set<string>();
    for (const alias of data.legacyAliases) {
      const key = `${alias.type}:${alias.legacyId}`;
      if (legacyAliasKeys.has(key)) {
        problems.push(`旧数据映射重复定义：${key}`);
      }
      legacyAliasKeys.add(key);
      const targetExists =
        (alias.type === "ITEM" && itemIds.has(alias.targetId)) ||
        (alias.type === "CURRENCY" &&
          ["MUNDANE", "SPIRIT_STONE"].includes(alias.targetId)) ||
        (alias.type === "EDUCATION" && courseIds.has(alias.targetId));
      if (!targetExists) {
        problems.push(
          `旧数据映射 ${key} 的目标不存在或不受支持：${alias.targetId}`,
        );
      }
    }
    const breakthroughPairs = new Set<string>();
    const orderedRealms = [...data.realms].sort(
      (left, right) => left.order - right.order,
    );
    const nextRealmById = new Map(
      orderedRealms.slice(0, -1).map((realm, index) => [
        realm.id,
        orderedRealms[index + 1]!.id,
      ]),
    );
    for (const event of data.breakthroughEvents) {
      const pair = `${event.fromRealmId}:${event.toRealmId}`;
      if (
        !realmIds.has(event.fromRealmId) ||
        !realmIds.has(event.toRealmId) ||
        event.fromRealmId === event.toRealmId ||
        nextRealmById.get(event.fromRealmId) !== event.toRealmId ||
        event.chanceModifier < -0.5 ||
        event.chanceModifier > 0.5 ||
        breakthroughPairs.has(pair)
      ) {
        problems.push(`突破事件 ${event.id} 的境界、概率或路径无效。`);
      }
      breakthroughPairs.add(pair);
    }
    if (enforceRealmProgression) {
      for (const [index, realm] of orderedRealms.slice(0, -1).entries()) {
        const nextRealm = orderedRealms[index + 1]!;
        if (nextRealm.order !== realm.order + 1) {
          problems.push(
            `境界链在 ${realm.id} 之后不连续：下一个境界 ${nextRealm.id} 的 order 应为 ${realm.order + 1}。`,
          );
        }
        if (realm.breakthrough === null) {
          problems.push(
            `非最终境界 ${realm.id} 缺少进入 ${nextRealm.id} 的突破条件。`,
          );
        }
        if (!breakthroughPairs.has(`${realm.id}:${nextRealm.id}`)) {
          problems.push(
            `境界链 ${realm.id} -> ${nextRealm.id} 缺少相邻突破事件。`,
          );
        }
      }
    }
    for (const quest of data.quests) {
      if (quest.startRoom && !roomIds.has(quest.startRoom)) {
        problems.push(`任务 ${quest.id} 的起始房间不存在：${quest.startRoom}`);
      }
      uniqueIds(`quest:${quest.id}:steps`, quest.steps, problems);
      for (const step of quest.steps) {
        validateStepTarget(
          step,
          questTargetReferences,
          problems,
          quest.id,
          allowLegacyQuestEventTargets,
        );
      }
      for (const reward of quest.rewards.items ?? []) {
        if (!itemIds.has(reward.itemId) || reward.quantity < 1) {
          problems.push(`任务 ${quest.id} 的物品奖励无效：${reward.itemId}`);
        }
      }
      if ([quest.title, quest.description, ...quest.steps.map(step => step.text)]
        .some(containsTerminalControlCharacter)) {
        problems.push(`任务 ${quest.id} 的展示文本包含终端控制字符。`);
      }
      if (quest.schedule) {
        try {
          new Intl.DateTimeFormat("en-US", {
            timeZone: quest.schedule.timezone,
          }).format(new Date(0));
        } catch {
          problems.push(
            `任务 ${quest.id} 的周期时区无效：${quest.schedule.timezone}`,
          );
        }
        const expectedCategory = quest.schedule.period === "DAILY"
          ? "DAILY"
          : quest.schedule.period === "WEEKLY"
            ? "WEEKLY"
            : "WORLD";
        if (quest.category !== expectedCategory) {
          problems.push(
            `任务 ${quest.id} 的 ${quest.schedule.period} 周期与分类 ${quest.category} 不一致。`,
          );
        }
        if (quest.schedule.period === "SEASONAL" && !quest.schedule.seasonId) {
          problems.push(`任务 ${quest.id} 的 SEASONAL 周期必须绑定赛季。`);
        }
        if (quest.schedule.seasonId) {
          const season = seasons.find(candidate =>
            candidate.id === quest.schedule!.seasonId);
          const startsAt = Date.parse(season?.startsAt ?? "");
          const endsAt = Date.parse(season?.endsAt ?? "");
          if (!season) {
            problems.push(
              `任务 ${quest.id} 的周期赛季不存在：${quest.schedule.seasonId}`,
            );
          } else if (
            !Number.isFinite(startsAt) ||
            !Number.isFinite(endsAt) ||
            startsAt >= endsAt
          ) {
            problems.push(
              `任务 ${quest.id} 的周期赛季 ${season.id} 缺少有效起止时间。`,
            );
          } else if (!(season.questIds ?? []).includes(quest.id)) {
            problems.push(
              `任务 ${quest.id} 绑定赛季 ${season.id}，但未列入该赛季 questIds。`,
            );
          }
        }
      } else if (
        semver.gte(gameVersion, "1.6.0") &&
        ["DAILY", "WEEKLY", "WORLD"].includes(quest.category)
      ) {
        problems.push(`v1.6 周期任务 ${quest.id} 必须声明显式 schedule。`);
      }
    }
    for (const dialogue of dialogues) {
      const nodeIds = uniqueIds(`dialogue:${dialogue.id}:nodes`, dialogue.nodes ?? [], problems);
      if (!npcIds.has(dialogue.npcId) || !nodeIds.has(dialogue.startNodeId)) {
        problems.push(`对话 ${dialogue.id} 的 NPC 或起始节点不存在。`);
      }
      for (const node of dialogue.nodes ?? []) {
        uniqueIds(`dialogue:${dialogue.id}:node:${node.id}:choices`, node.choices ?? [], problems);
        for (const choice of node.choices ?? []) {
          if (choice.nextNodeId && !nodeIds.has(choice.nextNodeId)) {
            problems.push(`对话 ${dialogue.id} 的后续节点不存在：${choice.nextNodeId}`);
          }
        }
      }
    }
    for (const profession of professions) {
      const levels = [...(profession.levels ?? [])].sort(
        (left, right) => left.level - right.level,
      );
      if (
        levels.some((level, index) =>
          level.level !== index + 1 ||
          !Number.isSafeInteger(level.proficiencyRequired) ||
          level.proficiencyRequired < 0 ||
          !Number.isSafeInteger(level.successBonusBps) ||
          !Number.isSafeInteger(level.yieldBonusBps) ||
          level.successBonusBps < 0 ||
          level.yieldBonusBps < 0 ||
          (index > 0 && level.proficiencyRequired <= levels[index - 1]!.proficiencyRequired),
        )
      ) problems.push(`生活职业 ${profession.id} 的等级或熟练度规则无效。`);
    }
    for (const item of data.items) {
      if (
        item.gatheringTool &&
        item.gatheringTool.professionIds.some(id => !professionIds.has(id))
      ) problems.push(`采集工具 ${item.id} 引用了不存在的生活职业。`);
    }
    for (const table of lootTables) {
      if (
        !Number.isSafeInteger(table.rolls) ||
        table.rolls < 1 ||
        !Array.isArray(table.entries) ||
        table.entries.some(entry =>
          !itemIds.has(entry.itemId) ||
          entry.quantityMin < 1 ||
          entry.quantityMax < entry.quantityMin ||
          entry.chance < 0 ||
          entry.chance > 1,
        ) ||
        (table.pity !== undefined &&
          (!Number.isSafeInteger(table.pity.missesBeforeGuarantee) ||
            table.pity.missesBeforeGuarantee < 1 ||
            !itemIds.has(table.pity.guaranteedItemId)))
      ) problems.push(`掉落表 ${table.id} 的引用或数值无效。`);
    }
    for (const recipe of recipes) {
      const ingredients = [...recipe.inputs, ...recipe.outputs];
      const failureOutputs = recipe.failureOutputs ?? [];
      const qualityTiers = [...(recipe.qualityTiers ?? [])].sort(
        (left, right) => left.minimumRollBps - right.minimumRollBps,
      );
      uniqueIds(`recipe:${recipe.id}:qualityTiers`, qualityTiers, problems);
      if (
        !professionIds.has(recipe.professionId) ||
        recipe.durationMinutes < 1 ||
        !recipe.outputs.length ||
        [...ingredients, ...failureOutputs].some(
          entry => !itemIds.has(entry.itemId) || entry.quantity < 1,
        ) ||
        (recipe.toolItemId !== undefined && !itemIds.has(recipe.toolItemId)) ||
        (recipe.allowedRoomIds ?? []).some(roomId => !roomIds.has(roomId)) ||
        (recipe.proficiencyRequired !== undefined &&
          (!Number.isSafeInteger(recipe.proficiencyRequired) || recipe.proficiencyRequired < 0)) ||
        (recipe.baseSuccessBps !== undefined &&
          (!Number.isSafeInteger(recipe.baseSuccessBps) || recipe.baseSuccessBps < 0 || recipe.baseSuccessBps > 10_000)) ||
        (recipe.proficiencyGain !== undefined &&
          (!Number.isSafeInteger(recipe.proficiencyGain) || recipe.proficiencyGain < 1)) ||
        qualityTiers.some((tier, index) =>
          tier.minimumRollBps < 0 ||
          tier.minimumRollBps > 10_000 ||
          tier.outputMultiplierBps < 1 ||
          (index > 0 && tier.minimumRollBps === qualityTiers[index - 1]!.minimumRollBps),
        ) ||
        (recipe.alchemyPropertyIds ?? []).some(id => !alchemyPropertyIds.has(id)) ||
        (recipe.affixPoolId !== undefined && !affixPoolIds.has(recipe.affixPoolId)) ||
        (recipe.formationId !== undefined && !formationIds.has(recipe.formationId)) ||
        (recipe.talisman !== undefined &&
          (!Number.isSafeInteger(recipe.talisman.maxUses) ||
            recipe.talisman.maxUses < 1 ||
            !isRecord(recipe.talisman.effect)))
      ) problems.push(`配方 ${recipe.id} 的职业、物品或时长无效。`);
    }
    for (const encounter of encounters) {
      if (
        !realmIds.has(encounter.realmRequired) ||
        !encounter.enemyIds.length ||
        encounter.enemyIds.some(enemyId => !enemyIds.has(enemyId)) ||
        (encounter.lootTableId && !lootTableIds.has(encounter.lootTableId))
      ) problems.push(`战斗遭遇 ${encounter.id} 的引用无效。`);
    }
    for (const event of dynamicEvents) {
      if (
        event.durationMinutes < 1 ||
        event.trigger.chance < 0 ||
        event.trigger.chance > 1 ||
        (event.trigger.roomId && !roomIds.has(event.trigger.roomId)) ||
        !event.choices.length
      ) problems.push(`动态事件 ${event.id} 的触发条件或选项无效。`);
    }
    for (const event of worldEvents) {
      if (
        event.durationMinutes < 1 ||
        !event.phases.length ||
        event.phases.some(phase => phase.startsAfterMinutes < 0)
      ) problems.push(`世界事件 ${event.id} 的时长或阶段无效。`);
    }
    const supportedCurrencies = new Set([
      "MUNDANE",
      "SPIRIT_STONE",
      "NETWORK_CREDIT",
      "SECT_CONTRIBUTION",
      "MERIT",
      "INSPIRATION",
    ]);
    for (const zone of gatheringZones) {
      if (
        !professionIds.has(zone.professionId) ||
        !zone.roomIds.length ||
        zone.roomIds.some(roomId => !roomIds.has(roomId)) ||
        !zone.nodes.length ||
        zone.nodes.some(node =>
          (Boolean(node.itemId) === Boolean(node.lootTableId)) ||
          (node.itemId !== undefined && !itemIds.has(node.itemId)) ||
          (node.lootTableId !== undefined && !lootTableIds.has(node.lootTableId)) ||
          (node.toolItemId !== undefined && !itemIds.has(node.toolItemId)) ||
          !Number.isSafeInteger(node.quantityMin) ||
          !Number.isSafeInteger(node.quantityMax) ||
          node.quantityMin < 1 ||
          node.quantityMax < node.quantityMin ||
          !Number.isSafeInteger(node.durationMinutes) ||
          node.durationMinutes < 1 ||
          (node.proficiencyRequired !== undefined &&
            (!Number.isSafeInteger(node.proficiencyRequired) || node.proficiencyRequired < 0)) ||
          (node.successBps !== undefined &&
            (!Number.isSafeInteger(node.successBps) || node.successBps < 0 || node.successBps > 10_000)),
        )
      ) problems.push(`采集区域 ${zone.id} 的职业、房间、节点或产出无效。`);
    }
    for (const property of alchemyProperties) {
      if (
        !itemIds.has(property.itemId) ||
        !Number.isSafeInteger(property.potency) ||
        property.potency < 1 ||
        [...(property.compatibleWith ?? []), ...(property.conflictsWith ?? [])]
          .some(id => !alchemyPropertyIds.has(id) || id === property.id)
      ) problems.push(`药性 ${property.id} 的材料、效力或相互作用无效。`);
    }
    for (const pool of affixPools) {
      uniqueIds(`affixPool:${pool.id}:affixes`, pool.affixes, problems);
      if (
        !Number.isSafeInteger(pool.rolls) ||
        pool.rolls < 1 ||
        !pool.affixes.length ||
        pool.affixes.some(affix =>
          !Number.isSafeInteger(affix.weight) || affix.weight < 1 || !isRecord(affix.bonuses),
        )
      ) problems.push(`词条池 ${pool.id} 的抽取次数、权重或加成无效。`);
    }
    for (const formation of formations) {
      if (
        !formation.anchorItemIds.length ||
        formation.anchorItemIds.some(itemId => !itemIds.has(itemId)) ||
        formation.durationMinutes < 1 ||
        formation.maxParticipants < 1 ||
        !formation.teamEffects.length
      ) problems.push(`阵法 ${formation.id} 的阵眼、时长或团队效果无效。`);
    }
    for (const commission of commissions) {
      if (
        !professionIds.has(commission.professionId) ||
        !productionOrderIds.has(commission.orderId)
      ) problems.push(`日常委托 ${commission.id} 的职业或订单不存在。`);
    }
    for (const order of productionOrders) {
      if (
        !professionIds.has(order.professionId) ||
        !order.inputs.length ||
        order.inputs.some(input => !itemIds.has(input.itemId) || input.quantity < 1) ||
        !supportedCurrencies.has(order.reward.currency) ||
        !/^\d+$/u.test(order.reward.amount) ||
        BigInt(order.reward.amount) < 1n ||
        !Number.isSafeInteger(order.proficiencyReward) ||
        order.proficiencyReward < 0
      ) problems.push(`生产订单 ${order.id} 的职业、材料或奖励无效。`);
    }
    for (const source of materialSources) {
      const sourceExists =
        (source.sourceType === "GATHERING" && resourceNodeIds.has(source.sourceId)) ||
        (source.sourceType === "LOOT" && lootTableIds.has(source.sourceId)) ||
        (source.sourceType === "SHOP" && shopEconomies.some(item => item.id === source.sourceId)) ||
        (source.sourceType === "QUEST" && data.quests.some(item => item.id === source.sourceId)) ||
        (source.sourceType === "CRAFTING" && recipeIds.has(source.sourceId));
      if (!itemIds.has(source.itemId) || !sourceExists) {
        problems.push(`材料来源 ${source.id} 的物品或来源引用无效。`);
      }
    }
    const pricedItems = new Set<string>();
    for (const economy of shopEconomies) {
      if (
        !economy.itemIds.length ||
        economy.itemIds.some(itemId => !itemIds.has(itemId) || pricedItems.has(itemId)) ||
        economy.supplyBps < 1 ||
        economy.demandBps < 1 ||
        economy.taxBps < 0 ||
        economy.taxBps > 10_000 ||
        !economy.sinkReason.trim()
      ) problems.push(`商店经济 ${economy.id} 的物品、供需或税率无效。`);
      for (const itemId of economy.itemIds) pricedItems.add(itemId);
    }
    for (const set of equipmentSets) {
      const bonuses = [...set.bonuses].sort((left, right) => left.pieces - right.pieces);
      if (
        set.itemIds.length < 2 ||
        set.itemIds.some(itemId => !itemIds.has(itemId)) ||
        bonuses.some((bonus, index) =>
          !Number.isSafeInteger(bonus.pieces) ||
          bonus.pieces < 2 ||
          bonus.pieces > set.itemIds.length ||
          !isRecord(bonus.bonuses) ||
          (index > 0 && bonus.pieces === bonuses[index - 1]!.pieces),
        )
      ) problems.push(`装备套装 ${set.id} 的成员或分段加成无效。`);
    }
    const sectPermissions = new Set([
      "RECRUIT", "APPOINT", "ANNOUNCE", "WAREHOUSE_WITHDRAW", "BUILD",
      "RESEARCH", "TASK_MANAGE", "DIPLOMACY", "DISBAND",
    ]);
    for (const role of sectRoles) {
      if (
        role.rank < 0 ||
        !role.permissions.length ||
        role.permissions.some(permission => !sectPermissions.has(permission)) ||
        new Set(role.permissions).size !== role.permissions.length
      ) problems.push(`宗门职位 ${role.id} 的等级或权限无效。`);
    }
    const orderedSectLevels = [...sectLevels].sort((left, right) => left.level - right.level);
    if (
      orderedSectLevels.some((level, index) =>
        level.level !== index + 1 ||
        !/^\d+$/u.test(level.experienceRequired) ||
        level.memberLimit < 1 ||
        level.facilitySlots < 0 ||
        (index > 0 && BigInt(level.experienceRequired) <= BigInt(orderedSectLevels[index - 1]!.experienceRequired)),
      )
    ) problems.push("宗门等级必须连续，经验门槛递增且容量有效。");
    const worldActivityIds = new Set([
      ...worldBosses.map(boss => boss.id),
      ...multiplayerEvents.map(event => event.id),
    ]);
    for (const task of sectTasks) {
      const targetValid =
        task.objective.type === "CONTRIBUTION" ||
        (task.objective.type === "ITEM" && itemIds.has(task.objective.targetId ?? "")) ||
        (task.objective.type === "RAID" && teamRaidIds.has(task.objective.targetId ?? "")) ||
        (task.objective.type === "WORLD_EVENT" && worldActivityIds.has(task.objective.targetId ?? ""));
      if (
        !orderedSectLevels.some(level => level.level === task.levelRequired) ||
        !["DAILY", "WEEKLY", "REPEATABLE"].includes(task.period) ||
        !["CONTRIBUTION", "ITEM", "RAID", "WORLD_EVENT"].includes(task.objective.type) ||
        !Number.isSafeInteger(task.objective.amount) ||
        task.objective.amount < 1 ||
        !targetValid ||
        !/^\d+$/u.test(task.reward.experience) ||
        !/^\d+$/u.test(task.reward.contribution) ||
        Object.values(task.reward.resources ?? {}).some(amount => !/^\d+$/u.test(amount))
      ) problems.push(`宗门任务 ${task.id} 的等级、目标或奖励无效。`);
    }
    for (const research of sectResearch) {
      if (
        !orderedSectLevels.some(level => level.level === research.levelRequired) ||
        research.durationMinutes < 1 ||
        research.prerequisites.includes(research.id) ||
        research.prerequisites.some(id => !sectResearchIds.has(id)) ||
        research.costs.some(cost =>
          !supportedCurrencies.has(cost.currency) ||
          !/^\d+$/u.test(cost.amount) ||
          BigInt(cost.amount) < 1n,
        )
      ) problems.push(`宗门研究 ${research.id} 的等级、前置、时长或成本无效。`);
    }
    for (const raid of teamRaids) {
      if (
        !roomIds.has(raid.entryRoomId) ||
        !realmIds.has(raid.realmRequired) ||
        raid.minPlayers < 1 ||
        raid.maxPlayers < raid.minPlayers ||
        raid.maxPlayers > 8 ||
        raid.durationMinutes < 1 ||
        !raid.stages.length ||
        (raid.requiredRoles ?? []).some(role =>
          !["VANGUARD", "STRIKER", "SUPPORT", "FLEX"].includes(role)) ||
        raid.stages.some(stage =>
          !enemyIds.has(stage.enemyId) ||
          stage.targetContribution < 1 ||
          stage.maxRounds < 1 ||
          !stage.mechanics.length ||
          stage.rewards.some(reward =>
            !itemIds.has(reward.itemId) ||
            reward.quantity < 1 ||
            reward.chanceBps < 0 ||
            reward.chanceBps > 10_000,
          ),
        )
      ) problems.push(`团队秘境 ${raid.id} 的人数、阶段或引用无效。`);
    }
    const rewardValid = (reward: { mundane?: string; spiritStone?: string; items?: Array<{ itemId: string; quantity: number }> }) =>
      [reward.mundane, reward.spiritStone]
        .filter((amount): amount is string => amount !== undefined)
        .every(amount => /^\d+$/u.test(amount)) &&
      (reward.items ?? []).every(item => itemIds.has(item.itemId) && item.quantity > 0);
    for (const boss of worldBosses) {
      if (
        !enemyIds.has(boss.enemyId) ||
        !boss.roomIds.length ||
        boss.roomIds.some(roomId => !roomIds.has(roomId)) ||
        boss.durationMinutes < 1 ||
        !/^\d+$/u.test(boss.targetContribution) ||
        BigInt(boss.targetContribution) < 1n ||
        boss.minActions < 1 ||
        boss.actionCooldownSeconds < 0 ||
        !rewardValid(boss.rewards)
      ) problems.push(`世界首领 ${boss.id} 的区域、目标或奖励无效。`);
    }
    for (const event of multiplayerEvents) {
      if (
        !event.roomIds.length ||
        event.roomIds.some(roomId => !roomIds.has(roomId)) ||
        event.durationMinutes < 1 ||
        !/^\d+$/u.test(event.targetContribution) ||
        BigInt(event.targetContribution) < 1n ||
        event.minActions < 1 ||
        event.actionCooldownSeconds < 0 ||
        !event.allowedActions.length ||
        event.allowedActions.some(action => !["ATTACK", "DEFEND", "SUPPORT", "INTERACT"].includes(action)) ||
        !rewardValid(event.rewards)
      ) problems.push(`多人事件 ${event.id} 的区域、行动、目标或奖励无效。`);
    }
    for (const cave of caveDwellings) {
      const levels = [...cave.levels].sort((left, right) => left.level - right.level);
      if (
        !realmIds.has(cave.realmRequired) ||
        !levels.length ||
        levels.some((level, index) =>
          level.level !== index + 1 ||
          !supportedCurrencies.has(level.cost.currency) ||
          !/^\d+$/u.test(level.cost.amount) ||
          BigInt(level.cost.amount) < 1n ||
          !Number.isSafeInteger(level.cultivationEfficiencyBps) ||
          level.cultivationEfficiencyBps < 0,
        )
      ) problems.push(`洞府 ${cave.id} 的境界、等级、成本或效果无效。`);
    }
    const currentSeasons = seasons.filter(season => season.current);
    if (
      (seasons.length > 0 && currentSeasons.length !== 1) ||
      seasons.some(season =>
        !Number.isSafeInteger(season.startingPoints) ||
        season.startingPoints < 0 ||
        !Number.isSafeInteger(season.winPoints) ||
        season.winPoints < 1 ||
        !Number.isSafeInteger(season.lossPoints) ||
        season.lossPoints < 0,
      )
    ) problems.push("赛季必须且只能有一个当前定义，积分规则必须是有效整数。");
    const seasonRewardValid = (reward: SeasonDefinition["rollbackCompensation"]): boolean =>
      reward !== undefined &&
      ((reward.currencies?.length ?? 0) + (reward.items?.length ?? 0) > 0) &&
      (reward.currencies ?? []).every(entry =>
        supportedCurrencies.has(entry.currency) &&
        /^\d+$/u.test(entry.amount) &&
        BigInt(entry.amount) > 0n,
      ) &&
      new Set((reward.currencies ?? []).map(entry => entry.currency)).size ===
        (reward.currencies ?? []).length &&
      (reward.items ?? []).every(entry => itemIds.has(entry.itemId) && entry.quantity > 0);
    for (const season of seasons) {
      const divisions = [...(season.divisions ?? [])].sort(
        (left, right) => left.minimumPoints - right.minimumPoints,
      );
      const rewardTiers = [...(season.rewardTiers ?? [])].sort(
        (left, right) => left.minimumPoints - right.minimumPoints,
      );
      const startsAt = season.startsAt ? Date.parse(season.startsAt) : Number.NaN;
      const endsAt = season.endsAt ? Date.parse(season.endsAt) : Number.NaN;
      if (
        (season.startsAt !== undefined && !Number.isFinite(startsAt)) ||
        (season.endsAt !== undefined && !Number.isFinite(endsAt)) ||
        (Number.isFinite(startsAt) && Number.isFinite(endsAt) && startsAt >= endsAt) ||
        (season.placement !== undefined &&
          (!Number.isSafeInteger(season.placement.matches) ||
            season.placement.matches < 1 ||
            season.placement.matches > 20 ||
            !Number.isSafeInteger(season.placement.winPoints) ||
            season.placement.winPoints < 1 ||
            !Number.isSafeInteger(season.placement.lossPoints) ||
            season.placement.lossPoints < 0)) ||
        divisions.some((division, index) =>
          !Number.isSafeInteger(division.minimumPoints) ||
          division.minimumPoints < 0 ||
          (index > 0 && division.minimumPoints === divisions[index - 1]!.minimumPoints),
        ) ||
        new Set(divisions.map(division => division.id)).size !== divisions.length ||
        (season.decay !== undefined &&
          (!Number.isSafeInteger(season.decay.graceHours) ||
            season.decay.graceHours < 1 ||
            !Number.isSafeInteger(season.decay.intervalHours) ||
            season.decay.intervalHours < 1 ||
            !Number.isSafeInteger(season.decay.pointsPerInterval) ||
            season.decay.pointsPerInterval < 1 ||
            !Number.isSafeInteger(season.decay.minimumPoints) ||
            season.decay.minimumPoints < 0)) ||
        (season.inheritance !== undefined &&
          (!Number.isSafeInteger(season.inheritance.carryBps) ||
            season.inheritance.carryBps < 0 ||
            season.inheritance.carryBps > 10_000 ||
            !Number.isSafeInteger(season.inheritance.minimumPoints) ||
            !Number.isSafeInteger(season.inheritance.maximumPoints) ||
            season.inheritance.minimumPoints < 0 ||
            season.inheritance.maximumPoints < season.inheritance.minimumPoints)) ||
        (season.questIds ?? []).some(id => !data.quests.some(quest => quest.id === id)) ||
        (season.worldEventIds ?? []).some(id => !worldEvents.some(event => event.id === id)) ||
        (season.worldBossIds ?? []).some(id => !worldBosses.some(boss => boss.id === id)) ||
        rewardTiers.some((tier, index) =>
          !Number.isSafeInteger(tier.minimumPoints) ||
          tier.minimumPoints < 0 ||
          !seasonRewardValid(tier.rewards) ||
          (index > 0 && tier.minimumPoints === rewardTiers[index - 1]!.minimumPoints),
        ) ||
        new Set(rewardTiers.map(tier => tier.id)).size !== rewardTiers.length ||
        (season.rollbackCompensation !== undefined &&
          !seasonRewardValid(season.rollbackCompensation))
      ) problems.push(`赛季 ${season.id} 的时间、段位、衰减、继承、内容引用或奖励规则无效。`);
    }
    for (const facility of facilities) {
      if (
        facility.maxLevel < 1 ||
        (facility.levelRequired !== undefined &&
          !orderedSectLevels.some(level => level.level === facility.levelRequired)) ||
        (facility.buildMinutes !== undefined && facility.buildMinutes < 1) ||
        facility.costs.some(cost =>
          cost.level < 1 ||
          !supportedCurrencies.has(cost.currency) ||
          !/^\d+$/u.test(cost.amount),
        )
      ) problems.push(`宗门设施 ${facility.id} 的等级或成本无效。`);
    }
    for (const event of daoheartEvents) {
      if (!event.choices.length) problems.push(`道心事件 ${event.id} 没有选项。`);
    }
    for (const tribulation of tribulations) {
      if (
        !realmIds.has(tribulation.fromRealmId) ||
        !realmIds.has(tribulation.toRealmId) ||
        !tribulation.phases.length ||
        (tribulation.preparationItems ?? []).some(itemId => !itemIds.has(itemId))
      ) problems.push(`渡劫 ${tribulation.id} 的境界、阶段或物品引用无效。`);
    }
    for (const localization of localizations) {
      if (!localization.locale || !isRecord(localization.messages)) {
        problems.push(`本地化资源 ${localization.id} 无效。`);
      }
    }
    if (data.items.length < 20) {
      problems.push(
        `M2 至少需要 20 种物品，当前只有 ${data.items.length} 种。`,
      );
    }
    if (data.rooms.length < 8) {
      problems.push(`世界至少需要 8 个房间，当前有 ${data.rooms.length} 个。`);
    }
    if (
      data.techniques.length < 3 ||
      data.quests.filter((quest) => quest.category === "NORMAL").length < 5 ||
      data.quests.filter((quest) => quest.category === "LONG").length < 1
    ) {
      problems.push("M2 功法或任务内容配额未达标。");
    }
    const releaseVersion = semver.coerce(gameVersion)?.version ?? "1.0.0";
    if (enforceReleaseQuotas && semver.gte(releaseVersion, "1.2.0")) {
      const professionCategories = new Set(professions.map(item => item.category));
      if (
        data.rooms.length < 50 ||
        data.items.length < 100 ||
        data.techniques.length < 35 ||
        data.martialArts.length < 20 ||
        data.quests.length < 30 ||
        data.enemies.length < 10 ||
        data.expeditions.length < 3 ||
        recipes.length < 20 ||
        !(["ALCHEMY", "ARTIFACT", "TALISMAN", "FORMATION"] as const)
          .every(category => professionCategories.has(category))
      ) {
        problems.push("v1.2 地图、物品、功法、武技、任务、敌人、秘境、配方或生活职业内容配额未达标。");
      }
    }
    if (
      enforceReleaseQuotas &&
      semver.gte(releaseVersion, "1.3.0") &&
      (sectRoles.length < 4 ||
        sectLevels.length < 3 ||
        sectTasks.length < 3 ||
        sectResearch.length < 3 ||
        teamRaids.length < 2 ||
        worldBosses.length < 3 ||
        multiplayerEvents.length < 6)
    ) {
      problems.push("v1.3 宗门成长、团队秘境、世界首领或多人事件内容配额未达标。");
    }
    if (
      enforceReleaseQuotas &&
      semver.gte(releaseVersion, "1.5.0") &&
      (data.realms.length < 12 ||
        new Set(data.techniques.map(technique => technique.path)).size < 9 ||
        data.rooms.length < 80 ||
        data.items.length < 150 ||
        data.techniques.length < 50 ||
        data.martialArts.length < 30 ||
        data.quests.length < 45 ||
        data.enemies.length < 15 ||
        data.expeditions.length < 6 ||
        teamRaids.length < 3 ||
        worldBosses.length < 3 ||
        !(["ALCHEMY", "ARTIFACT", "TALISMAN", "FORMATION"] as const)
          .every(category => professions.some(profession => profession.category === category)) ||
        !caveDwellings.some(cave => cave.levels.length >= 3) ||
        seasons.length < 2 ||
        !seasons.some(season => !season.current) ||
        currentSeasons.length !== 1 ||
        seasons.some(season =>
          !season.startsAt ||
          !season.endsAt ||
          !season.placement ||
          !season.divisions?.length ||
          !season.decay ||
          !season.inheritance ||
          !season.questIds?.length ||
          !season.worldEventIds?.length ||
          !season.worldBossIds?.length ||
          !season.rewardTiers?.length ||
          !season.rollbackCompensation,
        ))
    ) {
      problems.push("v1.5 境界、修行方向、地图、物品、功法、武技、任务、秘境、团队、洞府或完整赛季内容配额未达标。");
    }
    if (
      enforceReleaseQuotas &&
      semver.lt(releaseVersion, "1.2.0") &&
      (data.rooms.length < 20 ||
        data.rooms.length > 30 ||
        data.items.length < 50 ||
        data.techniques.length < 5 ||
        data.quests.filter((quest) => quest.category === "NORMAL").length < 10 ||
        data.quests.filter((quest) => quest.category === "LONG").length < 3 ||
        data.expeditions.length < 1 ||
        caveDwellings.length < 1 ||
        currentSeasons.length !== 1)
    ) {
      problems.push("v1.0 地图、物品、功法、任务、秘境、洞府或赛季内容配额未达标。");
    }
    if (problems.length) {
      throw new ContentValidationError(problems);
    }
  }
}

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { ContentCatalog } from "./ContentCatalog.js";
import { ContentComposer } from "./ContentComposer.js";
import { ContentValidationError } from "./ContentValidationError.js";
import type {
  ContentPackData,
  GameContentData,
  QuestStepDefinition,
} from "./ContentTypes.js";
import { ContentPackResolver } from "./ContentPackResolver.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function validateStepTarget(
  step: QuestStepDefinition,
  roomIds: Set<string>,
  techniqueIds: Set<string>,
  npcIds: Set<string>,
  problems: string[],
  questId: string,
): void {
  if (step.amount < 1 || !Number.isSafeInteger(step.amount)) {
    problems.push(`任务 ${questId} 的步骤 ${step.id} 数量无效。`);
  }
  if (step.type === "VISIT" && (!step.target || !roomIds.has(step.target))) {
    problems.push(`任务 ${questId} 的 VISIT 目标不存在：${step.target}`);
  }
  if (
    step.type === "PRACTICE" &&
    (!step.target || !techniqueIds.has(step.target))
  ) {
    problems.push(`任务 ${questId} 的 PRACTICE 目标不存在：${step.target}`);
  }
  if (step.type === "TALK" && (!step.target || !npcIds.has(step.target))) {
    problems.push(`任务 ${questId} 的 TALK 目标不存在：${step.target}`);
  }
}

export class ContentLoader {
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
    return this.validateShape(this.readJson(join(directory, "game-content.json")));
  }

  readPacks(directory: string): ContentPackData[] {
    const packDirectory = join(directory, "packs");
    return existsSync(packDirectory) ? this.readPackDirectory(packDirectory) : [];
  }

  /** 直接导入内存数据结构；适合测试、编辑器、插件和未来管理后台。 */
  loadData(
    data: GameContentData,
    packs: readonly ContentPackData[] = [],
    options: { enforceReleaseQuotas?: boolean; gameVersion?: string } = {},
  ): ContentCatalog {
    const base = this.validateShape(data);
    const validatedPacks = packs.map((pack) => this.validatePackShape(pack));
    const orderedPacks = new ContentPackResolver().resolve(
      validatedPacks,
      options.gameVersion ?? "1.0.0",
    );
    const composed = new ContentComposer().compose(base, orderedPacks);
    const validated = this.validateShape(composed.data);
    this.validateReferences(validated, options.enforceReleaseQuotas ?? false);
    return new ContentCatalog(validated, composed.packs);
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
      raw.schemaVersion !== 1 ||
      typeof raw.packId !== "string" ||
      typeof raw.name !== "string"
    ) {
      throw new ContentValidationError([
        "内容包必须提供 schemaVersion=1、packId 和 name。",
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
      "academyCourses",
      "enemies",
      "expeditions",
      "companyIndustries",
      "legacyAliases",
      "breakthroughEvents",
      "glossary",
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
    for (const key of ["packVersion", "gameVersion", "author", "license", "checksum"]) {
      if (raw[key] !== undefined && typeof raw[key] !== "string") {
        throw new ContentValidationError([
          `内容包 ${raw.packId} 的 ${key} 必须是字符串。`,
        ]);
      }
    }
    return raw as unknown as ContentPackData;
  }

  private validateShape(raw: unknown): GameContentData {
    const problems: string[] = [];
    if (!isRecord(raw) || raw.schemaVersion !== 1) {
      throw new ContentValidationError(["schemaVersion 必须为 1。"]);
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
            !isRecord(item.equipment.bonuses)))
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
            typeof stage.danger === "number" &&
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
        !isRecord(quest.rewards) ||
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
      if (
        typeof season.name !== "string" ||
        typeof season.description !== "string" ||
        typeof season.current !== "boolean" ||
        ![season.startingPoints, season.winPoints, season.lossPoints].every(
          value => typeof value === "number",
        )
      ) problems.push(`赛季 ${season.id} 的字段不完整。`);
    }
    if (problems.length) {
      throw new ContentValidationError(problems);
    }
    return data;
  }

  private validateReferences(
    data: GameContentData,
    enforceReleaseQuotas: boolean,
  ): void {
    const problems: string[] = [];
    const itemIds = uniqueIds("items", data.items, problems);
    const roomIds = uniqueIds("rooms", data.rooms, problems);
    const realmIds = uniqueIds("realms", data.realms, problems);
    const techniqueIds = uniqueIds("techniques", data.techniques, problems);
    uniqueIds("martialArts", data.martialArts, problems);
    const enemyIds = uniqueIds("enemies", data.enemies, problems);
    uniqueIds("expeditions", data.expeditions, problems);
    uniqueIds("companyIndustries", data.companyIndustries, problems);
    uniqueIds("quests", data.quests, problems);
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
    uniqueIds("dialogues", dialogues, problems);
    const lootTableIds = uniqueIds("lootTables", lootTables, problems);
    uniqueIds("recipes", recipes, problems);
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
    const courseIds = new Set(data.academyCourses.map((course) => course.id));

    const npcIds = new Set(
      data.rooms.flatMap((room) => room.npcs.map((npc) => npc.id)),
    );
    if (!roomIds.has(data.defaultRoomId)) {
      problems.push(`默认房间不存在：${data.defaultRoomId}`);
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
        if (!roomIds.has(exit.target)) {
          problems.push(`房间 ${room.id} 的出口目标不存在：${exit.target}`);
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
        if (
          (stage.enemyId && !enemyIds.has(stage.enemyId)) ||
          stage.unlockMinute < 0 ||
          stage.danger < 0 ||
          stage.rewards.some(
            (reward) =>
              !itemIds.has(reward.itemId) ||
              reward.quantity < 1 ||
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
    for (const quest of data.quests) {
      if (quest.startRoom && !roomIds.has(quest.startRoom)) {
        problems.push(`任务 ${quest.id} 的起始房间不存在：${quest.startRoom}`);
      }
      uniqueIds(`quest:${quest.id}:steps`, quest.steps, problems);
      for (const step of quest.steps) {
        validateStepTarget(
          step,
          roomIds,
          techniqueIds,
          npcIds,
          problems,
          quest.id,
        );
      }
      for (const reward of quest.rewards.items ?? []) {
        if (!itemIds.has(reward.itemId) || reward.quantity < 1) {
          problems.push(`任务 ${quest.id} 的物品奖励无效：${reward.itemId}`);
        }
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
        )
      ) problems.push(`掉落表 ${table.id} 的引用或数值无效。`);
    }
    for (const recipe of recipes) {
      const ingredients = [...recipe.inputs, ...recipe.outputs];
      if (
        !professionIds.has(recipe.professionId) ||
        recipe.durationMinutes < 1 ||
        !recipe.outputs.length ||
        ingredients.some(entry => !itemIds.has(entry.itemId) || entry.quantity < 1) ||
        (recipe.toolItemId !== undefined && !itemIds.has(recipe.toolItemId))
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
    for (const facility of facilities) {
      if (
        facility.maxLevel < 1 ||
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
    if (
      enforceReleaseQuotas &&
      (data.rooms.length < 20 ||
        data.rooms.length > 30 ||
        data.items.length < 50 ||
        data.techniques.length < 5 ||
        data.quests.filter((quest) => quest.category === "NORMAL").length <
          10 ||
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

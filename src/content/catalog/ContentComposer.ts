import { ContentValidationError } from "./ContentValidationError.js";
import { MAX_ROOM_ENTRY_CONDITIONS } from "./ContentTypes.js";
import type {
  ContentPackData,
  GameContentData,
  LoadedContentPack,
  RoomActorDefinition,
  RoomDefinition,
  RoomEntryCondition,
  RoomExitDefinition,
  ItemDefinitionData,
  ExpeditionDefinition,
  QuestDefinition,
} from "./ContentTypes.js";

export interface ComposedContent {
  data: GameContentData;
  packs: LoadedContentPack[];
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function normalizedId(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}

function appendUnique<T>(
  section: string,
  target: T[],
  additions: readonly T[],
  idOf: (value: T) => string,
): void {
  const ids = new Set(target.map((value) => normalizedId(idOf(value))));
  for (const addition of additions) {
    const id = idOf(addition);
    const normalized = normalizedId(id);
    if (ids.has(normalized)) {
      throw new ContentValidationError([
        `内容包在 ${section} 中重复定义 ID：${id}`,
      ]);
    }
    ids.add(normalized);
    target.push(clone(addition));
  }
}

function appendDefinitions(
  section: string,
  target: Array<{ id: string }>,
  additions: readonly { id: string }[],
): void {
  appendUnique(section, target, additions, entry => entry.id);
}

function extendRoom(
  room: RoomDefinition,
  exits: RoomExitDefinition[],
  actors: {
    npcs: RoomActorDefinition[];
    objects: RoomActorDefinition[];
  },
  entryConditions: RoomEntryCondition[],
): void {
  appendUnique(
    `room:${room.id}:exits`,
    room.exits,
    exits,
    (exit) => exit.direction,
  );
  appendUnique(
    `room:${room.id}:npcs`,
    room.npcs,
    actors.npcs,
    (actor) => actor.id,
  );
  const existingConditions = new Set(
    (room.entryConditions ?? []).map(
      (condition) =>
        `${condition.type}:${normalizedId(condition.value)}`,
    ),
  );
  for (const condition of entryConditions) {
    const key = `${condition.type}:${normalizedId(condition.value)}`;
    if (existingConditions.has(key)) {
      throw new ContentValidationError([
        `房间 ${room.id} 重复声明准入条件：${key}`,
      ]);
    }
    existingConditions.add(key);
    (room.entryConditions ??= []).push(clone(condition));
  }
  if ((room.entryConditions?.length ?? 0) > MAX_ROOM_ENTRY_CONDITIONS) {
    throw new ContentValidationError([
      `房间 ${room.id} 的准入条件超过上限 ${MAX_ROOM_ENTRY_CONDITIONS}。`,
    ]);
  }
  appendUnique(
    `room:${room.id}:objects`,
    room.objects,
    actors.objects,
    (actor) => actor.id,
  );
}

function extendItem(
  item: ItemDefinitionData,
  extension: NonNullable<ContentPackData["itemExtensions"]>[number],
): void {
  if (extension.description !== undefined) item.description = extension.description;
  if (extension.effect !== undefined) item.effect = clone(extension.effect);
  if (extension.category !== undefined) item.category = extension.category;
  if (extension.equipment !== undefined)
    item.equipment = clone(extension.equipment);
  if (extension.purchasable !== undefined)
    item.purchasable = extension.purchasable;
}

function extendQuest(
  quest: QuestDefinition,
  extension: NonNullable<ContentPackData["questExtensions"]>[number],
  packId: string,
): void {
  if (extension.title !== undefined) quest.title = extension.title;
  if (extension.description !== undefined) {
    quest.description = extension.description;
  }
  if (extension.schedule !== undefined) {
    quest.schedule = clone(extension.schedule);
  }
  const stepExtensionIds = new Set<string>();
  for (const stepExtension of extension.stepExtensions ?? []) {
    const normalizedStepId = normalizedId(stepExtension.stepId);
    if (stepExtensionIds.has(normalizedStepId)) {
      throw new ContentValidationError([
        `任务 ${quest.id} 的步骤被重复扩展：${stepExtension.stepId}`,
      ]);
    }
    const step = quest.steps.find(
      (candidate) => normalizedId(candidate.id) === normalizedStepId,
    );
    if (!step) {
      throw new ContentValidationError([
        `内容包 ${packId} 扩展了任务 ${quest.id} 中不存在的步骤：${stepExtension.stepId}`,
      ]);
    }
    stepExtensionIds.add(normalizedStepId);
    if (stepExtension.type !== undefined) step.type = stepExtension.type;
    if (stepExtension.target === null) delete step.target;
    else if (stepExtension.target !== undefined)
      step.target = stepExtension.target;
    if (stepExtension.amount !== undefined) step.amount = stepExtension.amount;
    if (stepExtension.text !== undefined) step.text = stepExtension.text;
  }
}

function questExtensionClaims(
  extension: NonNullable<ContentPackData["questExtensions"]>[number],
): string[] {
  const questId = normalizedId(extension.questId);
  const claims: string[] = [];
  if (extension.title !== undefined) claims.push(`${questId}:title`);
  if (extension.description !== undefined) claims.push(`${questId}:description`);
  if (extension.schedule !== undefined) claims.push(`${questId}:schedule`);
  for (const step of extension.stepExtensions ?? []) {
    const stepId = normalizedId(step.stepId);
    for (const field of ["type", "target", "amount", "text"] as const) {
      if (step[field] !== undefined) {
        claims.push(`${questId}:step:${stepId}:${field}`);
      }
    }
  }
  return claims;
}

function extendExpedition(
  expedition: ExpeditionDefinition,
  extension: NonNullable<ContentPackData["expeditionExtensions"]>[number],
  packId: string,
): string[] {
  const stageIds = new Set<string>();
  const claims: string[] = [];
  for (const stageExtension of extension.stageExtensions ?? []) {
    const normalizedStageId = normalizedId(stageExtension.stageId);
    if (stageIds.has(normalizedStageId)) {
      throw new ContentValidationError([
        `秘境 ${expedition.id} 的阶段被重复扩展：${stageExtension.stageId}`,
      ]);
    }
    const stage = expedition.stages.find(
      (candidate) => normalizedId(candidate.id) === normalizedStageId,
    );
    if (!stage) {
      throw new ContentValidationError([
        `内容包 ${packId} 扩展了秘境 ${expedition.id} 中不存在的阶段：${stageExtension.stageId}`,
      ]);
    }
    stageIds.add(normalizedStageId);
    stage.extractionFailureBps = stageExtension.extractionFailureBps;
    claims.push(
      `${normalizedId(expedition.id)}:stage:${normalizedStageId}:extractionFailureBps`,
    );
  }
  return claims;
}

/** 纯数据组合器：不依赖文件系统，可直接用于测试、插件或后台编辑器。 */
export class ContentComposer {
  compose(
    base: GameContentData,
    packs: readonly ContentPackData[] = [],
  ): ComposedContent {
    const data = clone(base);
    const loadedPacks: LoadedContentPack[] = [];
    const packIds = new Set<string>();
    const professionExtensionIds = new Set<string>();
    const realmExtensionIds = new Set<string>();
    const questExtensionClaimsSeen = new Set<string>();
    const expeditionExtensionClaimsSeen = new Set<string>();

    for (const pack of packs) {
      const questExtensionIdsInPack = new Set<string>();
      const expeditionExtensionIdsInPack = new Set<string>();
      if (![1, 2].includes(pack.schemaVersion) || !pack.packId || !pack.name) {
        throw new ContentValidationError([
          "内容包必须提供 schemaVersion=1 或 2、packId 和 name。",
        ]);
      }
      const normalizedPackId = normalizedId(pack.packId);
      if (packIds.has(normalizedPackId)) {
        throw new ContentValidationError([`内容包 ID 重复：${pack.packId}`]);
      }
      packIds.add(normalizedPackId);
      appendUnique("items", data.items, pack.items ?? [], (item) => item.id);
      appendUnique("rooms", data.rooms, pack.rooms ?? [], (room) => room.id);
      appendUnique(
        "realms",
        data.realms,
        pack.realms ?? [],
        (realm) => realm.id,
      );
      appendUnique(
        "techniques",
        data.techniques,
        pack.techniques ?? [],
        (technique) => technique.id,
      );
      appendUnique(
        "martialArts",
        data.martialArts,
        pack.martialArts ?? [],
        (martialArt) => martialArt.id,
      );
      appendUnique(
        "enemies",
        data.enemies,
        pack.enemies ?? [],
        (enemy) => enemy.id,
      );
      appendUnique(
        "expeditions",
        data.expeditions,
        pack.expeditions ?? [],
        (expedition) => expedition.id,
      );
      appendUnique(
        "companyIndustries",
        data.companyIndustries,
        pack.companyIndustries ?? [],
        (industry) => industry.id,
      );
      appendUnique(
        "legacyAliases",
        data.legacyAliases,
        pack.legacyAliases ?? [],
        (alias) => `${alias.type}:${alias.legacyId}`,
      );
      appendUnique(
        "quests",
        data.quests,
        pack.quests ?? [],
        (quest) => quest.id,
      );
      appendUnique(
        "academyCourses",
        data.academyCourses,
        pack.academyCourses ?? [],
        (course) => course.id,
      );

      appendUnique(
        "breakthroughEvents",
        data.breakthroughEvents,
        pack.breakthroughEvents ?? [],
        (event) => event.id,
      );
      appendUnique(
        "glossary",
        data.glossary,
        pack.glossary ?? [],
        (entry) => entry.id,
      );
      for (const section of [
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
      ] as const) {
        const target = (data[section] ??= []);
        appendDefinitions(
          section,
          target as Array<{ id: string }>,
          (pack[section] ?? []) as Array<{ id: string }>,
        );
      }

      for (const extension of pack.itemExtensions ?? []) {
        const item = data.items.find(
          (candidate) => candidate.id === extension.itemId,
        );
        if (!item) {
          throw new ContentValidationError([
            `内容包 ${pack.packId} 扩展了不存在的物品：${extension.itemId}`,
          ]);
        }
        extendItem(item, extension);
      }

      for (const extension of pack.realmExtensions ?? []) {
        const normalizedRealmId = normalizedId(extension.realmId);
        if (realmExtensionIds.has(normalizedRealmId)) {
          throw new ContentValidationError([
            `境界被重复扩展：${extension.realmId}`,
          ]);
        }
        const realm = data.realms.find(
          (candidate) => normalizedId(candidate.id) === normalizedRealmId,
        );
        if (!realm) {
          throw new ContentValidationError([
            `内容包 ${pack.packId} 扩展了不存在的境界：${extension.realmId}`,
          ]);
        }
        realmExtensionIds.add(normalizedRealmId);
        realm.breakthrough = clone(extension.breakthrough);
      }

      for (const extension of pack.questExtensions ?? []) {
        const normalizedQuestId = normalizedId(extension.questId);
        if (questExtensionIdsInPack.has(normalizedQuestId)) {
          throw new ContentValidationError([
            `内容包 ${pack.packId} 重复声明任务扩展：${extension.questId}`,
          ]);
        }
        const quest = data.quests.find(
          (candidate) => normalizedId(candidate.id) === normalizedQuestId,
        );
        if (!quest) {
          throw new ContentValidationError([
            `内容包 ${pack.packId} 扩展了不存在的任务：${extension.questId}`,
          ]);
        }
        const claims = questExtensionClaims(extension);
        if (!claims.length) {
          throw new ContentValidationError([
            `任务扩展没有可应用字段：${extension.questId}`,
          ]);
        }
        const duplicateClaim = claims.find((claim) =>
          questExtensionClaimsSeen.has(claim),
        );
        if (duplicateClaim) {
          throw new ContentValidationError([
            `任务扩展字段重复：${duplicateClaim}`,
          ]);
        }
        questExtensionIdsInPack.add(normalizedQuestId);
        for (const claim of claims) questExtensionClaimsSeen.add(claim);
        extendQuest(quest, extension, pack.packId);
      }

      for (const extension of pack.expeditionExtensions ?? []) {
        const normalizedExpeditionId = normalizedId(extension.expeditionId);
        if (expeditionExtensionIdsInPack.has(normalizedExpeditionId)) {
          throw new ContentValidationError([
            `内容包 ${pack.packId} 重复声明秘境扩展：${extension.expeditionId}`,
          ]);
        }
        const expedition = data.expeditions.find(
          (candidate) => normalizedId(candidate.id) === normalizedExpeditionId,
        );
        if (!expedition) {
          throw new ContentValidationError([
            `内容包 ${pack.packId} 扩展了不存在的秘境：${extension.expeditionId}`,
          ]);
        }
        const candidate = clone(expedition);
        const claims = extendExpedition(candidate, extension, pack.packId);
        if (!claims.length) {
          throw new ContentValidationError([
            `秘境扩展没有可应用阶段：${extension.expeditionId}`,
          ]);
        }
        const duplicateClaim = claims.find((claim) =>
          expeditionExtensionClaimsSeen.has(claim),
        );
        if (duplicateClaim) {
          throw new ContentValidationError([
            `秘境扩展字段重复：${duplicateClaim}`,
          ]);
        }
        expeditionExtensionIdsInPack.add(normalizedExpeditionId);
        for (const claim of claims) expeditionExtensionClaimsSeen.add(claim);
        expedition.stages = candidate.stages;
      }

      for (const extension of pack.roomExtensions ?? []) {
        const normalizedRoomId = normalizedId(extension.roomId);
        const room = data.rooms.find(
          (candidate) => normalizedId(candidate.id) === normalizedRoomId,
        );
        if (!room) {
          throw new ContentValidationError([
            `内容包 ${pack.packId} 扩展了不存在的房间：${extension.roomId}`,
          ]);
        }
        extendRoom(room, extension.exits ?? [], {
          npcs: extension.npcs ?? [],
          objects: extension.objects ?? [],
        }, extension.entryConditions ?? []);
      }
      for (const extension of pack.craftingProfessionExtensions ?? []) {
        const normalizedProfessionId = normalizedId(extension.professionId);
        if (professionExtensionIds.has(normalizedProfessionId)) {
          throw new ContentValidationError([
            `生活职业被重复扩展：${extension.professionId}`,
          ]);
        }
        const profession = data.craftingProfessions?.find(candidate =>
          normalizedId(candidate.id) === normalizedProfessionId,
        );
        if (!profession) {
          throw new ContentValidationError([
            `内容包 ${pack.packId} 扩展了不存在的生活职业：${extension.professionId}`,
          ]);
        }
        professionExtensionIds.add(normalizedProfessionId);
        profession.levels = clone(extension.levels);
      }
      loadedPacks.push({
        id: pack.packId,
        schemaVersion: pack.schemaVersion,
        version: pack.packVersion ?? "1.0.0",
        name: pack.name,
        description: pack.description,
        checksum: pack.checksum,
        author: pack.author,
        license: pack.license,
        enabled: true,
      });
    }
    return { data, packs: loadedPacks };
  }
}

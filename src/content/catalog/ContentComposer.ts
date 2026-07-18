import { ContentValidationError } from "./ContentValidationError.js";
import type {
  ContentPackData,
  GameContentData,
  LoadedContentPack,
  RoomActorDefinition,
  RoomDefinition,
  RoomExitDefinition,
  ItemDefinitionData,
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

    for (const pack of packs) {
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

      for (const extension of pack.roomExtensions ?? []) {
        const room = data.rooms.find(
          (candidate) => candidate.id === extension.roomId,
        );
        if (!room) {
          throw new ContentValidationError([
            `内容包 ${pack.packId} 扩展了不存在的房间：${extension.roomId}`,
          ]);
        }
        extendRoom(room, extension.exits ?? [], {
          npcs: extension.npcs ?? [],
          objects: extension.objects ?? [],
        });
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

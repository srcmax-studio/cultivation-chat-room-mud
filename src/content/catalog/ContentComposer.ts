import { ContentValidationError } from "./ContentValidationError.js";
import type {
  ContentPackData,
  GameContentData,
  LoadedContentPack,
  RoomActorDefinition,
  RoomDefinition,
  RoomExitDefinition,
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

/** 纯数据组合器：不依赖文件系统，可直接用于测试、插件或后台编辑器。 */
export class ContentComposer {
  compose(
    base: GameContentData,
    packs: readonly ContentPackData[] = [],
  ): ComposedContent {
    const data = clone(base);
    const loadedPacks: LoadedContentPack[] = [];
    const packIds = new Set<string>();

    for (const pack of packs) {
      if (pack.schemaVersion !== 1 || !pack.packId || !pack.name) {
        throw new ContentValidationError([
          "内容包必须提供 schemaVersion=1、packId 和 name。",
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
      loadedPacks.push({
        id: pack.packId,
        name: pack.name,
        description: pack.description,
      });
    }
    return { data, packs: loadedPacks };
  }
}

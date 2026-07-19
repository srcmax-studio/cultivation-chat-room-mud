import { ContentValidationError } from "./ContentValidationError.js";
import type {
  ContentPackData,
  GameContentData,
  RoomEntryCondition,
} from "./ContentTypes.js";

interface LegacyRoomEntryCondition {
  type: unknown;
  value: unknown;
  key?: unknown;
  operator?: unknown;
}

export interface LegacyRoomEntryConversion {
  packId: string;
  roomId: string;
  originalValue: string;
  normalizedValue: string;
}

export interface LegacyContentNormalization {
  base?: GameContentData;
  packs: ContentPackData[];
  conversions: LegacyRoomEntryConversion[];
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function containers(content: Pick<ContentPackData, "rooms" | "roomExtensions">): Array<{
  roomId: string;
  value: Record<string, unknown>;
}> {
  return [
    ...((content.rooms ?? []) as unknown[]).flatMap(value => {
      const candidate = record(value);
      return candidate && typeof candidate.id === "string"
        ? [{ roomId: candidate.id, value: candidate }]
        : [];
    }),
    ...((content.roomExtensions ?? []) as unknown[]).flatMap(value => {
      const candidate = record(value);
      return candidate && typeof candidate.roomId === "string"
        ? [{ roomId: candidate.roomId, value: candidate }]
        : [];
    }),
  ];
}

function numericRealmOrder(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  }
  if (typeof value === "string" && /^\d+$/u.test(value.trim())) {
    const order = Number(value.trim());
    return Number.isSafeInteger(order) ? order : undefined;
  }
  return undefined;
}

/**
 * 将 Schema v1 曾允许的房间条件归一化为严格的稳定 ID 结构。
 * 未支持的条件不会恢复旧运行时的静默放行行为。
 */
export function normalizeLegacyRoomEntryConditions(
  base: GameContentData | undefined,
  input: readonly ContentPackData[],
): LegacyContentNormalization {
  const normalizedBase = base
    ? structuredClone(base) as GameContentData
    : undefined;
  const packs = structuredClone(input) as ContentPackData[];
  const realms = [
    ...(normalizedBase?.realms ?? []),
    ...packs.flatMap(pack => pack.realms ?? []),
  ];
  const realmByOrder = new Map(realms.map(realm => [realm.order, realm.id]));
  const realmIds = new Map(realms.map(realm => [
    realm.id.trim().toLocaleLowerCase("en-US"),
    realm.id,
  ]));
  const itemIds = new Map([
    ...(normalizedBase?.items ?? []),
    ...packs.flatMap(pack => pack.items ?? []),
  ].map(item => [
    item.id.trim().toLocaleLowerCase("en-US"),
    item.id,
  ]));
  const questIds = new Map([
    ...(normalizedBase?.quests ?? []),
    ...packs.flatMap(pack => pack.quests ?? []),
  ].map(quest => [
    quest.id.trim().toLocaleLowerCase("en-US"),
    quest.id,
  ]));
  const conversions: LegacyRoomEntryConversion[] = [];

  const sources: Array<{
    packId: string;
    schemaVersion: number;
    content: Pick<ContentPackData, "rooms" | "roomExtensions">;
  }> = [
    ...(normalizedBase ? [{
      packId: "game-content",
      schemaVersion: normalizedBase.schemaVersion,
      content: normalizedBase,
    }] : []),
    ...packs.map(pack => ({
      packId: pack.packId,
      schemaVersion: pack.schemaVersion,
      content: pack,
    })),
  ];
  for (const source of sources) {
    if (source.schemaVersion !== 1) continue;
    for (const { roomId, value } of containers(source.content)) {
      if (!Array.isArray(value.entryConditions)) continue;
      value.entryConditions = value.entryConditions.map(raw => {
        const condition = raw as LegacyRoomEntryCondition;
        const type = String(condition.type) as RoomEntryCondition["type"];
        if (!['REALM', 'ITEM', 'QUEST'].includes(type)) {
          throw new ContentValidationError([
            `LEGACY_ROOM_CONDITION_UNSUPPORTED：内容源 ${source.packId} 的房间 ${roomId} 使用未支持条件 ${String(condition.type)}。`,
          ]);
        }
        if (type !== "REALM") {
          const rawValue = String(condition.value).trim();
          const ids = type === "ITEM" ? itemIds : questIds;
          const normalizedValue = ids.get(
            rawValue.toLocaleLowerCase("en-US"),
          ) ?? rawValue;
          if (
            normalizedValue !== String(condition.value) ||
            condition.key !== undefined ||
            condition.operator !== undefined
          ) {
            conversions.push({
              packId: source.packId,
              roomId,
              originalValue: String(condition.value),
              normalizedValue,
            });
          }
          return { type, value: normalizedValue };
        }

        const rawValue = String(condition.value).trim();
        const exactRealm = realmIds.get(rawValue.toLocaleLowerCase("en-US"));
        const order = exactRealm ? undefined : numericRealmOrder(condition.value);
        const normalizedValue = exactRealm ?? (order === undefined
          ? rawValue
          : realmByOrder.get(order));
        if (!normalizedValue) {
          throw new ContentValidationError([
            `内容源 ${source.packId} 的房间 ${roomId} 引用了不存在的旧境界顺序：${rawValue}`,
          ]);
        }
        if (
          normalizedValue !== String(condition.value) ||
          condition.key !== undefined ||
          condition.operator !== undefined
        ) {
          conversions.push({
            packId: source.packId,
            roomId,
            originalValue: String(condition.value),
            normalizedValue,
          });
        }
        return { type, value: normalizedValue };
      });
    }
  }
  return { base: normalizedBase, packs, conversions };
}

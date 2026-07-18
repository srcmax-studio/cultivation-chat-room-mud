import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  RoomDefinition,
  RoomEntryCondition,
} from "../../content/catalog/ContentTypes.js";

export interface RoomEntryState {
  realmId: string;
  itemIds: ReadonlySet<string>;
  completedQuestIds: ReadonlySet<string>;
}

export interface RoomEntryFailure {
  condition: RoomEntryCondition;
  code:
    | "ROOM_REALM_REQUIRED"
    | "ROOM_ITEM_REQUIRED"
    | "ROOM_QUEST_REQUIRED"
    | "ROOM_CONDITION_UNSUPPORTED";
}

export interface RoomReachability {
  reachable: ReadonlySet<string>;
  blockers: ReadonlyMap<string, readonly RoomEntryFailure[]>;
}

function normalized(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}

export class RoomEntryPolicy {
  failures(
    catalog: ContentCatalog,
    room: RoomDefinition,
    state: RoomEntryState,
  ): RoomEntryFailure[] {
    const actualRealmOrder = catalog.getRealm(state.realmId)?.order ?? -1;
    const itemIds = new Set([...state.itemIds].map(normalized));
    const completedQuestIds = new Set(
      [...state.completedQuestIds].map(normalized),
    );
    const failures: RoomEntryFailure[] = [];
    for (const condition of room.entryConditions ?? []) {
      switch (condition.type) {
        case "REALM": {
          const required = catalog.getRealm(condition.value);
          if (!required || actualRealmOrder < required.order) {
            failures.push({ condition, code: "ROOM_REALM_REQUIRED" });
          }
          break;
        }
        case "ITEM":
          if (!itemIds.has(normalized(condition.value))) {
            failures.push({ condition, code: "ROOM_ITEM_REQUIRED" });
          }
          break;
        case "QUEST":
          if (!completedQuestIds.has(normalized(condition.value))) {
            failures.push({ condition, code: "ROOM_QUEST_REQUIRED" });
          }
          break;
        default:
          failures.push({
            condition,
            code: "ROOM_CONDITION_UNSUPPORTED",
          });
      }
    }
    return failures;
  }

  reachable(catalog: ContentCatalog, state: RoomEntryState): RoomReachability {
    const reachable = new Set<string>([catalog.defaultRoomId]);
    const pending = [catalog.defaultRoomId];
    const blockers = new Map<string, RoomEntryFailure[]>();
    while (pending.length) {
      const current = catalog.getRoom(pending.shift()!);
      for (const exit of current?.exits ?? []) {
        const destination = catalog.getRoom(exit.target);
        if (!destination || reachable.has(destination.id)) continue;
        const failures = this.failures(catalog, destination, state);
        if (failures.length) {
          blockers.set(destination.id, failures);
          continue;
        }
        reachable.add(destination.id);
        blockers.delete(destination.id);
        pending.push(destination.id);
      }
    }
    return { reachable, blockers };
  }

  blockedRegion(
    catalog: ContentCatalog,
    gateRoomId: string,
    reachable: ReadonlySet<string>,
  ): ReadonlySet<string> {
    const blocked = new Set<string>([gateRoomId]);
    const pending = [gateRoomId];
    while (pending.length) {
      const room = catalog.getRoom(pending.shift()!);
      for (const exit of room?.exits ?? []) {
        if (reachable.has(exit.target) || blocked.has(exit.target)) continue;
        if (!catalog.getRoom(exit.target)) continue;
        blocked.add(exit.target);
        pending.push(exit.target);
      }
    }
    return blocked;
  }
}

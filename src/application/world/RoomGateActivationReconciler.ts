import { createHash } from "node:crypto";
import { Op, type Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type { ContentActivationContext } from "../../content/runtime/ContentManager.js";
import { RoomEntryPolicy } from "../../domain/world/RoomEntryPolicy.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import { ServerHistory } from "../../infrastructure/database/models/ServerHistory.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import { RoomEntryStateRepository } from "./RoomEntryStateRepository.js";

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function structurallyReachable(
  catalog: ContentCatalog,
  startRoomId = catalog.defaultRoomId,
  blockedRoomId?: string,
): Set<string> {
  const reachable = new Set<string>([startRoomId]);
  const pending = [startRoomId];
  while (pending.length) {
    const room = catalog.getRoom(pending.shift()!);
    for (const exit of room?.exits ?? []) {
      const destination = catalog.getRoom(exit.target);
      if (
        !destination ||
        destination.id === blockedRoomId ||
        reachable.has(destination.id)
      ) continue;
      reachable.add(destination.id);
      pending.push(destination.id);
    }
  }
  return reachable;
}

export class RoomGateActivationReconciler {
  private readonly policy = new RoomEntryPolicy();
  private readonly states: RoomEntryStateRepository;

  constructor(inventory: InventoryService) {
    this.states = new RoomEntryStateRepository(inventory);
  }

  async reconcile(
    catalog: ContentCatalog,
    context: ContentActivationContext,
    transaction: Transaction,
  ): Promise<void> {
    if (!catalog.rooms.some(room => room.entryConditions?.length)) return;
    const structuralRooms = structurallyReachable(catalog);
    structuralRooms.delete(catalog.defaultRoomId);
    if (!structuralRooms.size) return;
    const profiles = await CharacterProfile.findAll({
      where: { roomId: { [Op.in]: [...structuralRooms].sort() } },
      order: [["characterId", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const stateByCharacter = await this.states.loadMany(
      profiles.map(profile => profile.characterId),
      catalog,
      transaction,
      context.databaseNow,
    );
    const activationId = hash(JSON.stringify({
      changes: [...context.changes].sort((left, right) =>
        left.packId.localeCompare(right.packId, "en-US")),
      databaseNow: context.databaseNow.toISOString(),
    }));
    for (const profile of profiles) {
      const state = stateByCharacter.get(profile.characterId);
      if (!state) continue;
      const currentRoom = catalog.getRoom(profile.roomId);
      if (!currentRoom) continue;
      const reachability = this.policy.reachable(catalog, state);
      if (reachability.reachable.has(currentRoom.id)) continue;
      const relevantBlockers = [...reachability.blockers.entries()]
        .filter(([gateRoomId]) =>
          this.policy.blockedRegion(
            catalog,
            gateRoomId,
            reachability.reachable,
          ).has(currentRoom.id),
        )
        .map(([gateRoomId, failures]) => ({
          gateRoomId,
          failures: failures.map(failure => ({
            type: failure.condition.type,
            value: failure.condition.value,
            code: failure.code,
          })),
        }));
      const sourceRoomId = profile.roomId;
      profile.roomId = catalog.defaultRoomId;
      await profile.save({ transaction });
      const referenceId = hash(
        `${activationId}:${profile.characterId}:${sourceRoomId}`,
      );
      await ServerHistory.findOrCreate({
        where: { eventType: "ROOM_GATE_RELOCATE", referenceId },
        defaults: {
          eventType: "ROOM_GATE_RELOCATE",
          actorCharacterId: profile.characterId,
          referenceId,
          summary: "内容升级后，一名不满足区域准入条件的角色已被迁回安全地点。",
          metadata: JSON.stringify({
            activationId,
            changes: context.changes,
            sourceRoomId,
            targetRoomId: catalog.defaultRoomId,
            blockers: relevantBlockers,
            databaseNow: context.databaseNow.toISOString(),
          }),
          createdAt: context.databaseNow,
        },
        transaction,
      });
    }
  }
}

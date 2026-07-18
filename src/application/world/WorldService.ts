import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type { RoomDefinition } from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import type { QuestService } from "../quest/QuestService.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";

const DIRECTIONS: Record<string, string> = {
  n: "north",
  北: "north",
  s: "south",
  南: "south",
  e: "east",
  东: "east",
  w: "west",
  西: "west",
  ne: "northeast",
  东北: "northeast",
  nw: "northwest",
  西北: "northwest",
  se: "southeast",
  东南: "southeast",
  sw: "southwest",
  西南: "southwest",
  u: "up",
  上: "up",
  d: "down",
  下: "down",
};

export class WorldService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly quests: QuestService,
    private readonly inventory?: InventoryService,
    private readonly timeZone = "Asia/Shanghai",
  ) {}

  async ensureProfile(
    characterId: string,
    transaction?: Transaction,
  ): Promise<CharacterProfile> {
    const [profile] = await CharacterProfile.findOrCreate({
      where: { characterId },
      defaults: { characterId, roomId: this.catalog.defaultRoomId },
      transaction,
    });
    return profile;
  }

  async currentRoom(
    characterId: string,
    transaction?: Transaction,
  ): Promise<RoomDefinition> {
    const profile = await this.ensureProfile(characterId, transaction);
    return (
      this.catalog.getRoom(profile.roomId) ??
      this.catalog.getRoom(this.catalog.defaultRoomId)!
    );
  }

  describe(room: RoomDefinition): string[] {
    const actors = [
      ...room.npcs.map((npc) => `人物：${npc.name} — ${npc.description}`),
      ...room.objects.map(
        (object) => `可交互：${object.name} — ${object.description}`,
      ),
    ];
    return [
      `【${room.name}】灵气 ${room.aura.toFixed(1)} / 危险 ${room.danger}`,
      room.description,
      ...actors,
      `出口：${room.exits.map((exit) => `${exit.direction}→${this.catalog.getRoom(exit.target)?.name ?? exit.target}`).join("、") || "无"}`,
    ];
  }

  roomView(room: RoomDefinition) {
    return {
      id: room.id,
      areaId: room.areaId,
      name: room.name,
      description: room.description,
      aura: room.aura,
      danger: room.danger,
      activeTime: room.activeTime ?? "ANY",
      exits: room.exits.map(exit => ({
        direction: exit.direction,
        targetId: exit.target,
        targetName: this.catalog.getRoom(exit.target)?.name ?? exit.target,
      })),
      npcs: room.npcs.map(npc => ({ ...npc })),
      objects: room.objects.map(object => ({ ...object })),
    };
  }

  mapView(currentRoomId?: string) {
    return {
      currentRoomId,
      rooms: this.catalog.rooms.map(room => ({
        id: room.id,
        areaId: room.areaId,
        name: room.name,
        aura: room.aura,
        danger: room.danger,
        current: room.id === currentRoomId,
        exits: room.exits.map(exit => ({
          direction: exit.direction,
          targetId: exit.target,
        })),
      })),
    };
  }

  async move(
    characterId: string,
    directionInput: string,
    transaction: Transaction,
  ): Promise<RoomDefinition> {
    const profile = await this.ensureProfile(characterId, transaction);
    await profile.reload({ transaction, lock: transaction.LOCK.UPDATE });
    const room = this.catalog.getRoom(profile.roomId);
    if (!room) throw new CommandError("当前位置数据不存在。", "ROOM_NOT_FOUND");
    const direction =
      DIRECTIONS[directionInput.toLocaleLowerCase("en-US")] ??
      directionInput.toLocaleLowerCase("en-US");
    const exit = room.exits.find(
      (candidate) =>
        candidate.direction.toLocaleLowerCase("en-US") === direction,
    );
    if (!exit)
      throw new CommandError(
        `这里无法向「${directionInput}」移动。`,
        "EXIT_NOT_FOUND",
      );
    const destination = this.catalog.getRoom(exit.target);
    if (!destination)
      throw new CommandError("出口目标不存在。", "ROOM_NOT_FOUND");
    await this.checkEntry(characterId, destination, transaction);
    profile.roomId = destination.id;
    await profile.save({ transaction });
    await this.quests.recordEvent(
      characterId,
      "VISIT",
      destination.id,
      1,
      transaction,
    );
    return destination;
  }

  async talk(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const room = await this.currentRoom(characterId, transaction);
    const normalized = query.toLocaleLowerCase("en-US");
    const npc = room.npcs.find(
      (candidate) =>
        candidate.id.toLocaleLowerCase("en-US") === normalized ||
        candidate.name === query,
    );
    if (!npc)
      throw new CommandError(`这里没有人物「${query}」。`, "NPC_NOT_FOUND");
    await this.quests.recordEvent(characterId, "TALK", npc.id, 1, transaction);
    const dialogue = this.catalog.dialogues.find(item => item.npcId === npc.id);
    const node = dialogue?.nodes.find(item => item.id === dialogue.startNodeId);
    return node
      ? `${npc.name}：${node.text}${node.choices.length ? `\n选项：${node.choices.map(choice => `${choice.id}=${choice.text}`).join("；")}` : ""}`
      : `${npc.name}：${npc.dialogue ?? npc.description}`;
  }

  async interact(characterId: string, query: string, transaction: Transaction): Promise<string> {
    const room = await this.currentRoom(characterId, transaction);
    const normalized = query.toLocaleLowerCase("en-US");
    const object = room.objects.find(
      (candidate) =>
        candidate.id.toLocaleLowerCase("en-US") === normalized ||
        candidate.name === query,
    );
    if (!object)
      throw new CommandError(
        `这里没有可交互对象「${query}」。`,
        "OBJECT_NOT_FOUND",
      );
    await this.quests.recordEvent(characterId, "INTERACT", object.id, 1, transaction);
    return `${object.name}：${object.dialogue ?? object.description}`;
  }

  async players(characterId: string): Promise<string[]> {
    const room = await this.currentRoom(characterId);
    const profiles = await CharacterProfile.findAll({
      where: { roomId: room.id },
    });
    const characters = await Character.findAll({
      where: { id: profiles.map((profile) => profile.characterId) },
    });
    return characters.map(
      (character) => `${character.name}（${character.publicId}）`,
    );
  }

  mapLines(): string[] {
    return this.catalog.rooms.map(
      (room) =>
        `${room.name.padEnd(8)}：${room.exits.map((exit) => `${exit.direction}→${this.catalog.getRoom(exit.target)?.name}`).join("、")}`,
    );
  }

  private async checkEntry(
    characterId: string,
    room: RoomDefinition,
    transaction: Transaction,
  ): Promise<void> {
    if (room.activeTime && room.activeTime !== "ANY") {
      const hour = Number(new Intl.DateTimeFormat("en-US", {
        timeZone: this.timeZone,
        hour: "2-digit",
        hourCycle: "h23",
      }).format(new Date()));
      const current = hour >= 6 && hour < 18 ? "DAY" : "NIGHT";
      if (current !== room.activeTime) {
        throw new CommandError(
          `该区域只在${room.activeTime === "DAY" ? "白昼" : "夜晚"}开放。`,
          "ROOM_TIME_RESTRICTED",
        );
      }
    }
    for (const condition of room.entryConditions ?? []) {
      if (condition.type === "REALM") {
        const cultivation = await CharacterCultivation.findByPk(characterId, { transaction });
        const actual = this.catalog.getRealm(cultivation?.realmId ?? "")?.order ?? -1;
        const required = this.catalog.getRealm(String(condition.value))?.order ?? Number(condition.value);
        if (actual < required) {
          throw new CommandError("境界不足，无法进入该区域。", "ROOM_REALM_REQUIRED");
        }
      }
      if (condition.type === "ITEM") {
        const character = await Character.findByPk(characterId, { transaction });
        const item = this.catalog.findItem(String(condition.value));
        const hasItem = Boolean(
          character &&
            item &&
            this.inventory?.parse(character.inventoryData).stacks.some(stack => stack.itemId === item.id),
        );
        if (!hasItem) {
          throw new CommandError("缺少进入该区域所需物品。", "ROOM_ITEM_REQUIRED");
        }
      }
    }
  }
}

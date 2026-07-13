import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type { RoomDefinition } from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import type { QuestService } from "../quest/QuestService.js";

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
    return `${npc.name}：${npc.dialogue ?? npc.description}`;
  }

  async interact(characterId: string, query: string): Promise<string> {
    const room = await this.currentRoom(characterId);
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
}

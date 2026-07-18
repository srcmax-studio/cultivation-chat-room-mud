import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  RoomDefinition,
  RoomEntryCondition,
} from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import type { QuestService } from "../quest/QuestService.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import { RoomEntryPolicy } from "../../domain/world/RoomEntryPolicy.js";
import { RoomEntryStateRepository } from "./RoomEntryStateRepository.js";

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
  private readonly entryPolicy = new RoomEntryPolicy();
  private readonly entryStates: RoomEntryStateRepository;

  constructor(
    private readonly catalog: ContentCatalog,
    private readonly quests: QuestService,
    inventory: InventoryService,
    private readonly timeZone = "Asia/Shanghai",
  ) {
    this.entryStates = new RoomEntryStateRepository(inventory);
  }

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
      `出口：${room.exits.map((exit) => {
        const destination = this.catalog.getRoom(exit.target);
        const requirements = this.entryRequirements(destination);
        return `${exit.direction}→${destination?.name ?? exit.target}${requirements.length ? `（${requirements.map((item) => item.label).join("、")}）` : ""}`;
      }).join("、") || "无"}`,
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
      entryConditions: this.entryRequirements(room),
      exits: room.exits.map(exit => ({
        direction: exit.direction,
        targetId: exit.target,
        targetName: this.catalog.getRoom(exit.target)?.name ?? exit.target,
        requirements: this.entryRequirements(this.catalog.getRoom(exit.target)),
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
        entryConditions: this.entryRequirements(room),
        exits: room.exits.map(exit => ({
          direction: exit.direction,
          targetId: exit.target,
          requirements: this.entryRequirements(this.catalog.getRoom(exit.target)),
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
        `${room.name.padEnd(8)}：${room.exits.map((exit) => {
          const destination = this.catalog.getRoom(exit.target);
          const requirements = this.entryRequirements(destination);
          return `${exit.direction}→${destination?.name ?? exit.target}${requirements.length ? `[${requirements.map((item) => item.label).join("、")}]` : ""}`;
        }).join("、")}`,
    );
  }

  private entryRequirements(room: RoomDefinition | undefined): Array<
    RoomEntryCondition & { label: string }
  > {
    return (room?.entryConditions ?? []).map((condition) => {
      if (condition.type === "REALM") {
        return {
          ...condition,
          label: `需境界：${this.catalog.getRealm(condition.value)?.name ?? condition.value}`,
        };
      }
      if (condition.type === "ITEM") {
        return {
          ...condition,
          label: `需物品：${this.catalog.findItem(condition.value)?.name ?? condition.value}`,
        };
      }
      return {
        ...condition,
        label: `需完成：${this.catalog.findQuest(condition.value)?.title ?? condition.value}`,
      };
    });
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
    if (!room.entryConditions?.length) return;
    const state = await this.entryStates.load(
      characterId,
      this.catalog,
      transaction,
    );
    const failure = this.entryPolicy.failures(this.catalog, room, state)[0];
    if (!failure) return;
    const condition = failure.condition;
    if (failure.code === "ROOM_REALM_REQUIRED") {
      throw new CommandError(
        `需要达到「${this.catalog.getRealm(condition.value)?.name ?? condition.value}」才能进入「${room.name}」。`,
        failure.code,
      );
    }
    if (failure.code === "ROOM_ITEM_REQUIRED") {
      throw new CommandError(
        `需要携带「${this.catalog.findItem(condition.value)?.name ?? condition.value}」才能进入「${room.name}」。`,
        failure.code,
      );
    }
    if (failure.code === "ROOM_QUEST_REQUIRED") {
      throw new CommandError(
        `需先完成任务「${this.catalog.findQuest(condition.value)?.title ?? condition.value}」才能进入「${room.name}」。`,
        failure.code,
      );
    }
    throw new CommandError(
      "该区域包含当前版本不支持的准入条件。",
      failure.code,
    );
  }
}

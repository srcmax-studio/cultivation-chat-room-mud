import { Op, type Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type { RoomEntryState } from "../../domain/world/RoomEntryPolicy.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import { CharacterEquipment } from "../../infrastructure/database/models/CharacterEquipment.js";
import { QuestInstance } from "../../infrastructure/database/models/QuestInstance.js";
import { ItemInstance } from "../../infrastructure/database/models/V1Models.js";
import type { InventoryService } from "../inventory/InventoryService.js";

export class RoomEntryStateRepository {
  constructor(private readonly inventory: InventoryService) {}

  async load(
    characterId: string,
    catalog: ContentCatalog,
    transaction: Transaction,
    now = new Date(),
  ): Promise<RoomEntryState> {
    return (await this.loadMany([characterId], catalog, transaction, now)).get(
      characterId,
    ) ?? {
      realmId: "mortal",
      itemIds: new Set<string>(),
      completedQuestIds: new Set<string>(),
    };
  }

  async loadMany(
    characterIds: readonly string[],
    catalog: ContentCatalog,
    transaction: Transaction,
    now = new Date(),
  ): Promise<Map<string, RoomEntryState>> {
    const ids = [...new Set(characterIds)].sort();
    if (!ids.length) return new Map();
    const gateQuestIds = [...new Set(catalog.rooms.flatMap(room =>
      (room.entryConditions ?? [])
        .filter(condition => condition.type === "QUEST")
        .map(condition => condition.value)))];
    const [characters, cultivations, equipment, instances, quests] =
      await Promise.all([
        Character.findAll({
          where: { id: { [Op.in]: ids } },
          transaction,
          lock: transaction.LOCK.UPDATE,
        }),
        CharacterCultivation.findAll({
          where: { characterId: { [Op.in]: ids } },
          transaction,
          lock: transaction.LOCK.UPDATE,
        }),
        CharacterEquipment.findAll({
          where: { characterId: { [Op.in]: ids } },
          transaction,
          lock: transaction.LOCK.UPDATE,
        }),
        ItemInstance.findAll({
          where: {
            characterId: { [Op.in]: ids },
            state: { [Op.in]: ["ACTIVE", "EQUIPPED"] },
            [Op.or]: [
              { expiresAt: null },
              { expiresAt: { [Op.gt]: now } },
            ],
          },
          transaction,
          lock: transaction.LOCK.UPDATE,
        }),
        gateQuestIds.length
          ? QuestInstance.findAll({
              attributes: ["characterId", "questId"],
              where: {
                characterId: { [Op.in]: ids },
                questId: { [Op.in]: gateQuestIds },
                status: "COMPLETED",
              },
              group: ["characterId", "questId"],
              transaction,
            })
          : Promise.resolve([]),
      ]);
    const realmByCharacter = new Map(
      cultivations.map(row => [row.characterId, row.realmId]),
    );
    const itemsByCharacter = new Map<string, Set<string>>();
    const validInstanceItemsByCharacter = new Map<string, Set<string>>();
    const questsByCharacter = new Map<string, Set<string>>();
    for (const character of characters) {
      itemsByCharacter.set(
        character.id,
        new Set(
          this.inventory
            .parse(character.inventoryData)
            .stacks.map(stack => stack.itemId),
        ),
      );
    }
    for (const row of instances) {
      const values = itemsByCharacter.get(row.characterId) ?? new Set<string>();
      values.add(row.itemId);
      itemsByCharacter.set(row.characterId, values);
      const validInstances = validInstanceItemsByCharacter.get(row.characterId) ??
        new Set<string>();
      validInstances.add(row.itemId);
      validInstanceItemsByCharacter.set(row.characterId, validInstances);
    }
    for (const row of equipment) {
      const definition = catalog.findItem(row.itemId);
      if (
        definition?.unique === true &&
        !validInstanceItemsByCharacter.get(row.characterId)?.has(row.itemId)
      ) continue;
      const values = itemsByCharacter.get(row.characterId) ?? new Set<string>();
      values.add(row.itemId);
      itemsByCharacter.set(row.characterId, values);
    }
    for (const row of quests) {
      const values = questsByCharacter.get(row.characterId) ?? new Set<string>();
      values.add(row.questId);
      questsByCharacter.set(row.characterId, values);
    }
    return new Map(ids.map(characterId => [characterId, {
      realmId: realmByCharacter.get(characterId) ?? "mortal",
      itemIds: itemsByCharacter.get(characterId) ?? new Set<string>(),
      completedQuestIds:
        questsByCharacter.get(characterId) ?? new Set<string>(),
    }]));
  }
}

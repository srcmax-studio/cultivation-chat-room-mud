import type { Transaction } from "sequelize";
import type {
  EquipmentBonuses,
  EquipmentSlot,
} from "../../content/catalog/ContentTypes.js";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterEquipment } from "../../infrastructure/database/models/CharacterEquipment.js";
import { ItemInstance } from "../../infrastructure/database/models/V1Models.js";
import type { InventoryService } from "./InventoryService.js";

const EMPTY_BONUSES: Required<EquipmentBonuses> = {
  attack: 0,
  defense: 0,
  maxHealth: 0,
  spiritualPower: 0,
  speed: 0,
  cultivationEfficiencyBps: 0,
};

interface ItemInstanceProperties {
  quality?: string;
  qualityTier?: string;
  qualityName?: string;
  affixes: Array<{ id: string; name?: string }>;
  affixBonuses: Partial<Required<EquipmentBonuses>>;
}

function parseInstanceProperties(serialized: string): ItemInstanceProperties {
  const output: ItemInstanceProperties = { affixes: [], affixBonuses: {} };
  try {
    const value = JSON.parse(serialized) as Record<string, unknown>;
    for (const key of ["quality", "qualityTier", "qualityName"] as const) {
      if (typeof value[key] === "string") output[key] = value[key];
    }
    if (Array.isArray(value.affixes)) {
      output.affixes = value.affixes.flatMap(candidate => {
        if (!candidate || typeof candidate !== "object") return [];
        const affix = candidate as Record<string, unknown>;
        if (typeof affix.id !== "string") return [];
        return [{
          id: affix.id,
          ...(typeof affix.name === "string" ? { name: affix.name } : {}),
        }];
      });
    }
    if (value.affixBonuses && typeof value.affixBonuses === "object") {
      const bonuses = value.affixBonuses as Record<string, unknown>;
      for (const key of Object.keys(EMPTY_BONUSES) as Array<keyof EquipmentBonuses>) {
        const amount = bonuses[key];
        if (typeof amount === "number" && Number.isFinite(amount)) {
          output.affixBonuses[key] = amount;
        }
      }
    }
  } catch {
    // Legacy or damaged optional properties must not make equipment unusable.
  }
  return output;
}

function groupInstances(instances: ItemInstance[]): Map<string, ItemInstance[]> {
  const output = new Map<string, ItemInstance[]>();
  for (const instance of instances) {
    const group = output.get(instance.itemId) ?? [];
    group.push(instance);
    output.set(instance.itemId, group);
  }
  return output;
}

export class EquipmentService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
  ) {}

  async list(characterId: string): Promise<string[]> {
    const equipment = await this.view(characterId);
    if (!equipment.length) return ["当前没有装备任何物品。"];
    return equipment.map(row =>
      `${row.slot.padEnd(10)} ${row.name} — ${row.effect}`,
    );
  }

  async view(characterId: string) {
    const [rows, instances] = await Promise.all([
      CharacterEquipment.findAll({
        where: { characterId },
        order: [["slot", "ASC"]],
      }),
      ItemInstance.findAll({
        where: { characterId, state: "EQUIPPED" },
        order: [["createdAt", "ASC"]],
      }),
    ]);
    const instancesByItem = groupInstances(instances);
    return rows.map((row) => {
      const item = this.catalog.findItem(row.itemId);
      const instance = instancesByItem.get(row.itemId)?.shift();
      const properties = instance
        ? parseInstanceProperties(instance.propertiesData)
        : { affixes: [], affixBonuses: {} } satisfies ItemInstanceProperties;
      const affixText = properties.affixes.length
        ? `；词条：${properties.affixes.map(affix => affix.name ?? affix.id).join("、")}`
        : "";
      return {
        slot: row.slot,
        itemId: row.itemId,
        name: item?.name ?? row.itemId,
        quality: properties.qualityName ?? properties.qualityTier ?? properties.quality
          ?? item?.quality ?? "UNKNOWN",
        qualityTier: properties.qualityTier,
        qualityName: properties.qualityName,
        instanceId: instance?.id,
        affixes: properties.affixes,
        affixBonuses: properties.affixBonuses,
        effect: item ? `${this.inventory.describeEffect(item)}${affixText}` : "内容已缺失",
        bonuses: item?.equipment?.bonuses ?? {},
      };
    });
  }

  async bonuses(
    characterId: string,
    transaction?: Transaction,
  ): Promise<Required<EquipmentBonuses>> {
    const rows = await CharacterEquipment.findAll({
      where: { characterId },
      transaction,
    });
    const instancesByItem = groupInstances(await ItemInstance.findAll({
      where: { characterId, state: "EQUIPPED" },
      transaction,
      order: [["createdAt", "ASC"]],
    }));
    const output = { ...EMPTY_BONUSES };
    for (const row of rows) {
      const bonuses = this.catalog.findItem(row.itemId)?.equipment?.bonuses;
      for (const key of Object.keys(output) as Array<keyof EquipmentBonuses>) {
        output[key] += bonuses?.[key] ?? 0;
      }
      const instance = instancesByItem.get(row.itemId)?.shift();
      if (instance) {
        const affixBonuses = parseInstanceProperties(instance.propertiesData).affixBonuses;
        for (const key of Object.keys(output) as Array<keyof EquipmentBonuses>) {
          output[key] += affixBonuses[key] ?? 0;
        }
      }
    }
    const equippedItemIds = new Set(rows.map(row => row.itemId));
    for (const set of this.catalog.equipmentSets) {
      const pieces = set.itemIds.filter(itemId => equippedItemIds.has(itemId)).length;
      for (const threshold of set.bonuses) {
        if (pieces < threshold.pieces) continue;
        for (const key of Object.keys(output) as Array<keyof EquipmentBonuses>) {
          output[key] += threshold.bonuses[key] ?? 0;
        }
      }
    }
    return output;
  }

  async equip(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const item = this.catalog.findItem(query);
    if (!item || this.inventory.categoryOf(item) !== "EQUIPMENT" || !item.equipment)
      throw new CommandError(`未找到可装备物品「${query}」。`, "EQUIPMENT_NOT_FOUND");
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character)
      throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    const current = await CharacterEquipment.findOne({
      where: { characterId, slot: item.equipment.slot },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (current?.itemId === item.id) return `「${item.name}」已经装备。`;
    const nextInstance = item.unique
      ? await ItemInstance.findOne({
          where: { characterId, itemId: item.id, state: "ACTIVE" },
          transaction,
          lock: transaction.LOCK.UPDATE,
          order: [["createdAt", "ASC"]],
        })
      : null;
    if (item.unique && !nextInstance) {
      throw new CommandError(`没有可装备的「${item.name}」实例。`, "EQUIPMENT_INSTANCE_NOT_FOUND");
    }
    if (!item.unique) this.inventory.take(character, item, 1);
    if (current) {
      const previous = this.catalog.findItem(current.itemId);
      if (!previous)
        throw new CommandError("原装备内容不存在，已阻止替换。", "EQUIPMENT_CONTENT_MISSING");
      if (previous.unique) {
        const previousInstance = await ItemInstance.findOne({
          where: { characterId, itemId: previous.id, state: "EQUIPPED" },
          transaction,
          lock: transaction.LOCK.UPDATE,
          order: [["createdAt", "ASC"]],
        });
        if (!previousInstance) {
          throw new CommandError("原装备实例不存在，已阻止替换。", "EQUIPMENT_INSTANCE_MISSING");
        }
        previousInstance.state = "ACTIVE";
        await previousInstance.save({ transaction });
      } else {
        this.inventory.add(character, previous, 1);
      }
      current.itemId = item.id;
      await current.save({ transaction });
    } else {
      await CharacterEquipment.create(
        { characterId, slot: item.equipment.slot, itemId: item.id },
        { transaction },
      );
    }
    if (nextInstance) {
      nextInstance.state = "EQUIPPED";
      await nextInstance.save({ transaction });
    }
    await character.save({ transaction });
    return `已在 ${item.equipment.slot} 槽装备「${item.name}」：${this.inventory.describeEffect(item)}。`;
  }

  async unequip(
    characterId: string,
    slot: EquipmentSlot,
    transaction: Transaction,
  ): Promise<string> {
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const row = await CharacterEquipment.findOne({
      where: { characterId, slot },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character || !row)
      throw new CommandError(`装备槽 ${slot} 当前为空。`, "EQUIPMENT_SLOT_EMPTY");
    const item = this.catalog.findItem(row.itemId);
    if (!item)
      throw new CommandError("装备内容不存在，无法卸下。", "EQUIPMENT_CONTENT_MISSING");
    if (item.unique) {
      const instance = await ItemInstance.findOne({
        where: { characterId, itemId: item.id, state: "EQUIPPED" },
        transaction,
        lock: transaction.LOCK.UPDATE,
        order: [["createdAt", "ASC"]],
      });
      if (!instance) {
        throw new CommandError("装备实例不存在，无法卸下。", "EQUIPMENT_INSTANCE_MISSING");
      }
      instance.state = "ACTIVE";
      await instance.save({ transaction });
    } else {
      this.inventory.add(character, item, 1);
    }
    await row.destroy({ transaction });
    await character.save({ transaction });
    return `已卸下「${item.name}」。`;
  }
}

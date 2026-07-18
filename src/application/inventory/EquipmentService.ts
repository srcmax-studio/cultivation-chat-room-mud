import type { Transaction } from "sequelize";
import type {
  EquipmentBonuses,
  EquipmentSlot,
} from "../../content/catalog/ContentTypes.js";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterEquipment } from "../../infrastructure/database/models/CharacterEquipment.js";
import type { InventoryService } from "./InventoryService.js";

const EMPTY_BONUSES: Required<EquipmentBonuses> = {
  attack: 0,
  defense: 0,
  maxHealth: 0,
  spiritualPower: 0,
  speed: 0,
  cultivationEfficiencyBps: 0,
};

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
    const rows = await CharacterEquipment.findAll({
      where: { characterId },
      order: [["slot", "ASC"]],
    });
    return rows.map((row) => {
      const item = this.catalog.findItem(row.itemId);
      return {
        slot: row.slot,
        itemId: row.itemId,
        name: item?.name ?? row.itemId,
        quality: item?.quality ?? "UNKNOWN",
        effect: item ? this.inventory.describeEffect(item) : "内容已缺失",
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
    const output = { ...EMPTY_BONUSES };
    for (const row of rows) {
      const bonuses = this.catalog.findItem(row.itemId)?.equipment?.bonuses;
      if (!bonuses) continue;
      for (const key of Object.keys(output) as Array<keyof EquipmentBonuses>) {
        output[key] += bonuses[key] ?? 0;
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
    this.inventory.take(character, item, 1);
    if (current) {
      const previous = this.catalog.findItem(current.itemId);
      if (!previous)
        throw new CommandError("原装备内容不存在，已阻止替换。", "EQUIPMENT_CONTENT_MISSING");
      this.inventory.add(character, previous, 1);
      current.itemId = item.id;
      await current.save({ transaction });
    } else {
      await CharacterEquipment.create(
        { characterId, slot: item.equipment.slot, itemId: item.id },
        { transaction },
      );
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
    this.inventory.add(character, item, 1);
    await row.destroy({ transaction });
    await character.save({ transaction });
    return `已卸下「${item.name}」。`;
  }
}

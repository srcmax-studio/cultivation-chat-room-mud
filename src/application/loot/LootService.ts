import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  ItemDefinitionData,
  LootTableDefinition,
} from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import {
  deterministicBps,
  deterministicInteger,
} from "../../domain/random/DeterministicRandom.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import {
  LootPityCounter,
  LootRoll,
} from "../../infrastructure/database/models/V12Models.js";
import type { InventoryService } from "../inventory/InventoryService.js";

export interface LootItemResult {
  itemId: string;
  quantity: number;
}

export interface LootRollResult {
  items: LootItemResult[];
  pityBefore: number;
  pityAfter: number;
  guaranteed: boolean;
  seed: string;
  duplicate: boolean;
}

export interface LootDefinitionSnapshot {
  table: LootTableDefinition;
  items: ItemDefinitionData[];
}

function parseResult(value: string): Omit<LootRollResult, "duplicate"> {
  return JSON.parse(value) as Omit<LootRollResult, "duplicate">;
}

function addQuantity(output: Map<string, number>, itemId: string, quantity: number): void {
  output.set(itemId, (output.get(itemId) ?? 0) + quantity);
}

export class LootService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
  ) {}

  async roll(
    characterId: string,
    tableId: string,
    contextType: string,
    contextId: string,
    requestId: string,
    seed: string,
    transaction: Transaction,
    snapshot?: LootDefinitionSnapshot,
  ): Promise<LootRollResult> {
    const existing = await LootRoll.findOne({
      where: { requestId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (existing) {
      if (
        existing.characterId !== characterId ||
        existing.lootTableId !== tableId ||
        existing.contextType !== contextType ||
        existing.contextId !== contextId
      ) throw new CommandError("requestId 已用于不同的掉落结算。", "IDEMPOTENCY_CONFLICT");
      return { ...parseResult(existing.resultData), duplicate: true };
    }

    const table = snapshot?.table ?? this.catalog.findLootTable(tableId);
    if (!table) throw new CommandError(`掉落表不存在：${tableId}`, "LOOT_TABLE_NOT_FOUND");
    const itemIds = [...new Set([
      ...table.entries.map(entry => entry.itemId),
      ...(table.pity ? [table.pity.guaranteedItemId] : []),
    ])];
    const definitions = new Map(
      (snapshot?.items ?? itemIds.map(itemId => this.catalog.findItem(itemId)!))
        .filter(Boolean)
        .map(item => [item.id, item]),
    );
    for (const entry of table.entries) {
      if (!definitions.has(entry.itemId)) {
        throw new CommandError(`掉落物品定义不存在：${entry.itemId}`, "LOOT_ITEM_NOT_FOUND");
      }
    }
    if (table.pity && !definitions.has(table.pity.guaranteedItemId)) {
      throw new CommandError(
        `保底物品定义不存在：${table.pity.guaranteedItemId}`,
        "LOOT_ITEM_NOT_FOUND",
      );
    }

    let counter: LootPityCounter | null = null;
    let pityBefore = 0;
    if (table.pity) {
      await LootPityCounter.findOrCreate({
        where: { characterId, lootTableId: table.id },
        defaults: { characterId, lootTableId: table.id, misses: 0 },
        transaction,
      });
      counter = await LootPityCounter.findOne({
        where: { characterId, lootTableId: table.id },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      pityBefore = counter?.misses ?? 0;
    }

    const quantities = new Map<string, number>();
    for (let rollIndex = 0; rollIndex < table.rolls; rollIndex += 1) {
      for (let entryIndex = 0; entryIndex < table.entries.length; entryIndex += 1) {
        const entry = table.entries[entryIndex]!;
        if (deterministicBps(seed, `chance:${rollIndex}:${entryIndex}`) >= Math.round(entry.chance * 10_000)) {
          continue;
        }
        addQuantity(
          quantities,
          entry.itemId,
          deterministicInteger(seed, `quantity:${rollIndex}:${entryIndex}`, entry.quantityMin, entry.quantityMax),
        );
      }
    }

    let guaranteed = false;
    if (table.pity) {
      const hit = quantities.has(table.pity.guaranteedItemId);
      if (!hit && pityBefore + 1 >= table.pity.missesBeforeGuarantee) {
        addQuantity(quantities, table.pity.guaranteedItemId, 1);
        guaranteed = true;
      }
      if (counter) {
        counter.misses = hit || guaranteed ? 0 : pityBefore + 1;
        await counter.save({ transaction });
      }
    }

    const items = [...quantities]
      .sort(([left], [right]) => left.localeCompare(right, "en-US"))
      .map(([itemId, quantity]) => ({ itemId, quantity }));
    if (items.length) {
      const character = await Character.findByPk(characterId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
      for (const result of items) {
        const definition = definitions.get(result.itemId)!;
        if (definition.unique) {
          for (let index = 0; index < result.quantity; index += 1) {
            await this.inventory.addUnique(characterId, definition, transaction, {
              lootTableId: table.id,
              seed,
              contextType,
              contextId,
            });
          }
        } else {
          this.inventory.add(character, definition, result.quantity);
        }
      }
      await character.save({ transaction });
    }

    const result = {
      items,
      pityBefore,
      pityAfter: counter?.misses ?? 0,
      guaranteed,
      seed,
    };
    await LootRoll.create({
      characterId,
      lootTableId: table.id,
      contextType,
      contextId,
      requestId,
      seed,
      resultData: JSON.stringify(result),
    }, { transaction });
    return { ...result, duplicate: false };
  }
}

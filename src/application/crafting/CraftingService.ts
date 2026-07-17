import { createHash, randomUUID } from "node:crypto";
import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import {
  CharacterProgress,
  CraftingJob,
} from "../../infrastructure/database/models/V1Models.js";
import type { InventoryService } from "../inventory/InventoryService.js";

function deterministicChance(seed: string): number {
  const digest = createHash("sha256").update(seed).digest();
  return digest.readUInt32BE(0) / 0xffffffff;
}

function parseProfessions(value: string): Record<string, number> {
  try {
    return JSON.parse(value) as Record<string, number>;
  } catch {
    return {};
  }
}

export class CraftingService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
  ) {}

  recipes(): string[] {
    return this.catalog.recipes.map(recipe =>
      `${recipe.id} / ${recipe.name} / ${recipe.professionId} / ${recipe.durationMinutes} 分钟 / ` +
      `${recipe.inputs.map(item => `${item.itemId}x${item.quantity}`).join("+")} -> ` +
      recipe.outputs.map(item => `${item.itemId}x${item.quantity}`).join("+"),
    );
  }

  async start(
    characterId: string,
    query: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const recipe = this.catalog.findRecipe(query);
    if (!recipe) throw new CommandError(`未找到配方：${query}`, "RECIPE_NOT_FOUND");
    const existing = await CraftingJob.findOne({
      where: { characterId, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (existing) throw new CommandError("已有生产任务进行中。", "CRAFTING_ACTIVE");
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    for (const input of recipe.inputs) {
      const item = this.catalog.findItem(input.itemId)!;
      this.inventory.take(character, item, input.quantity);
    }
    if (recipe.toolItemId) {
      const stacks = this.inventory.parse(character.inventoryData).stacks;
      if (!stacks.some(stack => stack.itemId === recipe.toolItemId && stack.quantity > 0)) {
        throw new CommandError(`缺少工具：${recipe.toolItemId}`, "CRAFTING_TOOL_MISSING");
      }
    }
    await character.save({ transaction });
    const startedAt = new Date();
    const job = await CraftingJob.create({
      characterId,
      recipeId: recipe.id,
      professionId: recipe.professionId,
      requestId,
      seed: randomUUID(),
      status: "ACTIVE",
      inputData: JSON.stringify(recipe.inputs),
      resultData: null,
      startedAt,
      completesAt: new Date(startedAt.getTime() + recipe.durationMinutes * 60_000),
      settledAt: null,
    }, { transaction });
    return `生产任务已开始：${recipe.name}（编号 ${job.id}），预计 ${job.completesAt.toLocaleString()} 完成。`;
  }

  async status(characterId: string): Promise<string> {
    const job = await CraftingJob.findOne({
      where: { characterId },
      order: [["createdAt", "DESC"]],
    });
    if (!job) return "暂无生产任务。";
    const remaining = Math.max(0, Math.ceil((job.completesAt.getTime() - Date.now()) / 60_000));
    return `生产任务 ${job.id} / ${job.recipeId} / ${job.status}${job.status === "ACTIVE" ? ` / 剩余约 ${remaining} 分钟` : ""}`;
  }

  async settle(characterId: string, transaction: Transaction): Promise<string> {
    const job = await CraftingJob.findOne({
      where: { characterId },
      order: [["createdAt", "DESC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!job) throw new CommandError("暂无生产任务。", "CRAFTING_NOT_FOUND");
    if (job.status !== "ACTIVE") {
      const result = job.resultData ? JSON.parse(job.resultData) as { message: string } : null;
      return result?.message ?? `生产任务已经${job.status === "COMPLETED" ? "完成" : "失败"}。`;
    }
    if (job.completesAt > new Date()) {
      throw new CommandError("生产任务尚未到完成时间。", "CRAFTING_NOT_READY");
    }
    const recipe = this.catalog.findRecipe(job.recipeId);
    if (!recipe) throw new CommandError("配方已经停用，任务已进入隔离状态。", "RECIPE_REMOVED");
    const progress = await CharacterProgress.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!progress) throw new CommandError("角色进度不存在。", "PROGRESS_NOT_FOUND");
    const professions = parseProfessions(progress.professionsData);
    const proficiency = professions[recipe.professionId] ?? 0;
    const success = deterministicChance(job.seed) < Math.min(0.98, 0.85 + proficiency / 10_000);
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    if (success) {
      for (const output of recipe.outputs) {
        const item = this.catalog.findItem(output.itemId)!;
        if (item.unique) {
          for (let index = 0; index < output.quantity; index += 1) {
            await this.inventory.addUnique(characterId, item, transaction, {
              craftedBy: characterId,
              recipeId: recipe.id,
              seed: job.seed,
            });
          }
        } else {
          this.inventory.add(character, item, output.quantity);
        }
      }
      professions[recipe.professionId] = proficiency + 10;
    }
    await character.save({ transaction });
    progress.professionsData = JSON.stringify(professions);
    await progress.save({ transaction });
    const message = success
      ? `生产成功：${recipe.outputs.map(output => `${output.itemId} x${output.quantity}`).join("、")}。`
      : "生产事件处理失败，材料已消耗并记录熟练度复盘。";
    job.status = success ? "COMPLETED" : "FAILED";
    job.resultData = JSON.stringify({ success, message, seed: job.seed });
    job.settledAt = new Date();
    await job.save({ transaction });
    return message;
  }
}

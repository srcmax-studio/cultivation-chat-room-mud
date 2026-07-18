import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  AffixDefinition,
  AffixPoolDefinition,
  CraftingProfessionDefinition,
  ItemDefinitionData,
  RecipeDefinition,
  RecipeQualityTierDefinition,
} from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import {
  deterministicBps,
  deterministicInteger,
  deterministicSeed,
} from "../../domain/random/DeterministicRandom.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import {
  CharacterProgress,
  CraftingJob,
} from "../../infrastructure/database/models/V1Models.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import { parseProfessionProgress, professionLevel } from "../profession/ProfessionProgress.js";
import type { QuestService } from "../quest/QuestService.js";

interface CraftingSnapshot {
  recipe: RecipeDefinition;
  profession?: CraftingProfessionDefinition;
  outputItems: ItemDefinitionData[];
  failureItems: ItemDefinitionData[];
  affixPool?: AffixPoolDefinition;
}

interface CraftedResult {
  success: boolean;
  message: string;
  seed: string;
  qualityTier?: string;
  items: Array<{ itemId: string; quantity: number }>;
  proficiencyGain: number;
}

function addBonuses(
  target: Record<string, number>,
  source: object,
): void {
  for (const [key, value] of Object.entries(source) as Array<[string, number | undefined]>) {
    target[key] = (target[key] ?? 0) + (value ?? 0);
  }
}

export class CraftingService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
    private readonly quests?: QuestService,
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
    const replay = await CraftingJob.findOne({
      where: { requestId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (replay) {
      const requestedRecipe = this.catalog.findRecipe(query)?.id ?? query;
      if (
        replay.characterId !== characterId ||
        replay.recipeId.toLocaleLowerCase("en-US") !== requestedRecipe.toLocaleLowerCase("en-US")
      ) throw new CommandError("requestId 已用于不同的生产任务。", "IDEMPOTENCY_CONFLICT");
      return `生产任务已开始：${replay.recipeId}（编号 ${replay.id}），预计 ${replay.completesAt.toLocaleString()} 完成。`;
    }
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
    const progress = await CharacterProgress.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!progress) throw new CommandError("角色进度不存在。", "PROGRESS_NOT_FOUND");
    const proficiency = parseProfessionProgress(progress.professionsData)[recipe.professionId] ?? 0;
    if (proficiency < (recipe.proficiencyRequired ?? 0)) {
      throw new CommandError(`熟练度不足，需要 ${recipe.proficiencyRequired}。`, "PROFICIENCY_REQUIRED");
    }
    if (recipe.allowedRoomIds?.length) {
      const profile = await CharacterProfile.findByPk(characterId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!profile || !recipe.allowedRoomIds.includes(profile.roomId)) {
        throw new CommandError(
          `该配方只能在 ${recipe.allowedRoomIds.join("、")} 使用。`,
          "CRAFTING_WRONG_ROOM",
        );
      }
    }
    if (recipe.toolItemId) {
      const stacks = this.inventory.parse(character.inventoryData).stacks;
      if (!stacks.some(stack => stack.itemId === recipe.toolItemId && stack.quantity > 0)) {
        throw new CommandError(`缺少工具：${recipe.toolItemId}`, "CRAFTING_TOOL_MISSING");
      }
    }
    for (const input of recipe.inputs) {
      const item = this.catalog.findItem(input.itemId)!;
      this.inventory.take(character, item, input.quantity);
    }
    await character.save({ transaction });
    const startedAt = new Date();
    const seed = deterministicSeed("crafting", characterId, recipe.id, requestId);
    const snapshot = this.snapshot(recipe);
    const job = await CraftingJob.create({
      characterId,
      recipeId: recipe.id,
      professionId: recipe.professionId,
      requestId,
      seed,
      status: "ACTIVE",
      inputData: JSON.stringify(recipe.inputs),
      definitionData: JSON.stringify(snapshot),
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
      const result = job.resultData ? JSON.parse(job.resultData) as CraftedResult : null;
      return result?.message ?? `生产任务已经${job.status === "COMPLETED" ? "完成" : "失败"}。`;
    }
    if (job.completesAt > new Date()) {
      throw new CommandError("生产任务尚未到完成时间。", "CRAFTING_NOT_READY");
    }
    const snapshot = job.definitionData
      ? JSON.parse(job.definitionData) as CraftingSnapshot
      : undefined;
    const recipe = snapshot?.recipe ?? this.catalog.findRecipe(job.recipeId);
    if (!recipe) throw new CommandError("配方已经停用且旧任务缺少快照。", "RECIPE_REMOVED");
    const progress = await CharacterProgress.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!progress) throw new CommandError("角色进度不存在。", "PROGRESS_NOT_FOUND");
    const professions = parseProfessionProgress(progress.professionsData);
    const proficiency = professions[recipe.professionId] ?? 0;
    const profession = snapshot?.profession ?? this.catalog.findProfession(recipe.professionId);
    const level = profession ? professionLevel(profession, proficiency) : {
      level: 1, proficiencyRequired: 0, successBonusBps: 0, yieldBonusBps: 0,
    };
    const successThreshold = Math.min(
      9_800,
      (recipe.baseSuccessBps ?? 8_500) + level.successBonusBps + Math.floor(proficiency / 20),
    );
    const success = deterministicBps(job.seed, "success") < successThreshold;
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    const qualityTier = success ? this.qualityTier(recipe, job.seed) : undefined;
    const definitions = new Map(
      [...(snapshot?.outputItems ?? []), ...(snapshot?.failureItems ?? [])]
        .map(item => [item.id, item]),
    );
    const sourceOutputs = success ? recipe.outputs : (recipe.failureOutputs ?? []);
    const multiplier = qualityTier?.outputMultiplierBps ?? 10_000;
    const outputs = sourceOutputs.map(output => ({
      itemId: output.itemId,
      quantity: success
        ? Math.max(1, Math.floor(output.quantity * multiplier / 10_000))
        : output.quantity,
    }));
    for (const [outputIndex, output] of outputs.entries()) {
      const item = definitions.get(output.itemId) ?? this.catalog.findItem(output.itemId);
      if (!item) throw new CommandError(`产物定义不存在：${output.itemId}`, "CRAFTING_OUTPUT_REMOVED");
      if (item.unique) {
        for (let index = 0; index < output.quantity; index += 1) {
          const affixes = success
            ? this.rollAffixes(
                snapshot?.affixPool ?? (recipe.affixPoolId
                  ? this.catalog.findAffixPool(recipe.affixPoolId)
                  : undefined),
                qualityTier,
                job.seed,
                `${outputIndex}:${index}`,
              )
            : [];
          const affixBonuses: Record<string, number> = {};
          for (const affix of affixes) addBonuses(affixBonuses, affix.bonuses);
          await this.inventory.addUnique(characterId, item, transaction, {
            craftedBy: characterId,
            recipeId: recipe.id,
            seed: job.seed,
            qualityTier: qualityTier?.id,
            qualityName: qualityTier?.name,
            affixes: affixes.map(affix => ({ id: affix.id, name: affix.name })),
            affixBonuses,
            alchemyPropertyIds: recipe.alchemyPropertyIds ?? [],
            talisman: recipe.talisman,
            formationId: recipe.formationId,
          });
        }
      } else {
        this.inventory.add(character, item, output.quantity);
      }
    }
    const configuredGain = recipe.proficiencyGain ?? 10;
    const proficiencyGain = success ? configuredGain : Math.max(1, Math.floor(configuredGain / 2));
    professions[recipe.professionId] = proficiency + proficiencyGain;
    await character.save({ transaction });
    progress.professionsData = JSON.stringify(professions);
    await progress.save({ transaction });
    const outputText = outputs.length
      ? outputs.map(output => `${output.itemId} x${output.quantity}`).join("、")
      : "无副产物";
    const message = success
      ? `生产成功（${qualityTier?.name ?? "标准品质"}）：${outputText}；熟练度 +${proficiencyGain}。`
      : `生产失败：${outputText}；熟练度 +${proficiencyGain}。`;
    job.status = success ? "COMPLETED" : "FAILED";
    job.resultData = JSON.stringify({
      success,
      message,
      seed: job.seed,
      qualityTier: qualityTier?.id,
      items: outputs,
      proficiencyGain,
    } satisfies CraftedResult);
    job.settledAt = new Date();
    await job.save({ transaction });
    if (success) {
      await this.quests?.recordEvent(characterId, "CRAFT", recipe.id, 1, transaction);
    }
    return message;
  }

  private snapshot(recipe: RecipeDefinition): CraftingSnapshot {
    return {
      recipe: structuredClone(recipe),
      profession: structuredClone(this.catalog.findProfession(recipe.professionId)),
      outputItems: recipe.outputs.map(output => structuredClone(this.catalog.findItem(output.itemId)!)),
      failureItems: (recipe.failureOutputs ?? [])
        .map(output => structuredClone(this.catalog.findItem(output.itemId)!)),
      affixPool: recipe.affixPoolId
        ? structuredClone(this.catalog.findAffixPool(recipe.affixPoolId))
        : undefined,
    };
  }

  private qualityTier(
    recipe: RecipeDefinition,
    seed: string,
  ): RecipeQualityTierDefinition | undefined {
    const roll = deterministicBps(seed, "quality");
    return [...(recipe.qualityTiers ?? [])]
      .sort((left, right) => right.minimumRollBps - left.minimumRollBps)
      .find(tier => roll >= tier.minimumRollBps);
  }

  private rollAffixes(
    pool: AffixPoolDefinition | undefined,
    quality: RecipeQualityTierDefinition | undefined,
    seed: string,
    sample: string,
  ): AffixDefinition[] {
    if (!pool) return [];
    const remaining = [...pool.affixes];
    const output: AffixDefinition[] = [];
    const rolls = Math.min(remaining.length, quality?.affixRolls ?? pool.rolls);
    for (let index = 0; index < rolls; index += 1) {
      const totalWeight = remaining.reduce((sum, affix) => sum + affix.weight, 0);
      let selected = deterministicInteger(seed, `affix:${sample}:${index}`, 1, totalWeight);
      const matchIndex = remaining.findIndex(affix => {
        selected -= affix.weight;
        return selected <= 0;
      });
      output.push(remaining.splice(Math.max(0, matchIndex), 1)[0]!);
    }
    return output;
  }
}

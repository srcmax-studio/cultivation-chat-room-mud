import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  GatheringZoneDefinition,
  ItemDefinitionData,
  LootTableDefinition,
  ResourceNodeDefinition,
} from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import {
  deterministicBps,
  deterministicInteger,
  deterministicSeed,
} from "../../domain/random/DeterministicRandom.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import { CharacterProgress } from "../../infrastructure/database/models/V1Models.js";
import { GatheringJob } from "../../infrastructure/database/models/V12Models.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import type { LootItemResult, LootService } from "../loot/LootService.js";
import { parseProfessionProgress, professionLevel } from "../profession/ProfessionProgress.js";
import type { QuestService } from "../quest/QuestService.js";

interface GatheringSnapshot {
  zoneId: string;
  zoneName: string;
  professionId: string;
  node: ResourceNodeDefinition;
  item?: ItemDefinitionData;
  lootTable?: LootTableDefinition;
  lootItems?: ItemDefinitionData[];
  toolYieldBonusBps: number;
}

interface GatheringResult {
  success: boolean;
  items: LootItemResult[];
  proficiencyGain: number;
  message: string;
  seed: string;
}

function same(value: string, query: string): boolean {
  return value.toLocaleLowerCase("en-US") === query.toLocaleLowerCase("en-US");
}

export class GatheringService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
    private readonly loot: LootService,
    private readonly quests?: QuestService,
  ) {}

  list(): string[] {
    return this.catalog.gatheringZones.flatMap(zone => [
      `${zone.id} / ${zone.name} / ${zone.professionId} / 地点 ${zone.roomIds.join("、")}`,
      ...zone.nodes.map(node =>
        `  ${node.id} / ${node.name} / ${node.durationMinutes} 分钟 / 熟练度 ${node.proficiencyRequired ?? 0}`,
      ),
    ]);
  }

  async start(
    characterId: string,
    zoneQuery: string,
    nodeQuery: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const replay = await GatheringJob.findOne({ where: { requestId }, transaction });
    if (replay) {
      const requestedZone = this.catalog.findGatheringZone(zoneQuery)?.id ?? zoneQuery;
      const requestedNode = this.catalog.findResourceNode(nodeQuery)?.id ?? nodeQuery;
      if (
        replay.characterId !== characterId ||
        !same(replay.zoneId, requestedZone) ||
        !same(replay.nodeId, requestedNode)
      ) throw new CommandError("requestId 已用于不同的采集任务。", "IDEMPOTENCY_CONFLICT");
      return `采集任务已开始：${replay.nodeId}（编号 ${replay.id}），预计 ${replay.completesAt.toLocaleString()} 完成。`;
    }
    const zone = this.catalog.findGatheringZone(zoneQuery);
    const node = zone?.nodes.find(candidate =>
      same(candidate.id, nodeQuery) || same(candidate.name, nodeQuery),
    );
    if (!zone) throw new CommandError(`未找到采集区域：${zoneQuery}`, "GATHERING_ZONE_NOT_FOUND");
    if (!node) throw new CommandError(`未找到资源节点：${nodeQuery}`, "GATHERING_NODE_NOT_FOUND");
    await this.assertLocation(characterId, zone, transaction);
    const existing = await GatheringJob.findOne({
      where: { characterId, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (existing) throw new CommandError("已有采集任务进行中。", "GATHERING_ACTIVE");
    const progress = await CharacterProgress.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!progress) throw new CommandError("角色进度不存在。", "PROGRESS_NOT_FOUND");
    const proficiency = parseProfessionProgress(progress.professionsData)[zone.professionId] ?? 0;
    if (proficiency < (node.proficiencyRequired ?? 0)) {
      throw new CommandError(`熟练度不足，需要 ${node.proficiencyRequired}。`, "PROFICIENCY_REQUIRED");
    }
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    let toolYieldBonusBps = 0;
    if (node.toolItemId) {
      const hasTool = this.inventory.parse(character.inventoryData).stacks
        .some(stack => stack.itemId === node.toolItemId && stack.quantity > 0);
      if (!hasTool) throw new CommandError(`缺少采集工具：${node.toolItemId}`, "GATHERING_TOOL_MISSING");
      toolYieldBonusBps = this.catalog.findItem(node.toolItemId)?.gatheringTool?.yieldBonusBps ?? 0;
    }
    const snapshot = this.snapshot(zone, node, toolYieldBonusBps);
    const startedAt = new Date();
    const job = await GatheringJob.create({
      characterId,
      zoneId: zone.id,
      nodeId: node.id,
      professionId: zone.professionId,
      requestId,
      seed: deterministicSeed("gathering", characterId, node.id, requestId),
      status: "ACTIVE",
      definitionData: JSON.stringify(snapshot),
      resultData: null,
      startedAt,
      completesAt: new Date(startedAt.getTime() + node.durationMinutes * 60_000),
      settledAt: null,
    }, { transaction });
    return `采集任务已开始：${node.name}（编号 ${job.id}），预计 ${job.completesAt.toLocaleString()} 完成。`;
  }

  async status(characterId: string): Promise<string> {
    const job = await GatheringJob.findOne({
      where: { characterId },
      order: [["createdAt", "DESC"]],
    });
    if (!job) return "暂无采集任务。";
    const remaining = Math.max(0, Math.ceil((job.completesAt.getTime() - Date.now()) / 60_000));
    return `采集任务 ${job.id} / ${job.nodeId} / ${job.status}` +
      (job.status === "ACTIVE" ? ` / 剩余约 ${remaining} 分钟` : "");
  }

  async settle(characterId: string, transaction: Transaction): Promise<string> {
    const job = await GatheringJob.findOne({
      where: { characterId },
      order: [["createdAt", "DESC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!job) throw new CommandError("暂无采集任务。", "GATHERING_NOT_FOUND");
    if (job.status !== "ACTIVE") {
      return job.resultData
        ? (JSON.parse(job.resultData) as GatheringResult).message
        : "采集任务已经结算。";
    }
    if (job.completesAt > new Date()) {
      throw new CommandError("采集任务尚未到完成时间。", "GATHERING_NOT_READY");
    }
    const snapshot = JSON.parse(job.definitionData) as GatheringSnapshot;
    const progress = await CharacterProgress.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!progress) throw new CommandError("角色进度不存在。", "PROGRESS_NOT_FOUND");
    const professions = parseProfessionProgress(progress.professionsData);
    const proficiency = professions[snapshot.professionId] ?? 0;
    const profession = this.catalog.findProfession(snapshot.professionId);
    const level = profession ? professionLevel(profession, proficiency) : {
      level: 1, proficiencyRequired: 0, successBonusBps: 0, yieldBonusBps: 0,
    };
    const threshold = Math.min(9_900, (snapshot.node.successBps ?? 9_000) + level.successBonusBps);
    const success = deterministicBps(job.seed, "success") < threshold;
    let items: LootItemResult[] = [];
    if (success && snapshot.node.lootTableId && snapshot.lootTable) {
      items = (await this.loot.roll(
        characterId,
        snapshot.node.lootTableId,
        "GATHERING",
        job.id,
        `${job.requestId}:loot`,
        deterministicSeed(job.seed, "loot"),
        transaction,
        { table: snapshot.lootTable, items: snapshot.lootItems ?? [] },
      )).items;
    } else if (success && snapshot.item) {
      const base = deterministicInteger(
        job.seed,
        "quantity",
        snapshot.node.quantityMin,
        snapshot.node.quantityMax,
      );
      const quantity = Math.max(1, Math.floor(
        base * (10_000 + level.yieldBonusBps + snapshot.toolYieldBonusBps) / 10_000,
      ));
      await this.addItem(characterId, snapshot.item, quantity, job.seed, transaction);
      items = [{ itemId: snapshot.item.id, quantity }];
    }
    const proficiencyGain = success ? 5 + items.reduce((sum, item) => sum + item.quantity, 0) : 2;
    professions[snapshot.professionId] = proficiency + proficiencyGain;
    progress.professionsData = JSON.stringify(professions);
    await progress.save({ transaction });
    const message = success
      ? `采集完成：${items.length ? items.map(item => `${item.itemId} x${item.quantity}`).join("、") : "本次节点没有产出"}；熟练度 +${proficiencyGain}。`
      : `采集失败，已记录环境复盘；熟练度 +${proficiencyGain}。`;
    const result: GatheringResult = { success, items, proficiencyGain, message, seed: job.seed };
    job.status = success ? "COMPLETED" : "FAILED";
    job.resultData = JSON.stringify(result);
    job.settledAt = new Date();
    await job.save({ transaction });
    if (success) {
      for (const item of items) {
        await this.quests?.recordEvent(
          characterId,
          "CRAFT",
          item.itemId,
          item.quantity,
          transaction,
        );
      }
    }
    return message;
  }

  private async assertLocation(
    characterId: string,
    zone: GatheringZoneDefinition,
    transaction: Transaction,
  ): Promise<void> {
    const profile = await CharacterProfile.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!profile || !zone.roomIds.includes(profile.roomId)) {
      throw new CommandError(`必须位于 ${zone.roomIds.join("、")} 才能采集。`, "GATHERING_WRONG_ROOM");
    }
  }

  private snapshot(
    zone: GatheringZoneDefinition,
    node: ResourceNodeDefinition,
    toolYieldBonusBps: number,
  ): GatheringSnapshot {
    const lootTable = node.lootTableId ? this.catalog.findLootTable(node.lootTableId) : undefined;
    return {
      zoneId: zone.id,
      zoneName: zone.name,
      professionId: zone.professionId,
      node: structuredClone(node),
      item: node.itemId ? structuredClone(this.catalog.findItem(node.itemId)!) : undefined,
      lootTable: lootTable ? structuredClone(lootTable) : undefined,
      lootItems: lootTable
        ? [...new Set([
            ...lootTable.entries.map(entry => entry.itemId),
            ...(lootTable.pity ? [lootTable.pity.guaranteedItemId] : []),
          ])].map(itemId => structuredClone(this.catalog.findItem(itemId)!))
        : undefined,
      toolYieldBonusBps,
    };
  }

  private async addItem(
    characterId: string,
    item: ItemDefinitionData,
    quantity: number,
    seed: string,
    transaction: Transaction,
  ): Promise<void> {
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    if (item.unique) {
      for (let index = 0; index < quantity; index += 1) {
        await this.inventory.addUnique(characterId, item, transaction, {
          source: "GATHERING",
          seed,
        });
      }
    } else {
      this.inventory.add(character, item, quantity);
      await character.save({ transaction });
    }
  }
}

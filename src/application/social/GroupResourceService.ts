import { createHash, randomUUID } from "node:crypto";
import { Op, UniqueConstraintError, type Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { GroupMember } from "../../infrastructure/database/models/GroupMember.js";
import { PlayerGroup } from "../../infrastructure/database/models/PlayerGroup.js";
import { GroupTaskClaim } from "../../infrastructure/database/models/GroupTaskClaim.js";
import { QuestInstance } from "../../infrastructure/database/models/QuestInstance.js";
import type { DatabaseClock } from "../../infrastructure/database/DatabaseClock.js";
import type { LedgerService } from "../economy/LedgerService.js";
import type { InventoryService } from "../inventory/InventoryService.js";

interface GroupTaskState {
  runId?: string;
  questId: string;
  status: "ACTIVE" | "COMPLETED";
  participants: string[];
  startedAt: string;
}

function storage(value: string): Record<string, number> {
  try {
    return JSON.parse(value) as Record<string, number>;
  } catch {
    return {};
  }
}

function tasks(value: string): GroupTaskState[] {
  try {
    return JSON.parse(value) as GroupTaskState[];
  } catch {
    return [];
  }
}

function persistedTimestamp(value: Date): Date {
  // MariaDB 的既有任务时间列使用秒精度；群任务门槛也按同一精度比较，
  // 避免“开始于 .500、完成时间落库为 .000”造成刚完成却无法领取。
  return new Date(Math.floor(value.getTime() / 1_000) * 1_000);
}

function legacyRunId(groupId: string, task: GroupTaskState): string {
  return createHash("sha256")
    .update(`group-task-run:v1:${groupId}:${task.questId}:${task.startedAt}`)
    .digest("hex");
}

function rewardRequestId(questInstanceId: string): string {
  return `gqt:${createHash("sha256")
    .update(`group-task-claim:v1:${questInstanceId}`)
    .digest("hex")
    .slice(0, 60)}`;
}

export class GroupResourceService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
    private readonly ledger: LedgerService,
    private readonly clock: DatabaseClock,
  ) {}

  async storage(characterId: string): Promise<string[]> {
    const { group } = await this.member(characterId);
    const values = storage(group.storageData);
    return Object.keys(values).length
      ? Object.entries(values).map(([itemId, quantity]) => `${itemId} x${quantity}`)
      : ["群仓库为空。"];
  }

  async transferItem(
    characterId: string,
    action: "deposit" | "withdraw",
    itemQuery: string,
    quantity: number,
    transaction: Transaction,
  ): Promise<string> {
    const { group, member } = await this.member(characterId, transaction, true);
    if (action === "withdraw" && !["OWNER", "OFFICER"].includes(member.role)) {
      throw new CommandError("只有群主或管理员可以从群仓库取出物品。", "GROUP_STORAGE_PERMISSION");
    }
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const item = this.catalog.findItem(itemQuery);
    if (!character || !item || quantity < 1) throw new CommandError("角色、物品或数量无效。", "GROUP_STORAGE_INVALID");
    const values = storage(group.storageData);
    if (action === "deposit") {
      this.inventory.take(character, item, quantity);
      values[item.id] = (values[item.id] ?? 0) + quantity;
    } else {
      if ((values[item.id] ?? 0) < quantity) throw new CommandError("群仓库物品不足。", "GROUP_STORAGE_INSUFFICIENT");
      values[item.id] -= quantity;
      if (values[item.id] === 0) delete values[item.id];
      this.inventory.add(character, item, quantity);
    }
    group.storageData = JSON.stringify(values);
    await Promise.all([group.save({ transaction }), character.save({ transaction })]);
    return `群仓库${action === "deposit" ? "存入" : "取出"}成功。`;
  }

  async taskList(characterId: string): Promise<string[]> {
    const { group } = await this.member(characterId);
    const states = tasks(group.tasksData);
    const available = this.catalog.quests.filter(quest => quest.category === "GROUP");
    return [
      ...available.map(quest => {
        const active = states.find(task => task.questId === quest.id && task.status === "ACTIVE");
        if (active) return `已开启 ${quest.id} / ${quest.title}`;
        if (states.some(task => task.questId === quest.id && task.status === "COMPLETED")) {
          return `已完成 ${quest.id} / ${quest.title} / 不可重复开启`;
        }
        return `可开启 ${quest.id} / ${quest.title}`;
      }),
      ...states.map(task => `进行记录 ${task.questId} / ${task.status} / 参与 ${task.participants.length}`),
    ];
  }

  async startTask(characterId: string, questQuery: string, transaction: Transaction): Promise<string> {
    const { group, member } = await this.member(characterId, transaction, true);
    if (!["OWNER", "OFFICER"].includes(member.role)) {
      throw new CommandError("只有群主或管理员可以开启群任务。", "GROUP_TASK_PERMISSION");
    }
    const quest = this.catalog.findQuest(questQuery);
    if (!quest || quest.category !== "GROUP") throw new CommandError("群任务不存在。", "GROUP_TASK_NOT_FOUND");
    const states = tasks(group.tasksData);
    if (states.some(task => task.questId === quest.id && task.status === "ACTIVE")) {
      return "该群任务已经开启。";
    }
    if (states.some(task => task.questId === quest.id && task.status === "COMPLETED")) {
      return "该群任务已经完成，不能重复开启。";
    }
    const now = persistedTimestamp(await this.clock.now(transaction));
    states.push({
      runId: randomUUID(),
      questId: quest.id,
      status: "ACTIVE",
      participants: [],
      startedAt: now.toISOString(),
    });
    group.tasksData = JSON.stringify(states);
    await group.save({ transaction });
    return `群任务「${quest.title}」已经开启，成员可分别接取并提交。`;
  }

  async claimTask(
    characterId: string,
    questQuery: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const { group } = await this.member(characterId, transaction, true);
    const quest = this.catalog.findQuest(questQuery);
    if (!quest || quest.category !== "GROUP") throw new CommandError("群任务不存在。", "GROUP_TASK_NOT_FOUND");
    const states = tasks(group.tasksData);
    const state = states.find(task => task.questId === quest.id && task.status === "ACTIVE");
    const runId = state ? state.runId ?? legacyRunId(group.id, state) : undefined;
    const replay = await GroupTaskClaim.findOne({
      where: { requestId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (replay) {
      if (
        replay.groupId !== group.id ||
        replay.questId !== quest.id ||
        replay.characterId !== characterId ||
        (runId !== undefined && replay.runId !== runId)
      ) {
        throw new CommandError("requestId 已用于不同的群任务领取。", "IDEMPOTENCY_CONFLICT");
      }
      return "你已经领取过本次群任务贡献。";
    }
    if (!state || runId === undefined) {
      throw new CommandError("群任务尚未开启。", "GROUP_TASK_NOT_ACTIVE");
    }
    if (state.participants.includes(characterId)) return "你已经领取过本次群任务贡献。";
    const parsedStartedAt = new Date(state.startedAt);
    if (!Number.isFinite(parsedStartedAt.getTime())) {
      throw new CommandError("群任务开始时间损坏。", "GROUP_TASK_STATE_INVALID");
    }
    const startedAt = persistedTimestamp(parsedStartedAt);
    const completed = await QuestInstance.findOne({
      where: {
        characterId,
        questId: quest.id,
        status: "COMPLETED",
        completedAt: { [Op.gte]: startedAt },
      },
      order: [["completedAt", "DESC"], ["id", "DESC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!completed) throw new CommandError("请先完成并提交对应任务。", "GROUP_TASK_INCOMPLETE");
    const claimedAt = await this.clock.now(transaction);
    let claim: GroupTaskClaim;
    try {
      claim = await GroupTaskClaim.create({
        runId,
        groupId: group.id,
        questId: quest.id,
        characterId,
        questInstanceId: completed.id,
        ledgerTransactionId: null,
        requestId,
        claimedAt,
      }, { transaction });
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        const requestClaim = await GroupTaskClaim.findOne({
          where: { requestId },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (requestClaim) {
          if (
            requestClaim.runId === runId &&
            requestClaim.groupId === group.id &&
            requestClaim.questId === quest.id &&
            requestClaim.characterId === characterId
          ) {
            return "你已经领取过本次群任务贡献。";
          }
          throw new CommandError("requestId 已用于不同的群任务领取。", "IDEMPOTENCY_CONFLICT");
        }
        const runClaim = await GroupTaskClaim.findOne({
          where: { runId, characterId },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (runClaim) return "你已经领取过本次群任务贡献。";
        const instanceClaim = await GroupTaskClaim.findOne({
          where: { questInstanceId: completed.id },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!instanceClaim) throw error;
        throw new CommandError(
          "该任务完成记录已经用于其他群任务贡献。",
          "GROUP_TASK_INSTANCE_ALREADY_CLAIMED",
        );
      }
      throw error;
    }
    const player = await this.ledger.getOrCreateWallet("CHARACTER", characterId, "SECT_CONTRIBUTION", transaction);
    const system = await this.ledger.getSystemWallet("SECT_CONTRIBUTION", transaction);
    const transfer = await this.ledger.transfer({
      fromAccountId: system.id,
      toAccountId: player.id,
      currency: "SECT_CONTRIBUTION",
      amount: 50n,
      reason: "GROUP_TASK_CONTRIBUTION",
      requestId: rewardRequestId(completed.id),
      metadata: {
        groupId: group.id,
        runId,
        questId: quest.id,
        questInstanceId: completed.id,
        commandRequestId: requestId,
      },
    }, transaction);
    if (transfer.duplicate) {
      throw new CommandError(
        "该任务完成记录已经用于其他群任务贡献。",
        "GROUP_TASK_INSTANCE_ALREADY_CLAIMED",
      );
    }
    claim.ledgerTransactionId = transfer.transactionId;
    await claim.save({ transaction });
    state.runId = runId;
    state.participants.push(characterId);
    const memberCount = await GroupMember.count({
      where: { groupId: group.id, status: "ACTIVE" },
      transaction,
    });
    if (state.participants.length >= memberCount) state.status = "COMPLETED";
    group.tasksData = JSON.stringify(states);
    await group.save({ transaction });
    return "群任务贡献领取成功。";
  }

  private async member(
    characterId: string,
    transaction?: Transaction,
    lock = false,
  ): Promise<{ group: PlayerGroup; member: GroupMember }> {
    const member = await GroupMember.findOne({
      where: { characterId, status: "ACTIVE" },
      transaction,
    });
    if (!member) throw new CommandError("尚未加入群组。", "GROUP_NOT_FOUND");
    const group = await PlayerGroup.findByPk(member.groupId, {
      transaction,
      lock: lock && transaction ? transaction.LOCK.UPDATE : undefined,
    });
    if (!group) throw new CommandError("群组不存在。", "GROUP_NOT_FOUND");
    return { group, member };
  }
}

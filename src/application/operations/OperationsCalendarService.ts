import { createHash } from "node:crypto";
import { Op, type Transaction } from "sequelize";
import { CommandError } from "../../command/CommandError.js";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  ContentInstallationSnapshot,
  ContentManager,
} from "../../content/runtime/ContentManager.js";
import type { Database } from "../../infrastructure/database/Database.js";
import { PlayerGroup } from "../../infrastructure/database/models/PlayerGroup.js";
import {
  AdminAuditLog,
  type AdminUser,
} from "../../infrastructure/database/models/V1Models.js";
import {
  OperationsCalendarEvent,
  OperationsEventRun,
} from "../../infrastructure/database/models/V14Models.js";
import type { AppLogger } from "../../infrastructure/logging/AppLogger.js";
import type { AdminService } from "../admin/AdminService.js";
import type { EventService } from "../events/EventService.js";

export interface CalendarTarget {
  type: "SERVERS" | "PLAYER_GROUPS";
  serverIds: string[];
  groupIds?: string[];
}

export interface CalendarContentDependency {
  packId: string;
  checksum: string;
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.map(value => value.trim()).filter(Boolean))];
}

function intersects(left: readonly string[], right: readonly string[]): boolean {
  const values = new Set(left);
  return right.some(value => values.has(value));
}

export class OperationsCalendarService {
  constructor(
    private readonly database: Database,
    private readonly catalog: ContentCatalog,
    private readonly content: ContentManager,
    private readonly events: EventService,
    private readonly admin: AdminService,
    private readonly serverId: string,
    private readonly logger: AppLogger,
  ) {}

  async list(): Promise<Record<string, unknown>[]> {
    const rows = await OperationsCalendarEvent.findAll({
      order: [["startsAt", "DESC"]],
      limit: 200,
    });
    return Promise.all(rows.map(async event => ({
      ...event.toJSON(),
      target: parseJson(event.targetData, {}),
      contentDependencies: parseJson(event.contentDependenciesData, []),
      rewardPreview: parseJson(event.rewardPreviewData, {}),
      runs: (await OperationsEventRun.findAll({
        where: { eventId: event.id },
        order: [["serverId", "ASC"]],
      })).map(run => run.toJSON()),
    })));
  }

  async create(input: {
    operator: AdminUser;
    definitionId: string;
    startsAt: Date;
    endsAt: Date;
    timeZone: string;
    target: CalendarTarget;
    contentDependencies: Array<{ packId: string; checksum?: string }>;
    requestId: string;
  }): Promise<OperationsCalendarEvent> {
    const replay = await OperationsCalendarEvent.findOne({ where: { requestId: input.requestId } });
    if (replay) {
      if (replay.createdByAdminId !== input.operator.id || replay.definitionId !== input.definitionId) {
        throw new CommandError("requestId 已用于不同的运营活动。", "IDEMPOTENCY_CONFLICT");
      }
      return replay;
    }
    const definition = this.catalog.worldEvents.find(item => item.id === input.definitionId);
    if (!definition) {
      throw new CommandError("运营活动必须引用内容包中的世界事件定义。", "OPERATIONS_DEFINITION_NOT_FOUND");
    }
    this.validateSchedule(input.startsAt, input.endsAt, input.timeZone);
    const target = await this.validateTarget(input.target);
    const dependencies = await this.normalizeDependencies(input.contentDependencies);
    const rewardPreview = {
      definitionId: definition.id,
      perParticipant: {
        currencies: {
          ...(definition.rewards?.mundane ? { MUNDANE: definition.rewards.mundane } : {}),
          ...(definition.rewards?.spiritStone ? { SPIRIT_STONE: definition.rewards.spiritStone } : {}),
        },
        items: definition.rewards?.items ?? [],
      },
      delivery: "IDEMPOTENT_MAIL_CLAIM",
    };
    return this.database.transaction(async transaction => {
      const event = await OperationsCalendarEvent.create({
        definitionId: definition.id,
        title: definition.name,
        status: "DRAFT",
        approvalStatus: "DRAFT",
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        timeZone: input.timeZone,
        targetType: target.type,
        targetData: JSON.stringify(target),
        contentDependenciesData: JSON.stringify(dependencies),
        rewardPreviewData: JSON.stringify(rewardPreview),
        createdByAdminId: input.operator.id,
        approvedByAdminId: null,
        approvedAt: null,
        lastError: null,
        requestId: input.requestId,
      }, { transaction });
      await this.admin.record({
        operator: input.operator,
        action: "OPERATIONS_EVENT_CREATE",
        targetType: "OPERATIONS_EVENT",
        targetId: event.id,
        reason: "创建运营活动草稿",
        requestId: `${input.requestId}:audit`,
        metadata: { definitionId: definition.id, target },
      }, transaction);
      return event;
    });
  }

  async submit(eventId: string, operator: AdminUser, requestId: string): Promise<void> {
    await this.database.transaction(async transaction => {
      const event = await this.lockEvent(eventId, transaction);
      if (event.status === "PENDING_APPROVAL" || event.status === "APPROVED") return;
      if (event.status !== "DRAFT") {
        throw new CommandError("只有草稿活动可以提交审批。", "OPERATIONS_EVENT_STATE_INVALID");
      }
      const conflicts = await this.conflicts(event, transaction);
      if (conflicts.length) {
        throw new CommandError(`运营活动与以下排期冲突：${conflicts.join("、")}`, "OPERATIONS_EVENT_CONFLICT");
      }
      event.status = "PENDING_APPROVAL";
      event.approvalStatus = "PENDING";
      await event.save({ transaction });
      await this.admin.record({
        operator,
        action: "OPERATIONS_EVENT_SUBMIT",
        targetType: "OPERATIONS_EVENT",
        targetId: event.id,
        reason: "提交运营活动审批",
        requestId,
      }, transaction);
    });
  }

  async approve(eventId: string, operator: AdminUser, reason: string, requestId: string): Promise<void> {
    if (reason.trim().length < 4) {
      throw new CommandError("审批原因至少 4 个字符。", "ADMIN_REASON_REQUIRED");
    }
    await this.database.transaction(async transaction => {
      const event = await this.lockEvent(eventId, transaction);
      if (event.approvalStatus === "APPROVED") return;
      if (event.status !== "PENDING_APPROVAL" || event.approvalStatus !== "PENDING") {
        throw new CommandError("活动尚未进入待审批状态。", "OPERATIONS_EVENT_STATE_INVALID");
      }
      const conflicts = await this.conflicts(event, transaction);
      if (conflicts.length) {
        throw new CommandError(`运营活动与以下排期冲突：${conflicts.join("、")}`, "OPERATIONS_EVENT_CONFLICT");
      }
      const target = parseJson<CalendarTarget>(event.targetData, { type: "SERVERS", serverIds: [] });
      for (const serverId of target.serverIds) {
        await OperationsEventRun.findOrCreate({
          where: { eventId: event.id, serverId },
          defaults: {
            eventId: event.id,
            serverId,
            status: "PENDING",
            rollbackSnapshotData: null,
            worldEventInstanceIdsData: null,
            activatedAt: null,
            deactivatedAt: null,
            lastError: null,
          },
          transaction,
        });
      }
      event.status = "APPROVED";
      event.approvalStatus = "APPROVED";
      event.approvedByAdminId = operator.id;
      event.approvedAt = new Date();
      await event.save({ transaction });
      await this.admin.record({
        operator,
        action: "OPERATIONS_EVENT_APPROVE",
        targetType: "OPERATIONS_EVENT",
        targetId: event.id,
        reason,
        requestId,
      }, transaction);
    });
    await this.reconcile();
  }

  async cancel(eventId: string, operator: AdminUser, reason: string, requestId: string): Promise<void> {
    if (reason.trim().length < 4) {
      throw new CommandError("取消原因至少 4 个字符。", "ADMIN_REASON_REQUIRED");
    }
    await this.database.transaction(async transaction => {
      const event = await this.lockEvent(eventId, transaction);
      if (event.status === "CANCELLED") return;
      if (["COMPLETED", "ROLLED_BACK"].includes(event.status)) {
        throw new CommandError("已结束活动不能取消。", "OPERATIONS_EVENT_STATE_INVALID");
      }
      event.status = "CANCELLED";
      await event.save({ transaction });
      await OperationsEventRun.update(
        { status: "SKIPPED", deactivatedAt: new Date() },
        { where: { eventId, status: "PENDING" }, transaction },
      );
      await this.admin.record({
        operator,
        action: "OPERATIONS_EVENT_CANCEL",
        targetType: "OPERATIONS_EVENT",
        targetId: event.id,
        reason,
        requestId,
      }, transaction);
    });
    await this.reconcile();
  }

  async reconcile(now = new Date()): Promise<void> {
    const events = await OperationsCalendarEvent.findAll({
      where: {
        status: { [Op.in]: ["APPROVED", "ACTIVE", "CANCELLED"] },
      },
      order: [["startsAt", "ASC"]],
    });
    for (const event of events) {
      const target = parseJson<CalendarTarget>(event.targetData, { type: "SERVERS", serverIds: [] });
      if (!target.serverIds.includes(this.serverId)) continue;
      const [run] = await OperationsEventRun.findOrCreate({
        where: { eventId: event.id, serverId: this.serverId },
        defaults: {
          eventId: event.id,
          serverId: this.serverId,
          status: "PENDING",
          rollbackSnapshotData: null,
          worldEventInstanceIdsData: null,
          activatedAt: null,
          deactivatedAt: null,
          lastError: null,
        },
      });
      if (event.status === "CANCELLED") {
        if (["ACTIVATING", "ACTIVE", "DEACTIVATING"].includes(run.status)) {
          await this.deactivate(event, run, true);
        }
        continue;
      }
      if (event.endsAt <= now) {
        if (["ACTIVE", "DEACTIVATING"].includes(run.status)) {
          await this.deactivate(event, run, false);
        } else if (["PENDING", "ACTIVATING"].includes(run.status)) {
          run.status = "SKIPPED";
          run.deactivatedAt = now;
          await run.save();
          await this.refreshEventStatus(event.id);
        }
        continue;
      }
      if (event.startsAt <= now && ["PENDING", "ACTIVATING"].includes(run.status)) {
        await this.activate(event, run);
      }
    }
  }

  private async activate(event: OperationsCalendarEvent, run: OperationsEventRun): Promise<void> {
    const dependencies = parseJson<CalendarContentDependency[]>(event.contentDependenciesData, []);
    const target = parseJson<CalendarTarget>(event.targetData, { type: "SERVERS", serverIds: [] });
    let snapshots = parseJson<ContentInstallationSnapshot[]>(run.rollbackSnapshotData ?? "[]", []);
    try {
      if (!snapshots.length) {
        snapshots = await Promise.all(dependencies.map(item => this.content.installationSnapshot(item.packId)));
        run.rollbackSnapshotData = JSON.stringify(snapshots);
      }
      run.status = "ACTIVATING";
      run.lastError = null;
      await run.save();
      if (target.type === "SERVERS") {
        for (const dependency of dependencies) {
          await this.content.enable(dependency.packId, dependency.checksum);
        }
      } else {
        for (const dependency of dependencies) {
          const snapshot = snapshots.find(item => item.packId === dependency.packId);
          if (!snapshot?.enabled || snapshot.checksum !== dependency.checksum) {
            throw new CommandError(
              "玩家分组活动不能在共享进程中切换全局内容版本，请先完成内容灰度或正式发布。",
              "OPERATIONS_TARGET_CONTENT_UNSAFE",
            );
          }
        }
      }
      const instanceIds: string[] = [];
      if (target.type === "SERVERS") {
        const instance = await this.database.transaction(transaction =>
          this.events.startWorld(event.definitionId, transaction),
        );
        instanceIds.push(instance.id);
      } else {
        for (const groupId of target.groupIds ?? []) {
          const instance = await this.database.transaction(transaction =>
            this.events.startWorld(event.definitionId, transaction, "GROUP", groupId),
          );
          instanceIds.push(instance.id);
        }
      }
      run.worldEventInstanceIdsData = JSON.stringify(instanceIds);
      run.status = "ACTIVE";
      run.activatedAt = new Date();
      await run.save();
      event.status = "ACTIVE";
      event.lastError = null;
      await event.save();
      await this.systemAudit(event, "OPERATIONS_EVENT_AUTO_ACTIVATE", "数据库时间触发自动启用");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      for (const snapshot of [...snapshots].reverse()) {
        try {
          await this.content.restoreInstallation(snapshot);
        } catch (restoreError) {
          this.logger.error("运营活动失败回滚内容包时出错。", restoreError, {
            eventId: event.id,
            packId: snapshot.packId,
          });
        }
      }
      run.status = "ROLLED_BACK";
      run.lastError = message;
      run.deactivatedAt = new Date();
      await run.save();
      event.status = "ROLLED_BACK";
      event.lastError = message;
      await event.save();
      await this.systemAudit(event, "OPERATIONS_EVENT_AUTO_ROLLBACK", message);
    }
  }

  private async deactivate(
    event: OperationsCalendarEvent,
    run: OperationsEventRun,
    cancelled: boolean,
  ): Promise<void> {
    run.status = "DEACTIVATING";
    await run.save();
    try {
      const instanceIds = parseJson<string[]>(run.worldEventInstanceIdsData ?? "[]", []);
      for (const instanceId of instanceIds) {
        await this.database.transaction(transaction =>
          this.events.settleWorld(instanceId, true, transaction),
        );
      }
      const target = parseJson<CalendarTarget>(event.targetData, { type: "SERVERS", serverIds: [] });
      if (target.type === "SERVERS") {
        const snapshots = parseJson<ContentInstallationSnapshot[]>(run.rollbackSnapshotData ?? "[]", []);
        for (const snapshot of [...snapshots].reverse()) {
          await this.content.restoreInstallation(snapshot);
        }
      }
      run.status = "COMPLETED";
      run.deactivatedAt = new Date();
      run.lastError = null;
      await run.save();
      if (!cancelled) await this.refreshEventStatus(event.id);
      await this.systemAudit(event, "OPERATIONS_EVENT_AUTO_DEACTIVATE", "数据库时间触发自动停用");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      run.status = "FAILED";
      run.lastError = message;
      await run.save();
      event.status = "FAILED";
      event.lastError = message;
      await event.save();
      await this.systemAudit(event, "OPERATIONS_EVENT_DEACTIVATE_FAILED", message);
    }
  }

  private async refreshEventStatus(eventId: string): Promise<void> {
    const event = await OperationsCalendarEvent.findByPk(eventId);
    if (!event || event.status === "CANCELLED") return;
    const runs = await OperationsEventRun.findAll({ where: { eventId } });
    if (runs.some(run => run.status === "ACTIVE")) event.status = "ACTIVE";
    else if (runs.some(run => run.status === "FAILED")) event.status = "FAILED";
    else if (runs.some(run => run.status === "ROLLED_BACK")) event.status = "ROLLED_BACK";
    else if (runs.length && runs.every(run => ["COMPLETED", "SKIPPED"].includes(run.status))) {
      event.status = "COMPLETED";
    }
    await event.save();
  }

  private async normalizeDependencies(
    dependencies: Array<{ packId: string; checksum?: string }>,
  ): Promise<CalendarContentDependency[]> {
    if (dependencies.length > 20) {
      throw new CommandError("单个活动最多引用 20 个内容包。", "OPERATIONS_DEPENDENCY_LIMIT");
    }
    const output: CalendarContentDependency[] = [];
    for (const item of dependencies) {
      const packId = item.packId.trim();
      const snapshot = await this.content.installationSnapshot(packId);
      const checksum = item.checksum?.trim() || snapshot.checksum;
      if (!checksum) {
        throw new CommandError(`内容包没有可用版本：${packId}`, "OPERATIONS_DEPENDENCY_MISSING");
      }
      await this.content.buildRolloutCandidate(packId, checksum);
      output.push({ packId, checksum });
    }
    return output;
  }

  private validateSchedule(startsAt: Date, endsAt: Date, timeZone: string): void {
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || startsAt >= endsAt) {
      throw new CommandError("活动开始时间必须早于结束时间。", "OPERATIONS_SCHEDULE_INVALID");
    }
    if (endsAt.getTime() - startsAt.getTime() > 180 * 24 * 60 * 60_000) {
      throw new CommandError("单个活动最长持续 180 天。", "OPERATIONS_SCHEDULE_INVALID");
    }
    try {
      new Intl.DateTimeFormat("zh-CN", { timeZone }).format(startsAt);
    } catch {
      throw new CommandError("活动时区无效。", "OPERATIONS_TIME_ZONE_INVALID");
    }
  }

  private async validateTarget(input: CalendarTarget): Promise<CalendarTarget> {
    if (!["SERVERS", "PLAYER_GROUPS"].includes(input.type)) {
      throw new CommandError("活动目标类型无效。", "OPERATIONS_TARGET_INVALID");
    }
    const serverIds = unique(input.serverIds);
    if (!serverIds.length || serverIds.length > 50 || serverIds.some(id => !/^[A-Za-z0-9_-]{1,64}$/u.test(id))) {
      throw new CommandError("活动必须指定 1 到 50 个合法服务器 ID。", "OPERATIONS_TARGET_INVALID");
    }
    if (input.type === "SERVERS") return { type: input.type, serverIds };
    const groupIds = unique(input.groupIds ?? []);
    if (!groupIds.length || groupIds.length > 50) {
      throw new CommandError("玩家分组活动必须指定 1 到 50 个分组。", "OPERATIONS_TARGET_INVALID");
    }
    const count = await PlayerGroup.count({ where: { id: { [Op.in]: groupIds } } });
    if (count !== groupIds.length) {
      throw new CommandError("活动引用了不存在的玩家分组。", "OPERATIONS_TARGET_INVALID");
    }
    return { type: input.type, serverIds, groupIds };
  }

  private async conflicts(event: OperationsCalendarEvent, transaction: Transaction): Promise<string[]> {
    const candidates = await OperationsCalendarEvent.findAll({
      where: {
        id: { [Op.ne]: event.id },
        status: { [Op.in]: ["PENDING_APPROVAL", "APPROVED", "ACTIVE"] },
        startsAt: { [Op.lt]: event.endsAt },
        endsAt: { [Op.gt]: event.startsAt },
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const target = parseJson<CalendarTarget>(event.targetData, { type: "SERVERS", serverIds: [] });
    const dependencies = parseJson<CalendarContentDependency[]>(event.contentDependenciesData, []);
    return candidates.filter(candidate => {
      const otherTarget = parseJson<CalendarTarget>(candidate.targetData, { type: "SERVERS", serverIds: [] });
      if (!intersects(target.serverIds, otherTarget.serverIds)) return false;
      const otherDependencies = parseJson<CalendarContentDependency[]>(candidate.contentDependenciesData, []);
      return event.definitionId === candidate.definitionId
        || intersects(dependencies.map(item => item.packId), otherDependencies.map(item => item.packId));
    }).map(candidate => candidate.id);
  }

  private async lockEvent(eventId: string, transaction: Transaction): Promise<OperationsCalendarEvent> {
    const event = await OperationsCalendarEvent.findByPk(eventId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!event) throw new CommandError("运营活动不存在。", "OPERATIONS_EVENT_NOT_FOUND");
    return event;
  }

  private async systemAudit(
    event: OperationsCalendarEvent,
    action: string,
    reason: string,
  ): Promise<void> {
    const requestId = `ops:${createHash("sha256")
      .update(`${event.id}:${this.serverId}:${action}`)
      .digest("hex")
      .slice(0, 60)}`;
    await AdminAuditLog.findOrCreate({
      where: { requestId },
      defaults: {
        adminUserId: event.approvedByAdminId ?? event.createdByAdminId,
        action,
        targetType: "OPERATIONS_EVENT",
        targetId: event.id,
        reason,
        requestId,
        metadata: JSON.stringify({ serverId: this.serverId }),
      },
    });
  }
}

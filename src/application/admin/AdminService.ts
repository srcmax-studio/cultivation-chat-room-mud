import { Op, QueryTypes, type Transaction } from "sequelize";
import { CommandError } from "../../command/CommandError.js";
import type { Database } from "../../infrastructure/database/Database.js";
import { Account } from "../../infrastructure/database/models/Account.js";
import { AuditLog } from "../../infrastructure/database/models/AuditLog.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { PlayerReport } from "../../infrastructure/database/models/PlayerReport.js";
import { SessionRecord } from "../../infrastructure/database/models/SessionRecord.js";
import { WalletAccount, type Currency } from "../../infrastructure/database/models/WalletAccount.js";
import {
  AdminAuditLog,
  Organization,
  OrganizationMember,
  type AdminUser,
} from "../../infrastructure/database/models/V1Models.js";
import {
  SectApplication,
  SectQueueJob,
} from "../../infrastructure/database/models/V13Models.js";
import type { LedgerService } from "../economy/LedgerService.js";
import type { TargetResolver } from "../social/TargetResolver.js";

export class AdminService {
  constructor(
    private readonly database: Database,
    private readonly ledger: LedgerService,
    private readonly targets: TargetResolver,
  ) {}

  async dashboard(connectionCounts: Readonly<Record<string, number>>): Promise<Record<string, unknown>> {
    const since = new Date(Date.now() - 60 * 60_000);
    const [accounts, characters, online, commands, health] = await Promise.all([
      Account.count(),
      Character.count(),
      SessionRecord.count({ where: { disconnectedAt: null } }),
      this.database.sequelize.query<{ total: number; errors: number; average_latency: number }>(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN status = 'ERROR' THEN 1 ELSE 0 END) AS errors,
                COALESCE(AVG(duration_ms), 0) AS average_latency
         FROM audit_logs WHERE created_at >= :since`,
        { replacements: { since }, type: QueryTypes.SELECT, plain: true },
      ),
      this.database.ping(),
    ]);
    return {
      health: health ? "ready" : "database_down",
      accounts,
      characters,
      online,
      connections: connectionCounts,
      commandHour: {
        total: Number(commands?.total ?? 0),
        errors: Number(commands?.errors ?? 0),
        averageLatencyMs: Number(commands?.average_latency ?? 0),
      },
    };
  }

  async search(query: string): Promise<Record<string, unknown>[]> {
    const value = query.trim();
    const accounts = await Account.findAll({
      where: value
        ? { username: { [Op.like]: `%${value}%` } }
        : undefined,
      attributes: ["id", "username", "role", "bannedUntil", "mutedUntil", "createdAt"],
      limit: 50,
    });
    const characters = await Character.findAll({
      where: value
        ? {
            [Op.or]: [
              { name: { [Op.like]: `%${value}%` } },
              { publicId: { [Op.like]: `%${value}%` } },
            ],
          }
        : undefined,
      attributes: ["id", "accountId", "publicId", "name", "createdAt"],
      limit: 50,
    });
    const byAccount = new Map(characters.map(character => [character.accountId, character]));
    const output: Record<string, unknown>[] = accounts.map(account => ({
      id: account.id,
      username: account.username,
      role: account.role,
      bannedUntil: account.bannedUntil,
      mutedUntil: account.mutedUntil,
      createdAt: account.createdAt,
      character: byAccount.get(account.id)?.toJSON() ?? null,
    }));
    output.push(
      ...characters
        .filter(character => !accounts.some(account => account.id === character.accountId))
        .map(character => ({ character: character.toJSON() })),
    );
    return output;
  }

  async moderate(input: {
    operator: AdminUser;
    target: string;
    action: "ban" | "unban" | "mute" | "unmute";
    minutes?: number;
    reason: string;
    requestId: string;
  }): Promise<void> {
    if (input.reason.trim().length < 4) throw new CommandError("操作原因至少 4 个字符。", "ADMIN_REASON_REQUIRED");
    if (!["ban", "unban", "mute", "unmute"].includes(input.action)) {
      throw new CommandError("管理动作无效。", "MODERATION_ACTION_INVALID");
    }
    const minutes = input.minutes ?? 60;
    if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 525_600) {
      throw new CommandError("管理时长必须是 1 到 525600 分钟的整数。", "MODERATION_DURATION_INVALID");
    }
    const target = await this.targets.resolve(input.target);
    const account = await Account.findByPk(target.accountId);
    if (!account) throw new CommandError("目标账号不存在。", "ACCOUNT_NOT_FOUND");
    const until = new Date(Date.now() + minutes * 60_000);
    if (input.action === "ban") account.bannedUntil = until;
    if (input.action === "unban") account.bannedUntil = null;
    if (input.action === "mute") account.mutedUntil = until;
    if (input.action === "unmute") account.mutedUntil = null;
    await this.database.transaction(async transaction => {
      await account.save({ transaction });
      await this.record({
        operator: input.operator,
        action: `MODERATION_${input.action.toUpperCase()}`,
        targetType: "ACCOUNT",
        targetId: account.id,
        reason: input.reason,
        requestId: input.requestId,
        metadata: { characterId: target.id, until: until.toISOString() },
      }, transaction);
    });
  }

  reports(): Promise<PlayerReport[]> {
    return PlayerReport.findAll({ order: [["createdAt", "DESC"]], limit: 100 });
  }

  async resolveReport(input: {
    operator: AdminUser;
    reportId: string;
    resolution: string;
    requestId: string;
  }): Promise<void> {
    await this.database.transaction(async transaction => {
      const report = await PlayerReport.findByPk(input.reportId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!report) throw new CommandError("举报不存在。", "REPORT_NOT_FOUND");
      report.status = "RESOLVED";
      report.resolvedByAccountId = input.operator.id;
      report.resolution = input.resolution;
      await report.save({ transaction });
      await this.record({
        operator: input.operator,
        action: "REPORT_RESOLVE",
        targetType: "REPORT",
        targetId: report.id,
        reason: input.resolution,
        requestId: input.requestId,
      }, transaction);
    });
  }

  async economy(characterQuery?: string): Promise<Record<string, unknown>> {
    const character = characterQuery ? await this.targets.resolve(characterQuery) : null;
    const wallets = await WalletAccount.findAll({
      where: character ? { ownerType: "CHARACTER", ownerId: character.id } : undefined,
      order: [["updatedAt", "DESC"]],
      limit: 100,
    });
    const anomalies = await this.database.sequelize.query<{
      negative_players: number;
      unbalanced_transactions: number;
    }>(
      `SELECT
        (SELECT COUNT(*) FROM wallet_accounts WHERE owner_type <> 'SYSTEM' AND balance < 0) AS negative_players,
        (SELECT COUNT(*) FROM (
          SELECT transaction_id FROM ledger_entries GROUP BY transaction_id HAVING SUM(amount) <> 0
        ) broken) AS unbalanced_transactions`,
      { type: QueryTypes.SELECT, plain: true },
    );
    return {
      character: character?.toJSON() ?? null,
      wallets: wallets.map(wallet => wallet.toJSON()),
      anomalies: {
        negativePlayers: Number(anomalies?.negative_players ?? 0),
        unbalancedTransactions: Number(anomalies?.unbalanced_transactions ?? 0),
      },
    };
  }

  async compensate(input: {
    operator: AdminUser;
    target: string;
    currency: Currency;
    amount: bigint;
    reason: string;
    requestId: string;
  }): Promise<void> {
    if (input.amount < 1n) throw new CommandError("补偿金额必须为正整数。", "COMPENSATION_AMOUNT_INVALID");
    if (input.reason.trim().length < 4) throw new CommandError("操作原因至少 4 个字符。", "ADMIN_REASON_REQUIRED");
    const target = await this.targets.resolve(input.target);
    await this.database.transaction(async transaction => {
      const player = await this.ledger.getOrCreateWallet("CHARACTER", target.id, input.currency, transaction);
      const system = await this.ledger.getSystemWallet(input.currency, transaction);
      const result = await this.ledger.transfer({
        fromAccountId: system.id,
        toAccountId: player.id,
        currency: input.currency,
        amount: input.amount,
        reason: "ADMIN_COMPENSATION",
        requestId: input.requestId,
        metadata: { adminUserId: input.operator.id, targetCharacterId: target.id, reason: input.reason },
      }, transaction);
      await this.record({
        operator: input.operator,
        action: "ECONOMY_COMPENSATE",
        targetType: "CHARACTER",
        targetId: target.id,
        reason: input.reason,
        requestId: `${input.requestId}:audit`,
        metadata: { currency: input.currency, amount: input.amount.toString(), ledgerTransactionId: result.transactionId },
      }, transaction);
    });
  }

  adminAudit(): Promise<AdminAuditLog[]> {
    return AdminAuditLog.findAll({ order: [["createdAt", "DESC"]], limit: 200 });
  }

  commandAudit(): Promise<AuditLog[]> {
    return AuditLog.findAll({ order: [["createdAt", "DESC"]], limit: 200 });
  }

  async sects(): Promise<Record<string, unknown>[]> {
    const organizations = await Organization.findAll({
      where: { type: "SECT" },
      order: [["createdAt", "DESC"]],
      limit: 100,
    });
    return Promise.all(organizations.map(async organization => {
      const [members, applications, activeQueues] = await Promise.all([
        OrganizationMember.count({
          where: { organizationId: organization.id, role: ["OWNER", "ELDER", "STEWARD", "MEMBER"] },
        }),
        SectApplication.count({ where: { organizationId: organization.id, status: "PENDING" } }),
        SectQueueJob.count({ where: { organizationId: organization.id, status: "ACTIVE" } }),
      ]);
      return {
        id: organization.id,
        name: organization.name,
        status: organization.status,
        ownerCharacterId: organization.ownerCharacterId,
        announcement: organization.announcement,
        members,
        pendingApplications: applications,
        activeQueues,
        createdAt: organization.createdAt,
      };
    }));
  }

  async governSect(input: {
    operator: AdminUser;
    target: string;
    action: "freeze" | "unfreeze" | "cancel_queue";
    reason: string;
    requestId: string;
  }): Promise<void> {
    if (input.reason.trim().length < 4) throw new CommandError("操作原因至少 4 个字符。", "ADMIN_REASON_REQUIRED");
    if (!["freeze", "unfreeze", "cancel_queue"].includes(input.action)) {
      throw new CommandError("宗门治理动作无效。", "SECT_GOVERNANCE_ACTION_INVALID");
    }
    await this.database.transaction(async transaction => {
      const auditAction = `SECT_${input.action.toUpperCase()}`;
      const replay = await AdminAuditLog.findOne({
        where: { requestId: input.requestId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (replay) {
        if (
          replay.adminUserId !== input.operator.id ||
          replay.action !== auditAction ||
          replay.targetId !== input.target
        ) throw new CommandError("requestId 已用于不同的管理操作。", "IDEMPOTENCY_CONFLICT");
        return;
      }
      const organization = await Organization.findByPk(input.target, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!organization || organization.type !== "SECT") {
        throw new CommandError("宗门不存在。", "SECT_NOT_FOUND");
      }
      if (input.action === "freeze") organization.status = "SUSPENDED";
      if (input.action === "unfreeze") organization.status = "ACTIVE";
      if (input.action === "cancel_queue") {
        await SectQueueJob.update(
          { status: "CANCELLED", settledAt: new Date() },
          { where: { organizationId: organization.id, status: "ACTIVE" }, transaction },
        );
      }
      await organization.save({ transaction });
      await this.record({
        operator: input.operator,
        action: auditAction,
        targetType: "SECT",
        targetId: organization.id,
        reason: input.reason,
        requestId: input.requestId,
        metadata: { status: organization.status },
      }, transaction);
    });
  }

  async record(
    input: {
      operator: AdminUser;
      action: string;
      targetType: string;
      targetId: string;
      reason: string;
      requestId: string;
      metadata?: Record<string, unknown>;
    },
    transaction?: Transaction,
  ): Promise<void> {
    await AdminAuditLog.create({
      adminUserId: input.operator.id,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      requestId: input.requestId,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    }, transaction ? { transaction } : undefined);
  }
}

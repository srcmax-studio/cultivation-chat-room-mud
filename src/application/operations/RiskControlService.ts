import { createHash } from "node:crypto";
import { Op, QueryTypes, type Transaction } from "sequelize";
import { CommandError } from "../../command/CommandError.js";
import type { Database } from "../../infrastructure/database/Database.js";
import { Account } from "../../infrastructure/database/models/Account.js";
import { ModerationAppeal } from "../../infrastructure/database/models/ModerationAppeal.js";
import {
  AdminAuditLog,
  type AdminUser,
} from "../../infrastructure/database/models/V1Models.js";
import {
  RiskGovernanceCase,
  RiskSignal,
  type RiskSeverity,
} from "../../infrastructure/database/models/V14Models.js";
import type { AdminService } from "../admin/AdminService.js";
import type { TargetResolver } from "../social/TargetResolver.js";

interface RiskCandidate {
  signalType: string;
  severity: RiskSeverity;
  subjectType: string;
  subjectId: string;
  score: number;
  evidence: Record<string, unknown>;
  fingerprintKey: string;
}

interface TransferEdge {
  from: string;
  to: string;
  count: number;
  amount: bigint;
}

export function inflationRateBps(currentSupply: bigint, netIssued: bigint): number {
  const priorSupply = currentSupply - netIssued;
  if (priorSupply <= 0n) return netIssued > 0n ? 10_000 : netIssued < 0n ? -10_000 : 0;
  const value = netIssued * 10_000n / priorSupply;
  const bounded = value > 1_000_000n ? 1_000_000n : value < -1_000_000n ? -1_000_000n : value;
  return Number(bounded);
}

export function adminActionRisk(action: string): RiskSeverity {
  if (/COMPENSATE|PROMOTE_LIVE|ROLLBACK|AUTO_ROLLBACK|TEMP_BAN|MODERATION_BAN/u.test(action)) {
    return "CRITICAL";
  }
  if (/CONTENT_|OPERATIONS_EVENT_APPROVE|SECT_FREEZE|APPEAL_REVOKE/u.test(action)) return "HIGH";
  if (/MUTE|REPORT_|RISK_/u.test(action)) return "MEDIUM";
  return "LOW";
}

function big(value: unknown): bigint {
  try {
    return BigInt(String(value ?? 0));
  } catch {
    return 0n;
  }
}

function sqlUtc(value: Date): string {
  return value.toISOString().slice(0, 19).replace("T", " ");
}

function json(value: string | null): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value ?? "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

export class RiskControlService {
  constructor(
    private readonly database: Database,
    private readonly targets: TargetResolver,
    private readonly admin: AdminService,
    private readonly hashSalt: string,
  ) {}

  async dashboard(days = 14): Promise<Record<string, unknown>> {
    const windowDays = Number.isSafeInteger(days) ? Math.min(90, Math.max(1, days)) : 14;
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60_000);
    const [economy, anomalies, transfers, commandTrend, signals, cases, appeals, audits] = await Promise.all([
      this.economyReport(since),
      this.ledgerAnomalies(),
      this.transferGraph(since),
      this.commandTrend(since),
      RiskSignal.findAll({ order: [["lastSeenAt", "DESC"]], limit: 200 }),
      RiskGovernanceCase.findAll({ order: [["createdAt", "DESC"]], limit: 200 }),
      ModerationAppeal.findAll({ order: [["createdAt", "DESC"]], limit: 200 }),
      AdminAuditLog.findAll({ order: [["createdAt", "DESC"]], limit: 100 }),
    ]);
    return {
      windowDays,
      economy,
      anomalies,
      transferGraph: {
        nodes: [...new Set(transfers.flatMap(edge => [edge.from, edge.to]))],
        edges: transfers.map(edge => ({ ...edge, amount: edge.amount.toString() })),
      },
      commandTrend,
      signals: signals.map(signal => ({ ...signal.toJSON(), evidence: json(signal.evidenceData) })),
      cases: cases.map(item => item.toJSON()),
      appeals: appeals.map(item => item.toJSON()),
      adminRisk: audits.map(item => ({
        ...item.toJSON(),
        risk: adminActionRisk(item.action),
      })),
      retention: {
        commandAuditDays: 90,
        disconnectedSessionDays: 30,
        riskEvidenceDays: 180,
        networkEvidence: "SALTED_SHA256_ONLY",
      },
    };
  }

  async scan(operator?: AdminUser, requestId?: string): Promise<{ created: number; refreshed: number }> {
    const now = new Date();
    const candidates = await this.detect(now);
    let created = 0;
    let refreshed = 0;
    for (const candidate of candidates) {
      const result = await this.upsert(candidate, now);
      if (result) created += 1;
      else refreshed += 1;
    }
    if (operator && requestId) {
      await this.admin.record({
        operator,
        action: "RISK_SCAN_RUN",
        targetType: "RISK_SCAN",
        targetId: now.toISOString(),
        reason: "执行风险信号扫描",
        requestId,
        metadata: { created, refreshed, candidates: candidates.length },
      });
    }
    return { created, refreshed };
  }

  async applyCase(input: {
    operator: AdminUser;
    target: string;
    riskSignalId?: string;
    action: "WARNING" | "MUTE" | "TEMP_BAN";
    ruleId: string;
    durationMinutes: number;
    reason: string;
    requestId: string;
  }): Promise<RiskGovernanceCase> {
    if (!/^[A-Z0-9][A-Z0-9_.-]{2,63}$/u.test(input.ruleId)) {
      throw new CommandError("治理规则 ID 必须是 3 到 64 位大写稳定标识。", "RISK_RULE_INVALID");
    }
    if (!["WARNING", "MUTE", "TEMP_BAN"].includes(input.action)) {
      throw new CommandError("治理动作无效。", "RISK_ACTION_INVALID");
    }
    if (input.reason.trim().length < 8) {
      throw new CommandError("治理原因至少 8 个字符。", "ADMIN_REASON_REQUIRED");
    }
    const duration = input.action === "WARNING" ? 0 : input.durationMinutes;
    if (input.action !== "WARNING" && (
      !Number.isSafeInteger(duration) || duration < 1 || duration > 43_200
    )) {
      throw new CommandError("风险处罚只能是 1 到 43200 分钟的临时措施。", "RISK_DURATION_INVALID");
    }
    const character = await this.targets.resolve(input.target);
    const reason = input.reason.trim();
    const replay = await RiskGovernanceCase.findOne({ where: { requestId: input.requestId } });
    if (replay) {
      if (
        replay.createdByAdminId !== input.operator.id
        || replay.targetAccountId !== character.accountId
        || replay.riskSignalId !== (input.riskSignalId ?? null)
        || replay.action !== input.action
        || replay.ruleId !== input.ruleId
        || replay.durationMinutes !== duration
        || replay.reason !== reason
      ) {
        throw new CommandError("requestId 已用于不同的治理案件。", "IDEMPOTENCY_CONFLICT");
      }
      return replay;
    }
    const now = new Date();
    const expiresAt = duration ? new Date(now.getTime() + duration * 60_000) : null;
    return this.database.transaction(async transaction => {
      const account = await Account.findByPk(character.accountId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!account) throw new CommandError("治理目标账号不存在。", "ACCOUNT_NOT_FOUND");
      let signal: RiskSignal | null = null;
      if (input.riskSignalId) {
        signal = await RiskSignal.findByPk(input.riskSignalId, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!signal) throw new CommandError("风险信号不存在。", "RISK_SIGNAL_NOT_FOUND");
      }
      if (input.action === "MUTE" && expiresAt && (!account.mutedUntil || account.mutedUntil < expiresAt)) {
        account.mutedUntil = expiresAt;
      }
      if (input.action === "TEMP_BAN" && expiresAt && (!account.bannedUntil || account.bannedUntil < expiresAt)) {
        account.bannedUntil = expiresAt;
      }
      await account.save({ transaction });
      const governance = await RiskGovernanceCase.create({
        riskSignalId: signal?.id ?? null,
        targetAccountId: account.id,
        action: input.action,
        status: "APPLIED",
        ruleId: input.ruleId,
        reason,
        durationMinutes: duration,
        startsAt: now,
        expiresAt,
        appealId: null,
        resolution: null,
        createdByAdminId: input.operator.id,
        resolvedByAdminId: null,
        requestId: input.requestId,
      }, { transaction });
      if (signal) {
        signal.status = "ACTIONED";
        await signal.save({ transaction });
      }
      await this.admin.record({
        operator: input.operator,
        action: `RISK_CASE_${input.action}`,
        targetType: "ACCOUNT",
        targetId: account.id,
        reason,
        requestId: `${input.requestId}:audit`,
        metadata: {
          caseId: governance.id,
          signalId: signal?.id,
          ruleId: input.ruleId,
          expiresAt: expiresAt?.toISOString(),
        },
      }, transaction);
      return governance;
    });
  }

  async resolveAppeal(input: {
    operator: AdminUser;
    appealId: string;
    decision: "UPHOLD" | "REVOKE";
    resolution: string;
    requestId: string;
  }): Promise<void> {
    if (!input.resolution.trim()) {
      throw new CommandError("申诉处理结论不能为空。", "APPEAL_RESOLUTION_REQUIRED");
    }
    await this.database.transaction(async transaction => {
      const appeal = await ModerationAppeal.findByPk(input.appealId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!appeal) throw new CommandError("申诉不存在。", "APPEAL_NOT_FOUND");
      if (appeal.status === "RESOLVED") return;
      const governance = await RiskGovernanceCase.findOne({
        where: {
          targetAccountId: appeal.accountId,
          [Op.or]: [
            { appealId: appeal.id },
            { status: { [Op.in]: ["APPLIED", "APPEALED"] } },
          ],
        },
        order: [["createdAt", "DESC"]],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (governance) {
        governance.appealId = appeal.id;
        governance.status = input.decision === "REVOKE" ? "REVOKED" : "UPHELD";
        governance.resolution = input.resolution.trim();
        governance.resolvedByAdminId = input.operator.id;
        if (input.decision === "REVOKE") {
          await this.clearPenalty(governance, transaction);
        }
        await governance.save({ transaction });
      }
      appeal.status = "RESOLVED";
      appeal.resolution = input.resolution.trim();
      await appeal.save({ transaction });
      await this.admin.record({
        operator: input.operator,
        action: `RISK_APPEAL_${input.decision}`,
        targetType: "APPEAL",
        targetId: appeal.id,
        reason: input.resolution.trim(),
        requestId: input.requestId,
        metadata: { caseId: governance?.id ?? null },
      }, transaction);
    });
  }

  async revokeCase(
    caseId: string,
    operator: AdminUser,
    reason: string,
    requestId: string,
  ): Promise<void> {
    if (reason.trim().length < 4) {
      throw new CommandError("解除原因至少 4 个字符。", "ADMIN_REASON_REQUIRED");
    }
    await this.database.transaction(async transaction => {
      const governance = await RiskGovernanceCase.findByPk(caseId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!governance) throw new CommandError("治理案件不存在。", "RISK_CASE_NOT_FOUND");
      if (governance.status === "REVOKED") return;
      await this.clearPenalty(governance, transaction);
      governance.status = "REVOKED";
      governance.resolution = reason.trim();
      governance.resolvedByAdminId = operator.id;
      await governance.save({ transaction });
      await this.admin.record({
        operator,
        action: "RISK_CASE_REVOKE",
        targetType: "RISK_CASE",
        targetId: governance.id,
        reason: reason.trim(),
        requestId,
      }, transaction);
    });
  }

  async expireCases(now = new Date()): Promise<number> {
    const rows = await RiskGovernanceCase.findAll({
      where: {
        status: { [Op.in]: ["APPLIED", "APPEALED", "UPHELD"] },
        expiresAt: { [Op.lte]: now },
      },
    });
    for (const governance of rows) {
      await this.database.transaction(async transaction => {
        const locked = await RiskGovernanceCase.findByPk(governance.id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!locked || locked.status === "EXPIRED") return;
        await this.clearPenalty(locked, transaction, now);
        locked.status = "EXPIRED";
        locked.resolution = "临时治理措施按数据库时间到期。";
        await locked.save({ transaction });
      });
    }
    return rows.length;
  }

  async prometheusLines(): Promise<string[]> {
    const [anomalies, economy, signals] = await Promise.all([
      this.ledgerAnomalies(),
      this.economyReport(new Date(Date.now() - 24 * 60 * 60_000)),
      RiskSignal.findAll({ where: { status: "OPEN" } }),
    ]);
    const severity = new Map<RiskSeverity, number>([
      ["LOW", 0], ["MEDIUM", 0], ["HIGH", 0], ["CRITICAL", 0],
    ]);
    for (const signal of signals) severity.set(signal.severity, (severity.get(signal.severity) ?? 0) + 1);
    return [
      "# HELP mud_ledger_negative_wallets Non-system wallets with a negative balance.",
      "# TYPE mud_ledger_negative_wallets gauge",
      `mud_ledger_negative_wallets ${anomalies.negativeWallets}`,
      "# HELP mud_ledger_unbalanced_transactions Ledger transactions whose entries do not sum to zero.",
      "# TYPE mud_ledger_unbalanced_transactions gauge",
      `mud_ledger_unbalanced_transactions ${anomalies.unbalancedTransactions}`,
      "# HELP mud_risk_signals_open Open governance signals by severity.",
      "# TYPE mud_risk_signals_open gauge",
      ...[...severity].map(([level, count]) => `mud_risk_signals_open{severity="${level}"} ${count}`),
      "# HELP mud_economy_inflation_bps Net system issuance relative to starting player supply.",
      "# TYPE mud_economy_inflation_bps gauge",
      ...economy.currencies.map(item =>
        `mud_economy_inflation_bps{currency="${item.currency}"} ${item.inflationBps}`,
      ),
    ];
  }

  private async detect(now: Date): Promise<RiskCandidate[]> {
    const hour = new Date(now.getTime() - 60 * 60_000);
    const output: RiskCandidate[] = [];
    const negative = await this.database.sequelize.query<{
      id: string;
      owner_id: string;
      currency: string;
      balance: string;
    }>(
      `SELECT id, owner_id, currency, balance FROM wallet_accounts
       WHERE owner_type <> 'SYSTEM' AND balance < 0 LIMIT 100`,
      { type: QueryTypes.SELECT },
    );
    for (const wallet of negative) output.push({
      signalType: "NEGATIVE_WALLET",
      severity: "CRITICAL",
      subjectType: "WALLET",
      subjectId: wallet.id,
      score: 100,
      evidence: { ownerId: wallet.owner_id, currency: wallet.currency, balance: wallet.balance },
      fingerprintKey: wallet.id,
    });
    const unbalanced = await this.database.sequelize.query<{
      transaction_id: string;
      imbalance: string;
    }>(
      `SELECT transaction_id, SUM(amount) AS imbalance FROM ledger_entries
       GROUP BY transaction_id HAVING SUM(amount) <> 0 LIMIT 100`,
      { type: QueryTypes.SELECT },
    );
    for (const row of unbalanced) output.push({
      signalType: "LEDGER_IMBALANCE",
      severity: "CRITICAL",
      subjectType: "LEDGER_TRANSACTION",
      subjectId: row.transaction_id,
      score: 100,
      evidence: { imbalance: row.imbalance },
      fingerprintKey: row.transaction_id,
    });
    const frequency = await this.database.sequelize.query<{
      account_id: string;
      total: number;
      rejected: number;
      commands: number;
    }>(
      `SELECT account_id, COUNT(*) AS total,
              SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected,
              COUNT(DISTINCT command_name) AS commands
       FROM audit_logs WHERE account_id IS NOT NULL
         AND created_at >= UTC_TIMESTAMP() - INTERVAL 1 HOUR
       GROUP BY account_id HAVING COUNT(*) >= 120`,
      { type: QueryTypes.SELECT },
    );
    for (const row of frequency) output.push({
      signalType: "BOT_COMMAND_FREQUENCY",
      severity: Number(row.total) >= 600 ? "HIGH" : "MEDIUM",
      subjectType: "ACCOUNT",
      subjectId: row.account_id,
      score: Math.min(95, 40 + Math.floor(Number(row.total) / 10)),
      evidence: { commandsLastHour: Number(row.total), rejected: Number(row.rejected), distinctCommands: Number(row.commands) },
      fingerprintKey: row.account_id,
    });
    const duplicate = await this.database.sequelize.query<{
      character_id: string;
      command_name: string;
      total: number;
    }>(
      `SELECT character_id, command_name, COUNT(*) AS total FROM audit_logs
       WHERE character_id IS NOT NULL
         AND created_at >= UTC_TIMESTAMP() - INTERVAL 10 MINUTE
       GROUP BY character_id, command_name HAVING COUNT(*) >= 60`,
      { type: QueryTypes.SELECT },
    );
    for (const row of duplicate) output.push({
      signalType: "REPETITIVE_BEHAVIOR",
      severity: "MEDIUM",
      subjectType: "CHARACTER",
      subjectId: row.character_id,
      score: Math.min(90, 45 + Math.floor(Number(row.total) / 4)),
      evidence: { command: row.command_name, repeatsInTenMinutes: Number(row.total) },
      fingerprintKey: `${row.character_id}:${row.command_name}`,
    });
    const sharedNetworks = await this.database.sequelize.query<{
      remote_address: string;
      account_id: string;
    }>(
      `SELECT remote_address, account_id FROM sessions
       WHERE created_at >= UTC_TIMESTAMP() - INTERVAL 7 DAY`,
      { type: QueryTypes.SELECT },
    );
    const networks = new Map<string, Set<string>>();
    for (const session of sharedNetworks) {
      const networkHash = this.networkHash(session.remote_address);
      const accounts = networks.get(networkHash) ?? new Set<string>();
      accounts.add(session.account_id);
      networks.set(networkHash, accounts);
    }
    for (const [networkHash, accounts] of networks) {
      if (accounts.size < 3) continue;
      output.push({
        signalType: "MULTI_ACCOUNT_NETWORK",
        severity: accounts.size >= 8 ? "HIGH" : "MEDIUM",
        subjectType: "NETWORK_HASH",
        subjectId: networkHash,
        score: Math.min(90, 35 + accounts.size * 7),
        evidence: { distinctAccounts: accounts.size, accountIds: [...accounts].sort() },
        fingerprintKey: networkHash,
      });
    }
    const transfers = await this.transferGraph(hour);
    for (const edge of transfers) {
      if (edge.count < 10 && edge.amount < 100_000n) continue;
      output.push({
        signalType: "ANOMALOUS_TRANSFER_EDGE",
        severity: edge.amount >= 1_000_000n ? "HIGH" : "MEDIUM",
        subjectType: "CHARACTER",
        subjectId: edge.from,
        score: Math.min(95, 45 + edge.count * 2),
        evidence: { targetId: edge.to, transfers: edge.count, amount: edge.amount.toString() },
        fingerprintKey: `${edge.from}:${edge.to}`,
      });
    }
    output.push(...await this.marketSignals(hour));
    return output;
  }

  private async marketSignals(since: Date): Promise<RiskCandidate[]> {
    const auctions = await this.database.sequelize.query<{
      seller_id: string;
      total: number;
      average_price: string;
      maximum_price: string;
    }>(
      `SELECT seller_id, COUNT(*) AS total, AVG(price) AS average_price, MAX(price) AS maximum_price
       FROM auction_orders WHERE created_at >= :since GROUP BY seller_id HAVING COUNT(*) >= 20`,
      { replacements: { since: sqlUtc(since) }, type: QueryTypes.SELECT },
    );
    const trades = await this.database.sequelize.query<{
      proposer_id: string;
      recipient_id: string;
      total: number;
    }>(
      `SELECT proposer_id, recipient_id, COUNT(*) AS total FROM player_trade_offers
       WHERE created_at >= :since GROUP BY proposer_id, recipient_id HAVING COUNT(*) >= 15`,
      { replacements: { since: sqlUtc(since) }, type: QueryTypes.SELECT },
    );
    return [
      ...auctions.map(row => ({
        signalType: "AUCTION_LISTING_BURST",
        severity: "MEDIUM" as const,
        subjectType: "CHARACTER",
        subjectId: row.seller_id,
        score: Math.min(90, 45 + Number(row.total)),
        evidence: {
          listings: Number(row.total),
          averagePrice: row.average_price,
          maximumPrice: row.maximum_price,
        },
        fingerprintKey: row.seller_id,
      })),
      ...trades.map(row => ({
        signalType: "REPEATED_TRADE_PAIR",
        severity: "MEDIUM" as const,
        subjectType: "CHARACTER",
        subjectId: row.proposer_id,
        score: Math.min(90, 50 + Number(row.total)),
        evidence: { recipientId: row.recipient_id, offers: Number(row.total) },
        fingerprintKey: `${row.proposer_id}:${row.recipient_id}`,
      })),
    ];
  }

  private async upsert(candidate: RiskCandidate, now: Date): Promise<boolean> {
    const fingerprint = createHash("sha256")
      .update(`${candidate.signalType}:${candidate.subjectType}:${candidate.subjectId}:${candidate.fingerprintKey}`)
      .digest("hex");
    const [signal, created] = await RiskSignal.findOrCreate({
      where: { fingerprint },
      defaults: {
        fingerprint,
        signalType: candidate.signalType,
        severity: candidate.severity,
        subjectType: candidate.subjectType,
        subjectId: candidate.subjectId,
        score: candidate.score,
        evidenceData: JSON.stringify(candidate.evidence),
        status: "OPEN",
        firstSeenAt: now,
        lastSeenAt: now,
        expiresAt: new Date(now.getTime() + 180 * 24 * 60 * 60_000),
        occurrenceCount: 1,
      },
    });
    if (!created) {
      signal.severity = candidate.severity;
      signal.score = candidate.score;
      signal.evidenceData = JSON.stringify(candidate.evidence);
      signal.lastSeenAt = now;
      signal.expiresAt = new Date(now.getTime() + 180 * 24 * 60 * 60_000);
      signal.occurrenceCount += 1;
      if (signal.status !== "ACTIONED") signal.status = "OPEN";
      await signal.save();
    }
    return created;
  }

  private async economyReport(since: Date): Promise<{
    currencies: Array<{
      currency: string;
      currentSupply: string;
      sources: string;
      sinks: string;
      netIssued: string;
      inflationBps: number;
    }>;
    trend: Array<{ day: string; currency: string; sources: string; sinks: string }>;
  }> {
    const supply = await this.database.sequelize.query<{ currency: string; supply: string }>(
      `SELECT currency, COALESCE(SUM(balance), 0) AS supply FROM wallet_accounts
       WHERE owner_type <> 'SYSTEM' GROUP BY currency ORDER BY currency`,
      { type: QueryTypes.SELECT },
    );
    const flows = await this.database.sequelize.query<{
      day: string;
      currency: string;
      sources: string;
      sinks: string;
    }>(
      `SELECT DATE_FORMAT(transaction_row.created_at, '%Y-%m-%d') AS day,
              wallet.currency AS currency,
              COALESCE(SUM(CASE
                WHEN wallet.owner_type <> 'SYSTEM' AND entry.amount > 0
                 AND EXISTS (
                   SELECT 1 FROM ledger_entries system_entry
                   JOIN wallet_accounts system_wallet ON system_wallet.id = system_entry.account_id
                   WHERE system_entry.transaction_id = transaction_row.id
                     AND system_wallet.owner_type = 'SYSTEM'
                     AND system_wallet.currency = wallet.currency
                 ) THEN entry.amount ELSE 0 END), 0) AS sources,
              COALESCE(SUM(CASE
                WHEN wallet.owner_type <> 'SYSTEM' AND entry.amount < 0
                 AND EXISTS (
                   SELECT 1 FROM ledger_entries system_entry
                   JOIN wallet_accounts system_wallet ON system_wallet.id = system_entry.account_id
                   WHERE system_entry.transaction_id = transaction_row.id
                     AND system_wallet.owner_type = 'SYSTEM'
                     AND system_wallet.currency = wallet.currency
                 ) THEN -entry.amount ELSE 0 END), 0) AS sinks
       FROM ledger_transactions transaction_row
       JOIN ledger_entries entry ON entry.transaction_id = transaction_row.id
       JOIN wallet_accounts wallet ON wallet.id = entry.account_id
       WHERE transaction_row.created_at >= :since
       GROUP BY day, wallet.currency ORDER BY day, wallet.currency`,
      { replacements: { since: sqlUtc(since) }, type: QueryTypes.SELECT },
    );
    const totals = new Map<string, { sources: bigint; sinks: bigint }>();
    for (const row of flows) {
      const current = totals.get(row.currency) ?? { sources: 0n, sinks: 0n };
      current.sources += big(row.sources);
      current.sinks += big(row.sinks);
      totals.set(row.currency, current);
    }
    return {
      currencies: supply.map(row => {
        const current = big(row.supply);
        const flow = totals.get(row.currency) ?? { sources: 0n, sinks: 0n };
        const net = flow.sources - flow.sinks;
        return {
          currency: row.currency,
          currentSupply: current.toString(),
          sources: flow.sources.toString(),
          sinks: flow.sinks.toString(),
          netIssued: net.toString(),
          inflationBps: inflationRateBps(current, net),
        };
      }),
      trend: flows.map(row => ({
        day: row.day,
        currency: row.currency,
        sources: String(row.sources),
        sinks: String(row.sinks),
      })),
    };
  }

  private async ledgerAnomalies(): Promise<{
    negativeWallets: number;
    unbalancedTransactions: number;
  }> {
    const row = await this.database.sequelize.query<{
      negative_wallets: number;
      unbalanced_transactions: number;
    }>(
      `SELECT
        (SELECT COUNT(*) FROM wallet_accounts WHERE owner_type <> 'SYSTEM' AND balance < 0) AS negative_wallets,
        (SELECT COUNT(*) FROM (
          SELECT transaction_id FROM ledger_entries GROUP BY transaction_id HAVING SUM(amount) <> 0
        ) broken) AS unbalanced_transactions`,
      { type: QueryTypes.SELECT, plain: true },
    );
    return {
      negativeWallets: Number(row?.negative_wallets ?? 0),
      unbalancedTransactions: Number(row?.unbalanced_transactions ?? 0),
    };
  }

  private async transferGraph(since: Date): Promise<TransferEdge[]> {
    const rows = await this.database.sequelize.query<{
      metadata: string | null;
      amount: string;
    }>(
      `SELECT transaction_row.metadata,
              COALESCE(MAX(CASE WHEN entry.amount > 0 THEN entry.amount ELSE 0 END), 0) AS amount
       FROM ledger_transactions transaction_row
       JOIN ledger_entries entry ON entry.transaction_id = transaction_row.id
       WHERE transaction_row.reason = 'PLAYER_TRANSFER' AND transaction_row.created_at >= :since
       GROUP BY transaction_row.id, transaction_row.metadata LIMIT 5000`,
      { replacements: { since: sqlUtc(since) }, type: QueryTypes.SELECT },
    );
    const edges = new Map<string, TransferEdge>();
    for (const row of rows) {
      const metadata = json(row.metadata);
      const from = typeof metadata.characterId === "string" ? metadata.characterId : "";
      const to = typeof metadata.targetId === "string" ? metadata.targetId : "";
      if (!from || !to) continue;
      const key = `${from}:${to}`;
      const edge = edges.get(key) ?? { from, to, count: 0, amount: 0n };
      edge.count += 1;
      edge.amount += big(row.amount);
      edges.set(key, edge);
    }
    return [...edges.values()].sort((left, right) => right.count - left.count);
  }

  private async commandTrend(since: Date): Promise<Array<{
    day: string;
    total: number;
    errors: number;
    rejected: number;
  }>> {
    const rows = await this.database.sequelize.query<{
      day: string;
      total: number;
      errors: number;
      rejected: number;
    }>(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day,
              COUNT(*) AS total,
              SUM(CASE WHEN status = 'ERROR' THEN 1 ELSE 0 END) AS errors,
              SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected
       FROM audit_logs WHERE created_at >= :since GROUP BY day ORDER BY day`,
      { replacements: { since: sqlUtc(since) }, type: QueryTypes.SELECT },
    );
    return rows.map(row => ({
      day: row.day,
      total: Number(row.total),
      errors: Number(row.errors),
      rejected: Number(row.rejected),
    }));
  }

  private async clearPenalty(
    governance: RiskGovernanceCase,
    transaction: Transaction,
    now = new Date(),
  ): Promise<void> {
    const account = await Account.findByPk(governance.targetAccountId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!account) return;
    const replacement = await RiskGovernanceCase.findOne({
      where: {
        id: { [Op.ne]: governance.id },
        targetAccountId: governance.targetAccountId,
        action: governance.action,
        status: { [Op.in]: ["APPLIED", "APPEALED", "UPHELD"] },
        expiresAt: { [Op.gt]: now },
      },
      order: [["expiresAt", "DESC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (governance.action === "MUTE" && account.mutedUntil && (
      !governance.expiresAt || account.mutedUntil <= governance.expiresAt || account.mutedUntil <= now
    )) account.mutedUntil = replacement?.expiresAt ?? null;
    if (governance.action === "TEMP_BAN" && account.bannedUntil && (
      !governance.expiresAt || account.bannedUntil <= governance.expiresAt || account.bannedUntil <= now
    )) account.bannedUntil = replacement?.expiresAt ?? null;
    await account.save({ transaction });
  }

  private networkHash(remoteAddress: string): string {
    return createHash("sha256").update(`${this.hashSalt}:${remoteAddress}`).digest("hex");
  }
}

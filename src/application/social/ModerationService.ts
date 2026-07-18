import { Op, type Transaction } from "sequelize";
import { CommandError } from "../../command/CommandError.js";
import { Account } from "../../infrastructure/database/models/Account.js";
import { ModerationAction } from "../../infrastructure/database/models/ModerationAction.js";
import { ModerationAppeal } from "../../infrastructure/database/models/ModerationAppeal.js";
import { PlayerReport } from "../../infrastructure/database/models/PlayerReport.js";
import { RiskGovernanceCase } from "../../infrastructure/database/models/V14Models.js";
import type { TargetResolver } from "./TargetResolver.js";
export class ModerationService {
  constructor(private readonly targets: TargetResolver) {}
  async report(
    reporterId: string,
    targetQuery: string,
    reason: string,
    transaction: Transaction,
  ): Promise<string> {
    const target = await this.targets.resolve(targetQuery, reporterId);
    if (!reason.trim())
      throw new CommandError("请填写举报原因。", "REASON_REQUIRED");
    const row = await PlayerReport.create(
      {
        reporterId,
        targetId: target.id,
        reason: reason.trim().slice(0, 1000),
        status: "OPEN",
        resolvedByAccountId: null,
        resolution: null,
      },
      { transaction },
    );
    return `举报已提交，编号 ${row.id}。`;
  }
  async appeal(
    accountId: string,
    reason: string,
    transaction: Transaction,
  ): Promise<string> {
    if (!reason.trim())
      throw new CommandError("请填写申诉理由。", "REASON_REQUIRED");
    const row = await ModerationAppeal.create(
      {
        accountId,
        reason: reason.trim().slice(0, 1000),
        status: "OPEN",
        resolution: null,
      },
      { transaction },
    );
    const governance = await RiskGovernanceCase.findOne({
      where: {
        targetAccountId: accountId,
        status: { [Op.in]: ["APPLIED", "UPHELD"] },
      },
      order: [["createdAt", "DESC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (governance) {
      governance.status = "APPEALED";
      governance.appealId = row.id;
      await governance.save({ transaction });
    }
    return `申诉已提交，编号 ${row.id}。`;
  }
  async moderate(
    operatorAccountId: string,
    targetQuery: string,
    type: "MUTE" | "BAN" | "UNMUTE" | "UNBAN",
    minutes: number,
    reason: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    if (
      ["MUTE", "BAN"].includes(type) &&
      (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 525_600)
    )
      throw new CommandError(
        "处置时长必须为 1–525600 分钟。",
        "INVALID_DURATION",
      );
    const target = await this.targets.resolve(targetQuery);
    const account = await Account.findByPk(target.accountId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!account)
      throw new CommandError("目标账号不存在。", "TARGET_NOT_FOUND");
    const expiresAt = ["MUTE", "BAN"].includes(type)
      ? new Date(Date.now() + minutes * 60_000)
      : null;
    if (type === "MUTE") account.mutedUntil = expiresAt;
    if (type === "UNMUTE") account.mutedUntil = null;
    if (type === "BAN") account.bannedUntil = expiresAt;
    if (type === "UNBAN") account.bannedUntil = null;
    await account.save({ transaction });
    await ModerationAction.create(
      {
        operatorAccountId,
        targetAccountId: account.id,
        type,
        reason: reason || "未填写",
        requestId,
        expiresAt,
      },
      { transaction },
    );
    return `${type} 操作已应用于 ${target.name}。`;
  }
}

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Op, type Transaction } from "sequelize";
import type { Database } from "../../infrastructure/database/Database.js";
import { Account } from "../../infrastructure/database/models/Account.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { PlayerSession } from "../../infrastructure/database/models/PlayerSession.js";
import { AuthenticationError } from "./AuthenticationError.js";
import type { AuthenticatedIdentity } from "./AuthenticationService.js";

export interface IssuedPlayerSession {
  sessionId: string;
  sessionToken: string;
  expiresAt: Date;
}

export interface ResumedPlayerSession {
  identity: AuthenticatedIdentity;
  session: IssuedPlayerSession;
}

export interface PlayerSessionView {
  id: string;
  deviceName: string;
  remoteAddress: string;
  expiresAt: Date;
  lastUsedAt: Date;
  createdAt: Date;
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/u;

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function safeDeviceName(value: string): string {
  const normalized = [...value]
    .map(character => {
      const code = character.codePointAt(0) ?? 0;
      return code < 32 || code === 127 ? " " : character;
    })
    .join("")
    .trim();
  return (normalized || "未知设备").slice(0, 128);
}

export class PlayerSessionService {
  constructor(
    private readonly database: Database,
    private readonly sessionDays = 30,
  ) {}

  async issue(
    identity: Pick<AuthenticatedIdentity, "accountId" | "characterId">,
    deviceName: string,
    remoteAddress: string,
    transaction?: Transaction,
  ): Promise<IssuedPlayerSession> {
    return this.create(
      identity,
      randomUUID(),
      deviceName,
      remoteAddress,
      transaction,
    );
  }

  async resume(
    token: string,
    deviceName: string,
    remoteAddress: string,
  ): Promise<ResumedPlayerSession> {
    if (!TOKEN_PATTERN.test(token)) {
      throw new AuthenticationError("浏览器会话无效，请重新登录。", "SESSION_INVALID");
    }
    return this.database.transaction(async transaction => {
      const current = await PlayerSession.findOne({
        where: { tokenHash: tokenHash(token) },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      const now = new Date();
      if (!current || current.revokedAt || current.expiresAt <= now) {
        throw new AuthenticationError("浏览器会话已过期或被撤销，请重新登录。", "SESSION_INVALID");
      }
      const [account, character] = await Promise.all([
        Account.findByPk(current.accountId, { transaction }),
        Character.findByPk(current.characterId, { transaction }),
      ]);
      if (!account || !character || character.accountId !== account.id) {
        throw new AuthenticationError("浏览器会话关联的角色不存在。", "SESSION_INVALID");
      }
      if (account.bannedUntil && account.bannedUntil > now) {
        throw new AuthenticationError(
          `账号已被封禁至 ${account.bannedUntil.toLocaleString()}。`,
          "ACCOUNT_BANNED",
        );
      }
      const next = await this.create(
        { accountId: account.id, characterId: character.id },
        current.familyId,
        deviceName,
        remoteAddress,
        transaction,
      );
      current.lastUsedAt = now;
      current.revokedAt = now;
      current.revokeReason = "ROTATED";
      current.rotatedToId = next.sessionId;
      await current.save({ transaction });
      return {
        identity: {
          accountId: account.id,
          characterId: character.id,
          characterName: character.name,
          publicId: character.publicId,
          role: account.role,
          bannedUntil: account.bannedUntil,
        },
        session: next,
      };
    });
  }

  async list(accountId: string): Promise<PlayerSessionView[]> {
    const rows = await PlayerSession.findAll({
      where: {
        accountId,
        revokedAt: null,
        expiresAt: { [Op.gt]: new Date() },
      },
      order: [["lastUsedAt", "DESC"]],
    });
    return rows.map(row => ({
      id: row.id,
      deviceName: row.deviceName,
      remoteAddress: row.remoteAddress,
      expiresAt: row.expiresAt,
      lastUsedAt: row.lastUsedAt,
      createdAt: row.createdAt,
    }));
  }

  async revoke(
    accountId: string,
    sessionId: string,
    reason = "USER_REVOKED",
    transaction?: Transaction,
  ): Promise<boolean> {
    const row = await PlayerSession.findOne({
      where: { id: sessionId, accountId },
      transaction,
      ...(transaction ? { lock: transaction.LOCK.UPDATE } : {}),
    });
    if (!row || row.revokedAt) return false;
    row.revokedAt = new Date();
    row.revokeReason = reason;
    await row.save({ transaction });
    return true;
  }

  async revokeAll(
    accountId: string,
    reason = "USER_REVOKED_ALL",
    exceptSessionId?: string,
    transaction?: Transaction,
  ): Promise<number> {
    const where: Record<string, unknown> = { accountId, revokedAt: null };
    if (exceptSessionId) where.id = { [Op.ne]: exceptSessionId };
    const [count] = await PlayerSession.update(
      { revokedAt: new Date(), revokeReason: reason },
      { where, transaction },
    );
    return count;
  }

  private async create(
    identity: Pick<AuthenticatedIdentity, "accountId" | "characterId">,
    familyId: string,
    deviceName: string,
    remoteAddress: string,
    transaction?: Transaction,
  ): Promise<IssuedPlayerSession> {
    const token = randomBytes(32).toString("base64url");
    const now = new Date();
    const row = await PlayerSession.create(
      {
        familyId,
        accountId: identity.accountId,
        characterId: identity.characterId,
        tokenHash: tokenHash(token),
        deviceName: safeDeviceName(deviceName),
        remoteAddress: remoteAddress.slice(0, 128),
        expiresAt: new Date(now.getTime() + this.sessionDays * 24 * 60 * 60_000),
        lastUsedAt: now,
        revokedAt: null,
        revokeReason: null,
        rotatedToId: null,
      },
      { transaction },
    );
    return { sessionId: row.id, sessionToken: token, expiresAt: row.expiresAt };
  }
}

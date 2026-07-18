import { afterEach, describe, expect, it, vi } from "vitest";
import type { Transaction } from "sequelize";
import type { Database } from "../../src/infrastructure/database/Database.js";
import { Account } from "../../src/infrastructure/database/models/Account.js";
import { Character } from "../../src/infrastructure/database/models/Character.js";
import { PlayerSession } from "../../src/infrastructure/database/models/PlayerSession.js";
import { PlayerSessionService } from "../../src/application/auth/PlayerSessionService.js";

function database(): Database {
  const transaction = { LOCK: { UPDATE: "UPDATE" } };
  return {
    transaction: vi.fn(async work => work(transaction)),
  } as unknown as Database;
}

describe("PlayerSessionService", () => {
  afterEach(() => vi.restoreAllMocks());

  it("仅持久化令牌哈希并返回有期限的原始令牌", async () => {
    vi.spyOn(PlayerSession, "create").mockImplementation(async values => ({
      id: "session-1",
      expiresAt: values!.expiresAt,
    }) as PlayerSession);
    const service = new PlayerSessionService(database(), 7);
    const issued = await service.issue(
      { accountId: "account-1", characterId: "character-1" },
      "browser\u0000name",
      "127.0.0.1:1234",
    );

    expect(issued.sessionToken).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    const values = vi.mocked(PlayerSession.create).mock.calls[0]![0] as Record<string, unknown>;
    expect(values.tokenHash).toMatch(/^[a-f0-9]{64}$/u);
    expect(values.tokenHash).not.toBe(issued.sessionToken);
    expect(values.deviceName).toBe("browser name");
    expect(issued.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 60 * 60_000);
  });

  it("清理空设备名并限制持久化的远端地址长度", async () => {
    vi.spyOn(PlayerSession, "create").mockImplementation(async values => ({
      id: "session-1",
      expiresAt: values!.expiresAt,
    }) as PlayerSession);

    await new PlayerSessionService(database()).issue(
      { accountId: "account-1", characterId: "character-1" },
      "\u0000\u007f",
      "x".repeat(200),
    );

    const values = vi.mocked(PlayerSession.create).mock.calls[0]![0] as Record<string, unknown>;
    expect(values.deviceName).toBe("未知设备");
    expect(values.remoteAddress).toBe("x".repeat(128));
  });

  it("恢复时锁定并撤销旧令牌、轮换新令牌且保持身份", async () => {
    const current = {
      id: "session-old",
      familyId: "family-1",
      accountId: "account-1",
      characterId: "character-1",
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      revokeReason: null,
      rotatedToId: null,
      lastUsedAt: new Date(0),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(PlayerSession, "findOne").mockResolvedValue(current as unknown as PlayerSession);
    vi.spyOn(PlayerSession, "create").mockImplementation(async values => ({
      id: "session-new",
      expiresAt: values!.expiresAt,
    }) as PlayerSession);
    vi.spyOn(Account, "findByPk").mockResolvedValue({
      id: "account-1",
      role: "PLAYER",
      bannedUntil: null,
    } as Account);
    vi.spyOn(Character, "findByPk").mockResolvedValue({
      id: "character-1",
      accountId: "account-1",
      name: "青禾",
      publicId: "ABCDEF1234",
    } as Character);

    const resumed = await new PlayerSessionService(database()).resume(
      "o".repeat(43),
      "laptop",
      "127.0.0.1:1234",
    );
    expect(resumed.identity).toMatchObject({
      accountId: "account-1",
      characterId: "character-1",
      characterName: "青禾",
    });
    expect(resumed.session.sessionId).toBe("session-new");
    expect(resumed.session.sessionToken).not.toBe("o".repeat(43));
    expect(current.revokedAt).toBeInstanceOf(Date);
    expect(current.revokeReason).toBe("ROTATED");
    expect(current.rotatedToId).toBe("session-new");
    expect(current.save).toHaveBeenCalled();
  });

  it("拒绝格式错误、过期或撤销的令牌", async () => {
    const service = new PlayerSessionService(database());
    await expect(service.resume("short", "browser", "local")).rejects.toThrow(/会话无效/u);
    vi.spyOn(PlayerSession, "findOne").mockResolvedValue({
      revokedAt: null,
      expiresAt: new Date(0),
    } as PlayerSession);
    await expect(service.resume("x".repeat(43), "browser", "local")).rejects.toThrow(/过期或被撤销/u);
  });

  it("拒绝身份关联失效或仍在封禁期内的会话", async () => {
    const current = {
      accountId: "account-1",
      characterId: "character-1",
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
    } as PlayerSession;
    vi.spyOn(PlayerSession, "findOne").mockResolvedValue(current);
    vi.spyOn(Account, "findByPk")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "account-1",
        role: "PLAYER",
        bannedUntil: new Date(Date.now() + 60_000),
      } as Account);
    vi.spyOn(Character, "findByPk")
      .mockResolvedValueOnce({
        id: "character-1",
        accountId: "account-1",
      } as Character)
      .mockResolvedValueOnce({
        id: "character-1",
        accountId: "account-1",
      } as Character);
    const service = new PlayerSessionService(database());

    await expect(service.resume("x".repeat(43), "browser", "local")).rejects.toThrow(/角色不存在/u);
    await expect(service.resume("y".repeat(43), "browser", "local")).rejects.toThrow(/已被封禁/u);
  });

  it("列出有效设备并幂等撤销单个或其他会话", async () => {
    const row = {
      id: "session-1",
      deviceName: "browser",
      remoteAddress: "local",
      expiresAt: new Date("2030-01-01T00:00:00.000Z"),
      lastUsedAt: new Date("2029-01-01T00:00:00.000Z"),
      createdAt: new Date("2028-01-01T00:00:00.000Z"),
      revokedAt: null,
      revokeReason: null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(PlayerSession, "findAll").mockResolvedValue([row as unknown as PlayerSession]);
    vi.spyOn(PlayerSession, "findOne").mockResolvedValue(row as unknown as PlayerSession);
    vi.spyOn(PlayerSession, "update").mockResolvedValue([2]);
    const service = new PlayerSessionService(database());

    expect(await service.list("account-1")).toEqual([expect.objectContaining({ id: "session-1" })]);
    expect(await service.revoke("account-1", "session-1")).toBe(true);
    expect(row.revokeReason).toBe("USER_REVOKED");
    expect(await service.revokeAll("account-1", "ALL", "current")).toBe(2);
    expect(PlayerSession.update).toHaveBeenCalledWith(
      expect.objectContaining({ revokeReason: "ALL" }),
      expect.objectContaining({ where: expect.objectContaining({ accountId: "account-1" }) }),
    );
  });

  it("事务内撤销会话并对缺失或已撤销会话保持幂等", async () => {
    const transaction = { LOCK: { UPDATE: "UPDATE" } } as unknown as Transaction;
    const active = {
      revokedAt: null,
      revokeReason: null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(PlayerSession, "findOne")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ revokedAt: new Date() } as PlayerSession)
      .mockResolvedValueOnce(active as unknown as PlayerSession);
    vi.spyOn(PlayerSession, "update").mockResolvedValue([3]);
    const service = new PlayerSessionService(database());

    expect(await service.revoke("account-1", "missing")).toBe(false);
    expect(await service.revoke("account-1", "revoked")).toBe(false);
    expect(await service.revoke("account-1", "active", "LOGOUT", transaction)).toBe(true);
    expect(PlayerSession.findOne).toHaveBeenLastCalledWith(expect.objectContaining({
      transaction,
      lock: "UPDATE",
    }));
    expect(active.revokeReason).toBe("LOGOUT");
    expect(active.save).toHaveBeenCalledWith({ transaction });

    expect(await service.revokeAll("account-1")).toBe(3);
    expect(PlayerSession.update).toHaveBeenLastCalledWith(
      expect.any(Object),
      expect.objectContaining({ where: { accountId: "account-1", revokedAt: null } }),
    );
  });
});

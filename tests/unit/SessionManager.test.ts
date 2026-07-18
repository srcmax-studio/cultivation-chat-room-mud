import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticationService } from "../../src/application/auth/AuthenticationService.js";
import { AuthenticationError } from "../../src/application/auth/AuthenticationError.js";
import type { ClientConnection } from "../../src/application/ports/ClientConnection.js";
import type { CommandResult } from "../../src/application/presentation/CommandResult.js";
import type { CommandExecutor } from "../../src/command/CommandExecutor.js";
import { SessionRecord } from "../../src/infrastructure/database/models/SessionRecord.js";
import type { AppLogger } from "../../src/infrastructure/logging/AppLogger.js";
import { ConnectionRegistry } from "../../src/session/ConnectionRegistry.js";
import type { Session } from "../../src/session/Session.js";
import { SessionManager } from "../../src/session/SessionManager.js";
import type { PlayerSessionService } from "../../src/application/auth/PlayerSessionService.js";
import type { AccessControlMessage } from "../../src/application/ports/ClientConnection.js";

interface FakeConnection extends ClientConnection {
  sendText: ReturnType<typeof vi.fn<(message: string) => void>>;
  sendResult: ReturnType<typeof vi.fn<(result: CommandResult) => void>>;
  close: ReturnType<typeof vi.fn<(message?: string) => void>>;
  sendAccessMessage: ReturnType<typeof vi.fn<(message: AccessControlMessage) => void>>;
}

function connection(id: string, remoteIp = "127.0.0.1"): FakeConnection {
  return {
    id,
    channel: "websocket",
    remoteIp,
    remoteAddress: `${remoteIp}:1234`,
    sendText: vi.fn<(message: string) => void>(),
    sendResult: vi.fn<(result: CommandResult) => void>(),
    close: vi.fn<(message?: string) => void>(),
    sendAccessMessage: vi.fn<(message: AccessControlMessage) => void>(),
  };
}

function identity(overrides: Record<string, unknown> = {}) {
  return {
    accountId: "account-1",
    characterId: "character-1",
    characterName: "青禾",
    publicId: "ABCDEF1234",
    role: "PLAYER" as const,
    bannedUntil: null,
    mutedUntil: null,
    ...overrides,
  };
}

function fixture(security = {
  authenticationAttemptsPerWindow: 10,
  authenticationWindowMs: 60_000,
  registrationsPerIpPerDay: 5,
}, playerSessions?: Partial<PlayerSessionService>) {
  const authentication = {
    register: vi.fn().mockResolvedValue({
      account: { id: "account-1", role: "PLAYER" },
      character: { id: "character-1", name: "青禾", publicId: "ABCDEF1234" },
      recoverySecret: "recovery-secret",
    }),
    authenticate: vi.fn().mockResolvedValue(identity()),
  };
  const executor = { execute: vi.fn() };
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  const registry = new ConnectionRegistry();
  const manager = new SessionManager(
    authentication as unknown as AuthenticationService,
    executor as unknown as CommandExecutor,
    logger as unknown as AppLogger,
    registry,
    security,
    playerSessions as PlayerSessionService | undefined,
  );
  return { manager, authentication, executor, logger, registry };
}

beforeEach(() => {
  vi.spyOn(SessionRecord, "create").mockResolvedValue({} as SessionRecord);
  vi.spyOn(SessionRecord, "update").mockResolvedValue([1]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SessionManager", () => {
  it("展示登录引导并处理未认证命令、语法错误和退出", async () => {
    const { manager } = fixture();
    const client = connection("connection-1");
    manager.onConnect(client);
    expect(client.sendText).toHaveBeenCalledWith(expect.stringContaining("欢迎进入九州灵网"));

    await manager.handleCommand(client, "   ");
    await manager.handleCommand(client, "register only-account");
    await manager.handleCommand(client, "login only-account");
    await manager.handleCommand(client, "whoami");
    await manager.handleCommand(client, "\"unterminated");
    await manager.handleCommand(client, "退出");

    expect(client.sendText).toHaveBeenCalledWith("用法：register <账号> <角色名>");
    expect(client.sendText).toHaveBeenCalledWith("用法：login <账号> <恢复密钥>");
    expect(client.sendText).toHaveBeenCalledWith("请先使用 register 注册，或使用 login 登录。");
    expect(client.sendText).toHaveBeenCalledWith("命令中存在未结束的转义或引号。");
    expect(client.close).toHaveBeenCalledWith("连接已关闭。");
  });

  it("注册后自动登录、串行执行命令并持久化断开时间", async () => {
    const { manager, authentication, executor } = fixture();
    const client = connection("connection-1");

    await manager.handleCommand(client, "注册 player 青禾");
    expect(authentication.register).toHaveBeenCalledWith("player", "青禾");
    expect(client.sendText).toHaveBeenCalledWith(expect.stringContaining("恢复密钥：recovery-secret"));
    expect(manager.isAuthenticated(client.id)).toBe(true);
    expect(SessionRecord.create).toHaveBeenCalledWith(expect.objectContaining({
      accountId: "account-1",
      characterId: "character-1",
      connectionId: client.id,
    }));

    vi.mocked(executor.execute).mockResolvedValueOnce(undefined);
    await manager.handleCommand(client, "noop");
    expect(client.sendResult).not.toHaveBeenCalled();

    const result: CommandResult = { type: "success", lines: ["done"], disconnect: true };
    vi.mocked(executor.execute).mockResolvedValueOnce(result);
    await manager.handleCommand(client, "quit");
    expect(client.sendResult).toHaveBeenCalledWith(result);
    expect(client.close).toHaveBeenCalled();

    await manager.onDisconnect(client.id);
    expect(SessionRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({ disconnectedAt: expect.any(Date) }),
      expect.objectContaining({ where: expect.objectContaining({ disconnectedAt: null }) }),
    );
    expect(manager.isAuthenticated(client.id)).toBe(false);
    await manager.onDisconnect(client.id);
  });

  it("登录时拒绝封禁账号并允许正常恢复角色", async () => {
    const { manager, authentication } = fixture();
    const banned = connection("banned");
    vi.mocked(authentication.authenticate).mockResolvedValueOnce(identity({
      bannedUntil: new Date(Date.now() + 60_000),
    }));
    await manager.handleCommand(banned, "login player secret");
    expect(banned.sendText).toHaveBeenCalledWith(expect.stringContaining("账号已被封禁至"));
    expect(manager.isAuthenticated(banned.id)).toBe(false);

    const active = connection("active");
    await manager.handleCommand(active, "登录 player secret");
    expect(authentication.authenticate).toHaveBeenCalledWith("player", "secret");
    expect(active.sendText).toHaveBeenCalledWith(expect.stringContaining("欢迎回来，青禾"));
    expect(manager.isAuthenticated(active.id)).toBe(true);
  });

  it("同账号新连接替换旧连接并记录旧会话", async () => {
    const { manager, authentication, logger } = fixture();
    const first = connection("first", "10.0.0.1");
    const second = connection("second", "10.0.0.2");
    await manager.handleCommand(first, "login player secret");
    vi.mocked(authentication.authenticate).mockResolvedValueOnce(identity());
    await manager.handleCommand(second, "login player secret");
    expect(first.close).toHaveBeenCalledWith("您的账号已在另一个连接登录。");
    expect(SessionRecord.update).toHaveBeenCalledOnce();

    vi.mocked(SessionRecord.update).mockRejectedValueOnce(new Error("write failed"));
    const third = connection("third", "10.0.0.3");
    await manager.handleCommand(third, "login player secret");
    expect(logger.error).toHaveBeenCalledWith(
      "更新被替换的会话失败。",
      expect.any(Error),
      expect.objectContaining({ sessionId: expect.any(String) }),
    );
  });

  it("限制认证与注册尝试并区分预期和意外错误", async () => {
    const { manager, authentication, logger } = fixture({
      authenticationAttemptsPerWindow: 1,
      authenticationWindowMs: 60_000,
      registrationsPerIpPerDay: 1,
    });
    const login = connection("login", "10.0.0.1");
    vi.mocked(authentication.authenticate).mockRejectedValueOnce(
      new AuthenticationError("恢复密钥不正确。", "INVALID_CREDENTIALS"),
    );
    await manager.handleCommand(login, "login player wrong");
    await manager.handleCommand(login, "login player wrong-again");
    expect(login.sendText).toHaveBeenCalledWith("恢复密钥不正确。");
    expect(login.sendText).toHaveBeenCalledWith("登录尝试过于频繁，请稍后再试。");

    const registration = connection("register", "10.0.0.2");
    vi.mocked(authentication.register).mockRejectedValueOnce(
      new AuthenticationError("账号已存在。", "ACCOUNT_EXISTS"),
    );
    await manager.handleCommand(registration, "register player 青禾");
    await manager.handleCommand(registration, "register player2 青禾二");
    expect(registration.sendText).toHaveBeenCalledWith("账号已存在。");
    expect(registration.sendText).toHaveBeenCalledWith("当前网络今日注册次数已达上限。");

    const broken = connection("broken", "10.0.0.3");
    vi.mocked(authentication.authenticate).mockRejectedValueOnce(new Error("database down"));
    await manager.handleCommand(broken, "login other-player secret");
    expect(broken.sendText).toHaveBeenCalledWith("登录服务暂时不可用，请稍后重试。");
    expect(logger.error).toHaveBeenCalledWith(
      "登录流程执行失败。",
      expect.any(Error),
      { connectionId: broken.id },
    );
  });

  it("断线状态更新失败时记录错误", async () => {
    const { manager, logger } = fixture();
    const client = connection("connection-1");
    await manager.handleCommand(client, "login player secret");
    vi.mocked(SessionRecord.update).mockRejectedValueOnce(new Error("write failed"));
    await manager.onDisconnect(client.id);
    expect(logger.error).toHaveBeenCalledWith(
      "更新断线会话失败。",
      expect.any(Error),
      expect.objectContaining({ sessionId: expect.any(String) }),
    );
  });

  it("v2 使用结构化认证消息、浏览器令牌并按 requestId 返回结果", async () => {
    const playerSessions = {
      issue: vi.fn().mockResolvedValue({
        sessionId: "browser-session-1",
        sessionToken: "s".repeat(43),
        expiresAt: new Date("2030-01-01T00:00:00.000Z"),
      }),
      revoke: vi.fn().mockResolvedValue(true),
    };
    const { manager, executor } = fixture(undefined, playerSessions);
    const client = {
      ...connection("v2"),
      protocolVersion: 2,
      clientName: "player-web/1.1.0",
    };

    manager.onProtocolNegotiated(client);
    expect(client.sendAccessMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "auth_required",
    }));
    await manager.handleCommand(client, "register player 青禾", "web:register-1");
    expect(playerSessions.issue).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: "account-1", characterId: "character-1" }),
      "player-web/1.1.0",
      client.remoteAddress,
    );
    expect(client.sendAccessMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "recovery_secret",
      requestId: "web:register-1",
      recoverySecret: "recovery-secret",
    }));
    expect(client.sendAccessMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "auth_succeeded",
      requestId: "web:register-1",
      session: expect.objectContaining({ sessionToken: "s".repeat(43) }),
    }));

    const result: CommandResult = { type: "success", lines: ["done"] };
    vi.mocked(executor.execute).mockResolvedValueOnce(result);
    await manager.handleCommand(client, "status", "web:status-1");
    expect(executor.execute).toHaveBeenCalledWith(
      expect.objectContaining({ browserSessionId: "browser-session-1" }),
      "status",
      "web:status-1",
    );
    expect(client.sendResult).toHaveBeenCalledWith(result, "web:status-1");
  });

  it("v2 会话签发失败时仍交付一次性恢复密钥", async () => {
    const playerSessions = {
      issue: vi.fn().mockRejectedValue(new Error("session database unavailable")),
    };
    const { manager, logger } = fixture(undefined, playerSessions);
    const client = {
      ...connection("v2-registration-failure"),
      protocolVersion: 2,
      clientName: "player-web/1.1.0",
    };

    await manager.handleCommand(client, "register player 青禾", "web:register-failure");

    expect(client.sendAccessMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "registration_succeeded",
      requestId: "web:register-failure",
    }));
    expect(client.sendAccessMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "recovery_secret",
      recoverySecret: "recovery-secret",
    }));
    expect(client.sendAccessMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: "auth_failed",
      code: "AUTH_SERVICE_UNAVAILABLE",
    }));
    expect(manager.isAuthenticated(client.id)).toBe(false);
    expect(logger.error).toHaveBeenCalled();
  });

  it("注销会话失败时仍关闭连接并记录错误", async () => {
    const playerSessions = {
      issue: vi.fn().mockResolvedValue({
        sessionId: "browser-session-1",
        sessionToken: "s".repeat(43),
        expiresAt: new Date("2030-01-01T00:00:00.000Z"),
      }),
      revoke: vi.fn().mockRejectedValue(new Error("session database unavailable")),
    };
    const { manager, executor, logger } = fixture(undefined, playerSessions);
    const client = {
      ...connection("v2-logout-failure"),
      protocolVersion: 2,
      clientName: "player-web/1.1.0",
    };
    await manager.handleCommand(client, "login player recovery-secret", "web:login-1");
    vi.mocked(executor.execute).mockResolvedValueOnce({
      type: "success",
      lines: ["已退出"],
      disconnect: true,
    });

    await manager.handleCommand(client, "quit", "web:quit-1");

    expect(playerSessions.revoke).toHaveBeenCalledWith(
      "account-1",
      "browser-session-1",
      "LOGOUT",
    );
    expect(client.close).toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      "注销浏览器会话失败。",
      expect.any(Error),
      expect.objectContaining({ sessionId: "browser-session-1" }),
    );
  });

  it("旧令牌撤销失败时仍完成新浏览器会话替换", async () => {
    const playerSessions = {
      issue: vi.fn()
        .mockResolvedValueOnce({
          sessionId: "browser-session-old",
          sessionToken: "o".repeat(43),
          expiresAt: new Date("2030-01-01T00:00:00.000Z"),
        })
        .mockResolvedValueOnce({
          sessionId: "browser-session-new",
          sessionToken: "n".repeat(43),
          expiresAt: new Date("2030-01-01T00:00:00.000Z"),
        }),
      revoke: vi.fn().mockRejectedValue(new Error("session database unavailable")),
    };
    const { manager, logger } = fixture(undefined, playerSessions);
    const oldClient = {
      ...connection("v2-old"),
      protocolVersion: 2,
      clientName: "player-web/1.1.0",
    };
    const newClient = {
      ...connection("v2-new"),
      protocolVersion: 2,
      clientName: "player-web/1.1.0",
    };

    await manager.handleCommand(oldClient, "login player recovery-secret", "web:login-old");
    await manager.handleCommand(newClient, "login player recovery-secret", "web:login-new");

    expect(oldClient.close).toHaveBeenCalledWith("您的账号已在另一个连接登录。");
    expect(manager.isAuthenticated(newClient.id)).toBe(true);
    expect(newClient.sendAccessMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "auth_succeeded",
      session: expect.objectContaining({ sessionId: "browser-session-new" }),
    }));
    expect(logger.error).toHaveBeenCalledWith(
      "撤销被替换的浏览器会话失败。",
      expect.any(Error),
      expect.objectContaining({ sessionId: "browser-session-old" }),
    );
  });

  it("v2 旋转并恢复浏览器会话", async () => {
    const playerSessions = {
      resume: vi.fn().mockResolvedValue({
        identity: identity(),
        session: {
          sessionId: "browser-session-2",
          sessionToken: "n".repeat(43),
          expiresAt: new Date("2030-01-01T00:00:00.000Z"),
        },
      }),
    };
    const { manager } = fixture(undefined, playerSessions);
    const client = {
      ...connection("resume-v2"),
      protocolVersion: 2,
      clientName: "player-web/1.1.0",
    };

    await manager.resume(client, "o".repeat(43), "web:resume-1", "笔记本");
    expect(playerSessions.resume).toHaveBeenCalledWith(
      "o".repeat(43),
      "笔记本",
      client.remoteAddress,
    );
    expect(manager.isAuthenticated(client.id)).toBe(true);
    expect(client.sendAccessMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "session_resumed",
      requestId: "web:resume-1",
      session: expect.objectContaining({ sessionId: "browser-session-2" }),
    }));
  });
});

describe("ConnectionRegistry", () => {
  function session(accountId: string, characterId: string, client: FakeConnection): Session {
    return {
      id: `session-${client.id}`,
      accountId,
      characterId,
      characterName: characterId,
      publicId: characterId,
      role: "PLAYER",
      connection: client,
    };
  }

  it("维持单账号连接并仅向目标角色发布实时消息", () => {
    const registry = new ConnectionRegistry();
    const first = connection("first");
    const second = connection("second");
    const other = connection("other");
    expect(registry.attach(session("account", "character", first))).toBeUndefined();
    expect(registry.attach(session("other-account", "other-character", other))).toBeUndefined();
    const previous = registry.attach(session("account", "character", second));
    expect(previous?.connection).toBe(first);
    expect(first.close).toHaveBeenCalledWith("您的账号已在另一个连接登录。");
    expect(registry.onlineCharacterIds().sort()).toEqual(["character", "other-character"]);

    registry.publish(["character"], "message");
    expect(second.sendText).toHaveBeenCalledWith("message");
    expect(other.sendText).not.toHaveBeenCalled();

    expect(registry.detach(first.id)?.connection).toBe(first);
    expect(registry.get(second.id)?.connection).toBe(second);
    expect(registry.detach("missing")).toBeUndefined();
    expect(registry.detach(second.id)?.connection).toBe(second);
    expect(registry.onlineCharacterIds()).toEqual(["other-character"]);
  });
});

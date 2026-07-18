import { randomUUID } from "node:crypto";
import type {
  AuthenticatedIdentity,
  AuthenticationService,
} from "../application/auth/AuthenticationService.js";
import { AuthenticationError } from "../application/auth/AuthenticationError.js";
import type {
  IssuedPlayerSession,
  PlayerSessionService,
} from "../application/auth/PlayerSessionService.js";
import type { CommandExecutor } from "../command/CommandExecutor.js";
import { CommandParser, CommandSyntaxError } from "../command/CommandParser.js";
import { SessionRecord } from "../infrastructure/database/models/SessionRecord.js";
import type { AppLogger } from "../infrastructure/logging/AppLogger.js";
import type {
  AccessControlMessage,
  AccessIdentity,
  ClientConnection,
} from "../application/ports/ClientConnection.js";
import type { CommandResult } from "../application/presentation/CommandResult.js";
import { ConnectionRegistry } from "./ConnectionRegistry.js";
import type { Session } from "./Session.js";
import { resolveUnauthenticatedCommand } from "./UnauthenticatedCommandAliases.js";
import type { SecurityConfig } from "../bootstrap/config.js";
import { AuthenticationThrottle } from "./AuthenticationThrottle.js";

export class SessionManager {
  private readonly parser = new CommandParser();
  private readonly authenticationThrottle: AuthenticationThrottle;

  constructor(
    private readonly authentication: AuthenticationService,
    private readonly executor: CommandExecutor,
    private readonly logger: AppLogger,
    private readonly registry = new ConnectionRegistry(),
    security: SecurityConfig = {
      authenticationAttemptsPerWindow: 10,
      authenticationWindowMs: 15 * 60 * 1000,
      registrationsPerIpPerDay: 5,
    },
    private readonly playerSessions?: PlayerSessionService,
  ) {
    this.authenticationThrottle = new AuthenticationThrottle(security);
  }

  onConnect(connection: ClientConnection): void {
    connection.sendText(
      [
        "欢迎进入九州灵网。",
        "",
        "当前连接尚未登录。可用命令：",
        "  register/r/注册 <账号> <角色名>  注册新角色",
        "  login/li/登录 <账号> <恢复密钥>  恢复已有角色",
        "  quit/q/退出                      断开连接",
        "",
        "请妥善保存注册时显示的恢复密钥；服务器不会再次展示。",
      ].join("\r\n"),
    );
  }

  onProtocolNegotiated(connection: ClientConnection): void {
    if (connection.protocolVersion !== 2 || this.isAuthenticated(connection.id)) return;
    connection.sendAccessMessage?.({
      type: "auth_required",
      fallback: "请注册、登录或恢复浏览器会话。",
    });
  }

  isAuthenticated(connectionId: string): boolean {
    return Boolean(this.registry.get(connectionId));
  }

  async handleCommand(
    connection: ClientConnection,
    line: string,
    requestId?: string,
  ): Promise<void> {
    const session = this.registry.get(connection.id);
    if (!session) {
      await this.handleUnauthenticated(connection, line, requestId);
      return;
    }

    const result = await this.executor.execute(session, line, requestId);
    if (!result) return;
    this.sendResult(connection, result, requestId);
    if (result.disconnect) {
      try {
        if (session.browserSessionId && this.playerSessions) {
          await this.playerSessions.revoke(
            session.accountId,
            session.browserSessionId,
            "LOGOUT",
          );
          connection.sendAccessMessage?.({
            type: "session_revoked",
            sessionId: session.browserSessionId,
            reason: "LOGOUT",
            fallback: "当前浏览器会话已注销。",
          });
        }
      } catch (error) {
        this.logger.error("注销浏览器会话失败。", error, {
          accountId: session.accountId,
          sessionId: session.browserSessionId,
        });
      } finally {
        connection.close();
      }
    }
  }

  async resume(
    connection: ClientConnection,
    token: string,
    requestId: string,
    deviceName?: string,
  ): Promise<void> {
    if (!this.playerSessions || connection.protocolVersion !== 2) {
      this.sendAuthFailure(connection, "SESSION_UNSUPPORTED", "当前接入不支持浏览器会话恢复。", requestId);
      return;
    }
    if (
      !this.authenticationThrottle.tryAuthentication(
        connection.remoteIp,
        "browser-session",
      )
    ) {
      this.sendRateLimit(connection, requestId);
      return;
    }
    try {
      const resumed = await this.playerSessions.resume(
        token,
        deviceName ?? connection.clientName ?? "player-web",
        connection.remoteAddress,
      );
      await this.attachSession(connection, resumed.identity, resumed.session);
      connection.sendAccessMessage?.({
        type: "session_resumed",
        requestId,
        identity: this.accessIdentity(resumed.identity),
        session: this.accessSession(resumed.session),
        fallback: `浏览器会话已恢复，欢迎回来，${resumed.identity.characterName}。`,
      });
    } catch (error) {
      this.handleAuthenticationError(connection, error, requestId);
    }
  }

  async onDisconnect(connectionId: string): Promise<void> {
    const session = this.registry.detach(connectionId);
    if (!session) return;
    try {
      await SessionRecord.update(
        { disconnectedAt: new Date() },
        { where: { id: session.id, disconnectedAt: null } },
      );
    } catch (error) {
      this.logger.error("更新断线会话失败。", error, { sessionId: session.id });
    }
  }

  private async handleUnauthenticated(
    connection: ClientConnection,
    line: string,
    requestId?: string,
  ): Promise<void> {
    try {
      const parsed = this.parser.parse(line);
      if (!parsed) return;
      switch (resolveUnauthenticatedCommand(parsed.name)) {
        case "register": {
          const [username, characterName] = parsed.args;
          if (!username || !characterName) {
            this.sendAuthFailure(connection, "INVALID_INPUT", "用法：register <账号> <角色名>", requestId);
            return;
          }
          if (!this.authenticationThrottle.tryRegistration(connection.remoteIp)) {
            this.sendRateLimit(connection, requestId, "当前网络今日注册次数已达上限。");
            return;
          }
          const registered = await this.authentication.register(username, characterName);
          const identity: AuthenticatedIdentity = {
            accountId: registered.account.id,
            characterId: registered.character.id,
            characterName: registered.character.name,
            publicId: registered.character.publicId,
            role: registered.account.role,
            bannedUntil: registered.account.bannedUntil ?? null,
          };
          const id = requestId ?? randomUUID();
          if (this.structured(connection)) {
            connection.sendAccessMessage?.({
              type: "registration_succeeded",
              requestId: id,
              identity: this.accessIdentity(identity),
              fallback: "注册成功。",
            });
            connection.sendAccessMessage?.({
              type: "recovery_secret",
              requestId: id,
              recoverySecret: registered.recoverySecret,
              fallback: "恢复密钥仅显示一次，请立即离线保存。",
            });
          } else {
            connection.sendText(
              [
                "注册成功。",
                `恢复密钥：${registered.recoverySecret}`,
                "请立即离线保存恢复密钥。服务器不会再次展示。",
              ].join("\r\n"),
            );
          }
          const browserSession = await this.issueBrowserSession(connection, identity);
          const session = await this.attachSession(connection, identity, browserSession);
          if (this.structured(connection) && browserSession) {
            connection.sendAccessMessage?.({
              type: "auth_succeeded",
              requestId: id,
              identity: this.accessIdentity(identity),
              session: this.accessSession(browserSession),
              fallback: `已自动登录，角色：${session.characterName}。`,
            });
          } else {
            connection.sendText(
              [
                "已自动登录。",
                `角色：${session.characterName}（编号 ${session.publicId}）`,
                "输入 help 查看命令。",
              ].join("\r\n"),
            );
          }
          return;
        }
        case "login": {
          const [username, secret] = parsed.args;
          if (!username || !secret) {
            this.sendAuthFailure(connection, "INVALID_INPUT", "用法：login <账号> <恢复密钥>", requestId);
            return;
          }
          if (
            !this.authenticationThrottle.tryAuthentication(
              connection.remoteIp,
              username,
            )
          ) {
            this.sendRateLimit(connection, requestId);
            return;
          }
          const identity = await this.authentication.authenticate(username, secret);
          if (identity.bannedUntil && identity.bannedUntil > new Date()) {
            this.sendAuthFailure(
              connection,
              "ACCOUNT_BANNED",
              `账号已被封禁至 ${identity.bannedUntil.toLocaleString()}。`,
              requestId,
            );
            return;
          }
          const browserSession = await this.issueBrowserSession(connection, identity);
          const session = await this.attachSession(connection, identity, browserSession);
          if (this.structured(connection) && browserSession) {
            connection.sendAccessMessage?.({
              type: "auth_succeeded",
              requestId: requestId ?? randomUUID(),
              identity: this.accessIdentity(identity),
              session: this.accessSession(browserSession),
              fallback: `欢迎回来，${session.characterName}。`,
            });
          } else {
            connection.sendText(
              [
                `欢迎回来，${session.characterName}。`,
                `角色编号：${session.publicId}`,
                "输入 help 查看命令。",
              ].join("\r\n"),
            );
          }
          return;
        }
        case "quit":
          connection.close("连接已关闭。");
          return;
        default:
          this.sendAuthFailure(
            connection,
            "AUTH_REQUIRED",
            "请先使用 register 注册，或使用 login 登录。",
            requestId,
          );
      }
    } catch (error) {
      this.handleAuthenticationError(connection, error, requestId);
    }
  }

  private async issueBrowserSession(
    connection: ClientConnection,
    identity: AuthenticatedIdentity,
  ): Promise<IssuedPlayerSession | undefined> {
    if (!this.structured(connection)) return undefined;
    if (!this.playerSessions) throw new Error("Player session service is not configured");
    return this.playerSessions.issue(
      identity,
      connection.clientName ?? "player-web",
      connection.remoteAddress,
    );
  }

  private async attachSession(
    connection: ClientConnection,
    identity: AuthenticatedIdentity,
    browserSession?: IssuedPlayerSession,
  ): Promise<Session> {
    const id = randomUUID();
    await SessionRecord.create({
      id,
      accountId: identity.accountId,
      characterId: identity.characterId,
      connectionId: connection.id,
      remoteAddress: connection.remoteAddress,
      disconnectedAt: null,
    });
    const session: Session = {
      id,
      accountId: identity.accountId,
      characterId: identity.characterId,
      characterName: identity.characterName,
      publicId: identity.publicId,
      role: identity.role,
      connection,
      ...(browserSession ? { browserSessionId: browserSession.sessionId } : {}),
    };
    const previous = this.registry.attach(session);
    if (previous) {
      if (
        previous.browserSessionId &&
        previous.browserSessionId !== browserSession?.sessionId &&
        this.playerSessions
      ) {
        try {
          await this.playerSessions.revoke(
            previous.accountId,
            previous.browserSessionId,
            "REPLACED",
          );
        } catch (error) {
          this.logger.error("撤销被替换的浏览器会话失败。", error, {
            accountId: previous.accountId,
            sessionId: previous.browserSessionId,
          });
        }
      }
      try {
        await SessionRecord.update(
          { disconnectedAt: new Date() },
          { where: { id: previous.id, disconnectedAt: null } },
        );
      } catch (error) {
        this.logger.error("更新被替换的会话失败。", error, {
          sessionId: previous.id,
        });
      }
    }
    return session;
  }

  private handleAuthenticationError(
    connection: ClientConnection,
    error: unknown,
    requestId?: string,
  ): void {
    if (error instanceof AuthenticationError || error instanceof CommandSyntaxError) {
      this.sendAuthFailure(
        connection,
        error instanceof AuthenticationError ? error.code : "COMMAND_SYNTAX",
        error.message,
        requestId,
      );
      return;
    }
    this.logger.error("登录流程执行失败。", error, {
      connectionId: connection.id,
    });
    this.sendAuthFailure(
      connection,
      "AUTH_SERVICE_UNAVAILABLE",
      "登录服务暂时不可用，请稍后重试。",
      requestId,
    );
  }

  private sendAuthFailure(
    connection: ClientConnection,
    code: string,
    fallback: string,
    requestId?: string,
  ): void {
    if (this.structured(connection)) {
      const message: AccessControlMessage = {
        type: "auth_failed",
        code,
        fallback,
        ...(requestId ? { requestId } : {}),
      };
      connection.sendAccessMessage?.(message);
    } else {
      connection.sendText(fallback);
    }
  }

  private sendRateLimit(
    connection: ClientConnection,
    requestId?: string,
    fallback = "登录尝试过于频繁，请稍后再试。",
  ): void {
    if (this.structured(connection)) {
      connection.sendAccessMessage?.({
        type: "rate_limited",
        ...(requestId ? { requestId } : {}),
        retryAfterMs: 60_000,
        fallback,
      });
    } else {
      connection.sendText(fallback);
    }
  }

  private structured(connection: ClientConnection): boolean {
    return connection.protocolVersion === 2 && Boolean(connection.sendAccessMessage);
  }

  private accessIdentity(identity: AuthenticatedIdentity): AccessIdentity {
    return {
      accountId: identity.accountId,
      characterId: identity.characterId,
      characterName: identity.characterName,
      publicId: identity.publicId,
      role: identity.role,
    };
  }

  private accessSession(session: IssuedPlayerSession) {
    return {
      sessionId: session.sessionId,
      sessionToken: session.sessionToken,
      expiresAt: session.expiresAt.toISOString(),
    };
  }

  private sendResult(
    connection: ClientConnection,
    result: CommandResult,
    requestId?: string,
  ): void {
    if (requestId) connection.sendResult(result, requestId);
    else connection.sendResult(result);
  }
}

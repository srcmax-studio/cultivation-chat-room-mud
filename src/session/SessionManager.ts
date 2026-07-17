import { randomUUID } from "node:crypto";
import type { AuthenticationService } from "../application/auth/AuthenticationService.js";
import { AuthenticationError } from "../application/auth/AuthenticationError.js";
import type { CommandExecutor } from "../command/CommandExecutor.js";
import { CommandParser, CommandSyntaxError } from "../command/CommandParser.js";
import { SessionRecord } from "../infrastructure/database/models/SessionRecord.js";
import type { AppLogger } from "../infrastructure/logging/AppLogger.js";
import type { ClientConnection } from "../application/ports/ClientConnection.js";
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

  isAuthenticated(connectionId: string): boolean {
    return Boolean(this.registry.get(connectionId));
  }

  async handleCommand(connection: ClientConnection, line: string): Promise<void> {
    const session = this.registry.get(connection.id);
    if (!session) {
      await this.handleUnauthenticated(connection, line);
      return;
    }

    const result = await this.executor.execute(session, line);
    if (!result) {
      return;
    }
    this.sendResult(connection, result);
    if (result.disconnect) {
      connection.close();
    }
  }

  async onDisconnect(connectionId: string): Promise<void> {
    const session = this.registry.detach(connectionId);
    if (!session) {
      return;
    }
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
  ): Promise<void> {
    try {
      const parsed = this.parser.parse(line);
      if (!parsed) {
        return;
      }
      switch (resolveUnauthenticatedCommand(parsed.name)) {
        case "register": {
          const [username, characterName] = parsed.args;
          if (!username || !characterName) {
            connection.sendText("用法：register <账号> <角色名>");
            return;
          }
          if (!this.authenticationThrottle.tryRegistration(connection.remoteIp)) {
            connection.sendText("当前网络今日注册次数已达上限。");
            return;
          }
          const registered = await this.authentication.register(
            username,
            characterName,
          );
          connection.sendText(
            [
              "注册成功。",
              `恢复密钥：${registered.recoverySecret}`,
              "请立即离线保存恢复密钥。服务器不会再次展示。",
            ].join("\r\n"),
          );
          const session = await this.attachSession(connection, {
            accountId: registered.account.id,
            characterId: registered.character.id,
            characterName: registered.character.name,
            publicId: registered.character.publicId,
            role: registered.account.role,
          });
          connection.sendText(
            [
              "已自动登录。",
              `角色：${session.characterName}（编号 ${session.publicId}）`,
              "输入 help 查看命令。",
            ].join("\r\n"),
          );
          return;
        }
        case "login": {
          const [username, secret] = parsed.args;
          if (!username || !secret) {
            connection.sendText("用法：login <账号> <恢复密钥>");
            return;
          }
          if (
            !this.authenticationThrottle.tryAuthentication(
              connection.remoteIp,
              username,
            )
          ) {
            connection.sendText("登录尝试过于频繁，请稍后再试。");
            return;
          }
          const identity = await this.authentication.authenticate(
            username,
            secret,
          );
          if (identity.bannedUntil && identity.bannedUntil > new Date()) {
            connection.sendText(
              `账号已被封禁至 ${identity.bannedUntil.toLocaleString()}。`,
            );
            return;
          }
          const session = await this.attachSession(connection, identity);
          connection.sendText(
            [
              `欢迎回来，${session.characterName}。`,
              `角色编号：${session.publicId}`,
              "输入 help 查看命令。",
            ].join("\r\n"),
          );
          return;
        }
        case "quit":
          connection.close("连接已关闭。");
          return;
        default:
          connection.sendText("请先使用 register 注册，或使用 login 登录。");
      }
    } catch (error) {
      if (
        error instanceof AuthenticationError ||
        error instanceof CommandSyntaxError
      ) {
        connection.sendText(error.message);
        return;
      }
      this.logger.error("登录流程执行失败。", error, {
        connectionId: connection.id,
      });
      connection.sendText("登录服务暂时不可用，请稍后重试。");
    }
  }

  private async attachSession(
    connection: ClientConnection,
    identity: {
      accountId: string;
      characterId: string;
      characterName: string;
      publicId: string;
      role: Session["role"];
    },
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
    };
    const previous = this.registry.attach(session);
    if (previous) {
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

  private sendResult(connection: ClientConnection, result: CommandResult): void {
    connection.sendResult(result);
  }
}

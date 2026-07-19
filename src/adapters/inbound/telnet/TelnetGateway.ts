import { createServer, type Server, type Socket } from "node:net";
import type { AccessGateway } from "../../../application/ports/AccessGateway.js";
import type { TelnetConfig } from "../../../bootstrap/config.js";
import type { AppLogger } from "../../../infrastructure/logging/AppLogger.js";
import type { SessionManager } from "../../../session/SessionManager.js";
import { ConnectionAdmission } from "../shared/ConnectionAdmission.js";
import { RateLimiter } from "../shared/RateLimiter.js";
import { TelnetConnection } from "./TelnetConnection.js";
import { TelnetInputDecoder, TelnetInputError } from "./TelnetInputDecoder.js";

export class TelnetGateway implements AccessGateway {
  readonly name = "telnet";
  private server: Server | undefined;
  private readonly connections = new Map<string, TelnetConnection>();
  private readonly pendingDisconnects = new Map<string, Promise<void>>();
  private readonly admission: ConnectionAdmission;
  private closing = false;

  constructor(
    private readonly config: TelnetConfig,
    private readonly sessions: SessionManager,
    private readonly logger: AppLogger,
  ) {
    this.admission = new ConnectionAdmission(
      config.maxConnections,
      config.maxConnectionsPerIp,
    );
  }

  connectionCount(): number {
    return this.admission.count();
  }

  async listen(): Promise<void> {
    if (!this.config.enabled) return;
    this.closing = false;
    const server = createServer(socket => this.accept(socket));
    this.server = server;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.config.port, this.config.host, () => {
        server.off("error", reject);
        resolve();
      });
    });
    this.logger.info("Telnet 游戏接入已启动。", {
      host: this.config.host,
      port: this.config.port,
      ansi: this.config.ansi,
    });
  }

  async close(): Promise<void> {
    this.closing = true;
    const connections = [...this.connections.values()];
    const pendingDisconnects = [...this.pendingDisconnects.values()];
    for (const connection of connections) {
      connection.close("服务器正在安全退出。");
    }
    const forceTimer = setTimeout(() => {
      for (const connection of connections) connection.destroy();
    }, 5_000);
    forceTimer.unref();
    const server = this.server;
    try {
      if (server?.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close(error => (error ? reject(error) : resolve()));
        });
      }
      await Promise.all(pendingDisconnects);
    } finally {
      clearTimeout(forceTimer);
      this.server = undefined;
    }
  }

  private accept(socket: Socket): void {
    const remoteIp = socket.remoteAddress ?? "unknown";
    const remoteAddress = `${remoteIp}:${socket.remotePort ?? 0}`;
    socket.on("error", error => {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ECONNRESET" || code === "EPIPE") return;
      this.logger.warn("Telnet 客户端连接错误。", {
        remoteAddress,
        code: code ?? "UNKNOWN",
        error: error.message,
      });
    });
    if (this.closing) {
      this.reject(socket, "服务器正在安全退出。\r\n");
      return;
    }
    const admission = this.admission.acquire(remoteIp);
    if (!admission.accepted) {
      this.reject(
        socket,
        admission.reason === "GLOBAL_LIMIT"
          ? "服务器连接数已满，请稍后重试。\r\n"
          : "当前网络连接数过多，请稍后重试。\r\n",
      );
      return;
    }
    socket.setNoDelay(true);
    socket.setKeepAlive(true, 30_000);
    const connection = new TelnetConnection(
      socket,
      remoteIp,
      remoteAddress,
      this.config.ansi,
      this.config.maxPendingOutputBytes,
    );
    const decoder = new TelnetInputDecoder(this.config.maxLineBytes);
    const limiter = new RateLimiter(
      this.config.commandsPerWindow,
      this.config.rateLimitWindowMs,
    );
    let processing = Promise.resolve();
    let disconnected = false;
    let idleTimer: NodeJS.Timeout;
    const resetIdle = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(
        () => connection.close("连接空闲时间过长，已自动退出。"),
        this.config.idleTimeoutMs,
      );
      idleTimer.unref();
    };
    const loginTimer = setTimeout(() => {
      if (!this.sessions.isAuthenticated(connection.id)) {
        connection.close("登录等待超时，连接已关闭。");
      }
    }, this.config.loginTimeoutMs);
    loginTimer.unref();
    resetIdle();
    this.connections.set(connection.id, connection);
    let finishDisconnect!: () => void;
    const pendingDisconnect = new Promise<void>((resolve) => {
      finishDisconnect = resolve;
    });
    this.pendingDisconnects.set(connection.id, pendingDisconnect);
    this.sessions.onConnect(connection);
    this.logger.info("Telnet 客户端已连接。", {
      connectionId: connection.id,
      remoteAddress: connection.remoteAddress,
    });

    socket.on("data", chunk => {
      resetIdle();
      try {
        for (const line of decoder.push(chunk)) {
          if (!line.trim()) continue;
          if (!limiter.tryConsume()) {
            connection.sendText("命令发送过于频繁，请稍后再试。");
            continue;
          }
          processing = processing
            .then(() => this.sessions.handleCommand(connection, line))
            .catch(error => {
              this.logger.error("处理 Telnet 输入失败。", error, {
                connectionId: connection.id,
              });
              connection.sendText("处理输入时发生错误。");
            });
        }
      } catch (error) {
        if (error instanceof TelnetInputError) {
          connection.close(error.message);
          return;
        }
        connection.close("无法解析输入，连接已关闭。");
      }
    });
    socket.on("close", () => {
      if (disconnected) return;
      disconnected = true;
      clearTimeout(loginTimer);
      clearTimeout(idleTimer);
      this.connections.delete(connection.id);
      this.admission.release(remoteIp);
      void processing
        .finally(() => this.sessions.onDisconnect(connection.id))
        .catch((error) => {
          this.logger.error("完成 Telnet 断线清理失败。", error, {
            connectionId: connection.id,
          });
        })
        .finally(() => {
          this.pendingDisconnects.delete(connection.id);
          finishDisconnect();
        });
      this.logger.info("Telnet 客户端已断开。", {
        connectionId: connection.id,
      });
    });
  }

  private reject(socket: Socket, message: string): void {
    if (socket.destroyed) return;
    socket.once("finish", () => socket.destroy());
    socket.end(message);
  }
}

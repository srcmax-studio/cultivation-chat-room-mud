import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type RawData, type WebSocket } from "ws";
import type { AccessGateway } from "../../../application/ports/AccessGateway.js";
import type { WebSocketConfig } from "../../../bootstrap/config.js";
import type { AppLogger } from "../../../infrastructure/logging/AppLogger.js";
import type { SessionManager } from "../../../session/SessionManager.js";
import { ConnectionAdmission } from "../shared/ConnectionAdmission.js";
import { ClientIpResolver } from "../shared/ClientIpResolver.js";
import { RateLimiter } from "../shared/RateLimiter.js";
import { WebSocketConnection } from "./WebSocketConnection.js";
import {
  parseClientMessage,
  WebSocketProtocolError,
} from "./WebSocketProtocol.js";

export class WebSocketGateway implements AccessGateway {
  readonly name = "websocket";
  private server: Server | undefined;
  private socketServer: WebSocketServer | undefined;
  private readonly connections = new Map<string, WebSocketConnection>();
  private readonly pendingDisconnects = new Map<string, Promise<void>>();
  private readonly admission: ConnectionAdmission;
  private readonly clientIps: ClientIpResolver;
  private closing = false;

  constructor(
    private readonly config: WebSocketConfig,
    private readonly sessions: SessionManager,
    private readonly logger: AppLogger,
  ) {
    this.admission = new ConnectionAdmission(
      config.maxConnections,
      config.maxConnectionsPerIp,
    );
    this.clientIps = new ClientIpResolver(config.trustedProxies);
  }

  connectionCount(): number {
    return this.admission.count();
  }

  async listen(): Promise<void> {
    this.closing = false;
    const socketServer = new WebSocketServer({
      noServer: true,
      clientTracking: false,
      maxPayload: this.config.maxMessageBytes,
      perMessageDeflate: false,
    });
    const server = createServer((request, response) => {
      const path = new URL(request.url ?? "/", "http://localhost").pathname;
      response.writeHead(path === this.config.path ? 426 : 404, {
        "content-type": "application/json; charset=utf-8",
      });
      response.end(
        JSON.stringify(
          path === this.config.path
            ? { error: "websocket_upgrade_required" }
            : { error: "not_found" },
        ),
      );
    });
    server.on("upgrade", (request, socket, head) => {
      if (this.closing) {
        this.rejectUpgrade(socket, 503, "Service Unavailable");
        return;
      }
      const path = new URL(request.url ?? "/", "http://localhost").pathname;
      if (path !== this.config.path) {
        this.rejectUpgrade(socket, 404, "Not Found");
        return;
      }
      const origin = request.headers.origin;
      if (
        origin &&
        this.config.allowedOrigins.length > 0 &&
        !this.config.allowedOrigins.includes(origin)
      ) {
        this.rejectUpgrade(socket, 403, "Forbidden");
        return;
      }
      const remoteIp = this.clientIp(request);
      const admission = this.admission.acquire(remoteIp);
      if (!admission.accepted) {
        this.logger.warn("WebSocket 连接被资源边界拒绝。", {
          remoteIp,
          reason: admission.reason,
        });
        this.rejectUpgrade(
          socket,
          admission.reason === "GLOBAL_LIMIT" ? 503 : 429,
          admission.reason === "GLOBAL_LIMIT" ? "Service Unavailable" : "Too Many Requests",
        );
        return;
      }
      socketServer.handleUpgrade(request, socket, head, (webSocket) => {
        socketServer.emit("connection", webSocket, request);
      });
    });
    socketServer.on(
      "connection",
      (socket: WebSocket, request: IncomingMessage) => {
        this.accept(
          socket,
          request.socket.remotePort ?? 0,
          this.clientIp(request),
        );
      },
    );

    this.server = server;
    this.socketServer = socketServer;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.config.port, this.config.host, () => {
        server.off("error", reject);
        resolve();
      });
    });
    this.logger.info("WebSocket 游戏接入已启动。", {
      host: this.config.host,
      port: this.config.port,
      path: this.config.path,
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
    this.socketServer?.close();
    const server = this.server;
    try {
      if (server?.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        });
      }
      await Promise.all(pendingDisconnects);
    } finally {
      clearTimeout(forceTimer);
      this.server = undefined;
      this.socketServer = undefined;
    }
  }

  private accept(socket: WebSocket, remotePort: number, remoteIp: string): void {
    const connection = new WebSocketConnection(
      socket,
      remoteIp,
      `${remoteIp}:${remotePort}`,
      this.config.maxPendingOutputBytes,
    );
    this.connections.set(connection.id, connection);
    let finishDisconnect!: () => void;
    const pendingDisconnect = new Promise<void>((resolve) => {
      finishDisconnect = resolve;
    });
    this.pendingDisconnects.set(connection.id, pendingDisconnect);
    const limiter = new RateLimiter(
      this.config.commandsPerWindow,
      this.config.rateLimitWindowMs,
    );
    let processing = Promise.resolve();
    let disconnected = false;
    let idleTimer: NodeJS.Timeout;
    const resetIdleTimer = () => {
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
    resetIdleTimer();

    this.logger.info("WebSocket 客户端已连接。", {
      connectionId: connection.id,
      remoteAddress: connection.remoteAddress,
    });
    connection.sendHello(Math.min(this.config.idleTimeoutMs / 3, 30_000));
    this.sessions.onConnect(connection);

    socket.on("message", (data: RawData, isBinary: boolean) => {
      resetIdleTimer();
      try {
        if (isBinary) {
          throw new WebSocketProtocolError(
            "BINARY_NOT_SUPPORTED",
            "游戏接入仅接受 UTF-8 JSON 文本消息。",
          );
        }
        const message = parseClientMessage(
          data.toString(),
          this.config.maxCommandBytes,
        );
        if (message.type === "hello") {
          connection.sendHello(Math.min(this.config.idleTimeoutMs / 3, 30_000));
          return;
        }
        if (message.type === "ping") {
          connection.sendPong(message.timestamp);
          return;
        }
        if (!limiter.tryConsume()) {
          connection.sendProtocolError(
            "RATE_LIMITED",
            "命令发送过于频繁，请稍后再试。",
          );
          return;
        }
        processing = processing
          .then(() => this.sessions.handleCommand(connection, message.command))
          .catch((error) => {
            this.logger.error("处理 WebSocket 输入失败。", error, {
              connectionId: connection.id,
            });
            connection.sendProtocolError("INTERNAL_ERROR", "处理输入时发生错误。");
          });
      } catch (error) {
        if (error instanceof WebSocketProtocolError) {
          connection.sendProtocolError(error.code, error.message);
          return;
        }
        this.logger.warn("WebSocket 消息违反协议限制。", {
          connectionId: connection.id,
          error: error instanceof Error ? error.message : String(error),
        });
        connection.sendProtocolError("INVALID_MESSAGE", "无法解析客户端消息。");
      }
    });
    socket.on("error", (error) => {
      this.logger.warn("WebSocket 客户端连接错误。", {
        connectionId: connection.id,
        error: error.message,
      });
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
          this.logger.error("完成 WebSocket 断线清理失败。", error, {
            connectionId: connection.id,
          });
        })
        .finally(() => {
          this.pendingDisconnects.delete(connection.id);
          finishDisconnect();
        });
      this.logger.info("WebSocket 客户端已断开。", {
        connectionId: connection.id,
      });
    });
  }

  private rejectUpgrade(socket: Duplex, status: number, reason: string): void {
    socket.end(
      `HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
    );
  }

  private clientIp(request: IncomingMessage): string {
    return this.clientIps.resolve(
      request.socket.remoteAddress,
      request.headers["x-forwarded-for"],
    );
  }
}

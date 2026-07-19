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

function requestPath(target: string | undefined): string | undefined {
  try {
    return new URL(target ?? "/", "http://localhost").pathname;
  } catch {
    return undefined;
  }
}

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
      const path = requestPath(request.url);
      const status = path === undefined ? 400 : path === this.config.path ? 426 : 404;
      response.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
      });
      response.end(
        JSON.stringify(
          path === undefined
            ? { error: "invalid_request_target" }
            : path === this.config.path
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
      const path = requestPath(request.url);
      if (path === undefined) {
        this.rejectUpgrade(socket, 400, "Bad Request");
        return;
      }
      if (path !== this.config.path) {
        this.rejectUpgrade(socket, 404, "Not Found");
        return;
      }
      const origin = request.headers.origin;
      if (this.config.requireOrigin && !origin) {
        this.rejectUpgrade(socket, 403, "Forbidden");
        return;
      }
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
      let reservationActive = true;
      const releaseFailedUpgrade = () => {
        if (!reservationActive) return;
        reservationActive = false;
        this.admission.release(remoteIp);
      };
      socket.once("close", releaseFailedUpgrade);
      try {
        socketServer.handleUpgrade(request, socket, head, (webSocket) => {
          if (!reservationActive) {
            webSocket.terminate();
            return;
          }
          reservationActive = false;
          socket.off("close", releaseFailedUpgrade);
          socketServer.emit("connection", webSocket, request);
        });
      } catch (error) {
        socket.off("close", releaseFailedUpgrade);
        releaseFailedUpgrade();
        if (!socket.destroyed) socket.destroy();
        this.logger.warn("WebSocket 升级失败。", {
          remoteIp,
          error: error instanceof Error ? error.message : String(error),
        });
      }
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
      connection.sendAccessMessage({
        type: "server_draining",
        retryAfterMs: 5_000,
        fallback: "服务器正在安全退出。",
      });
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
          connection.negotiate(message.protocolVersion, message.client);
          connection.sendHello(Math.min(this.config.idleTimeoutMs / 3, 30_000));
          this.sessions.onProtocolNegotiated(connection);
          return;
        }
        if (message.type === "ping") {
          connection.sendPong(message.timestamp);
          return;
        }
        const requestId = "requestId" in message ? message.requestId : undefined;
        if (message.protocolVersion === 2 && connection.protocolVersion !== 2) {
          connection.sendProtocolError(
            "HANDSHAKE_REQUIRED",
            "Access Protocol v2 请求前必须先完成 v2 hello 协商。",
            requestId,
          );
          return;
        }
        if (
          message.type === "command" &&
          connection.protocolVersion === 2 &&
          message.protocolVersion !== 2
        ) {
          connection.sendProtocolError(
            "PROTOCOL_VERSION_MISMATCH",
            "Access Protocol v2 协商后的命令必须包含 protocolVersion=2 和 requestId。",
          );
          return;
        }
        if (!limiter.tryConsume()) {
          connection.sendRateLimited(requestId, this.config.rateLimitWindowMs);
          return;
        }
        if (message.type === "resume") {
          processing = processing
            .then(() => this.sessions.resume(
              connection,
              message.sessionToken,
              message.requestId,
              message.deviceName,
            ))
            .catch((error) => {
              this.logger.error("恢复 WebSocket 会话失败。", error, {
                connectionId: connection.id,
              });
              connection.sendProtocolError(
                "INTERNAL_ERROR",
                "恢复会话时发生错误。",
                message.requestId,
              );
            });
          return;
        }
        if (message.protocolVersion === 2) {
          connection.sendCommandStarted(message.requestId);
        }
        processing = processing
          .then(() => this.sessions.handleCommand(
            connection,
            message.command,
            message.protocolVersion === 2 ? message.requestId : undefined,
          ))
          .catch((error) => {
            this.logger.error("处理 WebSocket 输入失败。", error, {
              connectionId: connection.id,
            });
            connection.sendProtocolError(
              "INTERNAL_ERROR",
              "处理输入时发生错误。",
              message.protocolVersion === 2 ? message.requestId : undefined,
            );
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
    socket.once("error", (error) => {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ECONNRESET" || code === "EPIPE") return;
      this.logger.warn("拒绝 WebSocket 升级时连接异常。", {
        code: code ?? "UNKNOWN",
        error: error.message,
      });
    });
    if (socket.destroyed) return;
    socket.once("finish", () => socket.destroy());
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

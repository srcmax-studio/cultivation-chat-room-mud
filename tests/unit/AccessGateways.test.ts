import { once } from "node:events";
import type { Server as HttpServer } from "node:http";
import { createConnection, type AddressInfo, type Server as NetServer, type Socket } from "node:net";
import { PassThrough } from "node:stream";
import WebSocket from "ws";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TelnetGateway } from "../../src/adapters/inbound/telnet/TelnetGateway.js";
import { WebSocketGateway } from "../../src/adapters/inbound/websocket/WebSocketGateway.js";
import type { ClientConnection } from "../../src/application/ports/ClientConnection.js";
import type { TelnetConfig, WebSocketConfig } from "../../src/bootstrap/config.js";
import type { AppLogger } from "../../src/infrastructure/logging/AppLogger.js";
import type { SessionManager } from "../../src/session/SessionManager.js";

function deferred(): { promise: Promise<void>; resolve(): void } {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

function sessionMocks() {
  const values = {
    onConnect: vi.fn<(connection: ClientConnection) => void>(
      connection => connection.sendText("welcome"),
    ),
    isAuthenticated: vi.fn<(connectionId: string) => boolean>(() => true),
    handleCommand: vi.fn<
      (connection: ClientConnection, line: string, requestId?: string) => Promise<void>
    >(async () => undefined),
    onProtocolNegotiated: vi.fn<(connection: ClientConnection) => void>(),
    resume: vi.fn<
      (connection: ClientConnection, token: string, requestId: string, deviceName?: string) => Promise<void>
    >(async () => undefined),
    onDisconnect: vi.fn<(connectionId: string) => Promise<void>>(
      async () => undefined,
    ),
  };
  return { values, sessions: values as unknown as SessionManager };
}

function loggerMocks() {
  const values = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { values, logger: values as unknown as AppLogger };
}

function websocketConfig(overrides: Partial<WebSocketConfig> = {}): WebSocketConfig {
  return {
    host: "127.0.0.1",
    port: 0,
    path: "/game",
    allowedOrigins: ["https://game.example"],
    trustedProxies: [],
    maxMessageBytes: 1024,
    maxCommandBytes: 128,
    commandsPerWindow: 10,
    rateLimitWindowMs: 60_000,
    idleTimeoutMs: 5_000,
    loginTimeoutMs: 5_000,
    maxConnections: 5,
    maxConnectionsPerIp: 5,
    maxPendingOutputBytes: 64 * 1024,
    ...overrides,
  };
}

function telnetConfig(overrides: Partial<TelnetConfig> = {}): TelnetConfig {
  return {
    enabled: true,
    host: "127.0.0.1",
    port: 0,
    ansi: false,
    maxLineBytes: 128,
    commandsPerWindow: 10,
    rateLimitWindowMs: 60_000,
    idleTimeoutMs: 5_000,
    loginTimeoutMs: 5_000,
    maxConnections: 5,
    maxConnectionsPerIp: 5,
    maxPendingOutputBytes: 64 * 1024,
    ...overrides,
  };
}

function websocketAddress(gateway: WebSocketGateway): { http: string; ws: string } {
  const server = (gateway as unknown as { server: HttpServer }).server;
  const port = (server.address() as AddressInfo).port;
  return { http: `http://127.0.0.1:${port}`, ws: `ws://127.0.0.1:${port}` };
}

function telnetPort(gateway: TelnetGateway): number {
  const server = (gateway as unknown as { server: NetServer }).server;
  return (server.address() as AddressInfo).port;
}

async function openWebSocket(url: string, origin = "https://game.example") {
  const socket = new WebSocket(url, { origin });
  const messages: Array<Record<string, unknown>> = [];
  socket.on("message", data => {
    messages.push(JSON.parse(data.toString()) as Record<string, unknown>);
  });
  await once(socket, "open");
  return { socket, messages };
}

async function openForwardedWebSocket(url: string, forwardedFor: string) {
  const socket = new WebSocket(url, {
    origin: "https://game.example",
    headers: { "x-forwarded-for": forwardedFor },
  });
  socket.on("error", () => undefined);
  await once(socket, "open");
  return socket;
}

async function rejectedWebSocket(url: string, origin = "https://game.example"): Promise<number> {
  const socket = new WebSocket(url, { origin });
  socket.on("error", () => undefined);
  return new Promise<number>(resolve => {
    socket.once("unexpected-response", (_request, response) => {
      resolve(response.statusCode ?? 0);
      response.resume();
    });
  });
}

async function resetRejectedUpgrade(port: number): Promise<void> {
  const socket = createConnection({ host: "127.0.0.1", port });
  socket.on("error", () => undefined);
  await once(socket, "connect");
  const closed = once(socket, "close");
  socket.write([
    "GET /missing HTTP/1.1",
    `Host: 127.0.0.1:${port}`,
    "Connection: Upgrade",
    "Upgrade: websocket",
    "Sec-WebSocket-Version: 13",
    "Sec-WebSocket-Key: dW5pdC10ZXN0LWtleQ==",
    "Origin: https://game.example",
    "",
    "",
  ].join("\r\n"), () => socket.resetAndDestroy());
  await closed;
}

async function malformedWebSocketUpgrade(port: number): Promise<string> {
  const socket = createConnection({ host: "127.0.0.1", port });
  let response = "";
  socket.setEncoding("utf8");
  socket.on("data", chunk => { response += String(chunk); });
  socket.on("error", () => undefined);
  await once(socket, "connect");
  const closed = once(socket, "close");
  socket.write([
    "GET /game HTTP/1.1",
    `Host: 127.0.0.1:${port}`,
    "Connection: Upgrade",
    "Upgrade: websocket",
    "Sec-WebSocket-Version: 13",
    "Origin: https://game.example",
    "",
    "",
  ].join("\r\n"));
  await closed;
  return response;
}

async function invalidRequestTarget(port: number, upgrade: boolean): Promise<string> {
  const socket = createConnection({ host: "127.0.0.1", port });
  let response = "";
  socket.setEncoding("utf8");
  socket.on("data", chunk => { response += String(chunk); });
  socket.on("error", () => undefined);
  await once(socket, "connect");
  const closed = once(socket, "close");
  socket.write([
    "GET http://[ HTTP/1.1",
    `Host: 127.0.0.1:${port}`,
    `Connection: ${upgrade ? "Upgrade" : "close"}`,
    ...(upgrade ? [
      "Upgrade: websocket",
      "Sec-WebSocket-Version: 13",
      "Sec-WebSocket-Key: dW5pdC10ZXN0LWtleQ==",
    ] : []),
    "",
    "",
  ].join("\r\n"));
  await closed;
  return response;
}

async function resetTcpConnection(port: number): Promise<void> {
  const socket = createConnection({ host: "127.0.0.1", port });
  socket.on("error", () => undefined);
  await once(socket, "connect");
  const closed = once(socket, "close");
  socket.resetAndDestroy();
  await closed;
}

async function openTelnet(port: number): Promise<{ socket: Socket; output: { value: string } }> {
  const socket = createConnection({ host: "127.0.0.1", port });
  const output = { value: "" };
  socket.setEncoding("utf8");
  socket.on("data", chunk => { output.value += String(chunk); });
  await once(socket, "connect");
  return { socket, output };
}

async function closeSocket(socket: Socket): Promise<void> {
  if (socket.destroyed) return;
  const closed = once(socket, "close");
  socket.end();
  await closed;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WebSocketGateway", () => {
  it("处理升级、协议消息并严格串行执行命令", async () => {
    const session = sessionMocks();
    const log = loggerMocks();
    const gateway = new WebSocketGateway(websocketConfig(), session.sessions, log.logger);
    await gateway.listen();
    const address = websocketAddress(gateway);
    let socket: WebSocket | undefined;
    try {
      expect((await fetch(`${address.http}/game`)).status).toBe(426);
      expect(await (await fetch(`${address.http}/missing`)).json()).toEqual({ error: "not_found" });

      const client = await openWebSocket(`${address.ws}/game`);
      socket = client.socket;
      await vi.waitFor(() => {
        expect(client.messages.some(message => message.type === "hello")).toBe(true);
        expect(client.messages.some(message => message.type === "text" && message.text === "welcome")).toBe(true);
      });
      expect(gateway.connectionCount()).toBe(1);

      client.socket.send(JSON.stringify({ type: "hello", protocolVersion: 1, client: "unit" }));
      client.socket.send(JSON.stringify({ type: "ping", timestamp: 123 }));
      client.socket.send(Buffer.from("binary"));
      client.socket.send("not-json");
      await vi.waitFor(() => {
        expect(client.messages.some(message => message.type === "pong" && message.timestamp === 123)).toBe(true);
        expect(client.messages.some(message => message.code === "BINARY_NOT_SUPPORTED")).toBe(true);
        expect(client.messages.some(message => message.code === "INVALID_JSON")).toBe(true);
      });

      const gate = deferred();
      const order: string[] = [];
      session.values.handleCommand.mockImplementation(async (_connection, line) => {
        order.push(`start:${line}`);
        if (line === "first") await gate.promise;
        order.push(`end:${line}`);
      });
      client.socket.send(JSON.stringify({ type: "command", command: "first" }));
      client.socket.send(JSON.stringify({ type: "command", command: "second" }));
      await vi.waitFor(() => expect(order).toContain("start:first"));
      expect(order).not.toContain("start:second");
      gate.resolve();
      await vi.waitFor(() => expect(order).toEqual([
        "start:first", "end:first", "start:second", "end:second",
      ]));

      const closed = once(client.socket, "close");
      client.socket.close();
      await closed;
      socket = undefined;
      await vi.waitFor(() => expect(session.values.onDisconnect).toHaveBeenCalledOnce());
      expect(gateway.connectionCount()).toBe(0);
    } finally {
      if (socket?.readyState === WebSocket.OPEN) socket.terminate();
      await gateway.close();
    }
  });

  it("拒绝错误来源、超额连接和过快命令并隔离处理异常", async () => {
    const session = sessionMocks();
    const log = loggerMocks();
    const gateway = new WebSocketGateway(websocketConfig({
      commandsPerWindow: 2,
      maxConnections: 1,
      maxConnectionsPerIp: 1,
    }), session.sessions, log.logger);
    await gateway.listen();
    const address = websocketAddress(gateway);
    const client = await openWebSocket(`${address.ws}/game`);
    try {
      expect(await rejectedWebSocket(`${address.ws}/missing`)).toBe(404);
      expect(await rejectedWebSocket(`${address.ws}/game`, "https://denied.example")).toBe(403);
      expect(await rejectedWebSocket(`${address.ws}/game`)).toBe(503);
      await resetRejectedUpgrade(Number(new URL(address.http).port));
      expect((await fetch(`${address.http}/game`)).status).toBe(426);
      const rejectedTransport = new PassThrough();
      const destroyRejectedTransport = vi.spyOn(rejectedTransport, "destroy");
      const rejectedFinished = once(rejectedTransport, "finish");
      (gateway as unknown as {
        rejectUpgrade(socket: PassThrough, status: number, reason: string): void;
      }).rejectUpgrade(rejectedTransport, 403, "Forbidden");
      await rejectedFinished;
      expect(destroyRejectedTransport).toHaveBeenCalledOnce();
      expect(log.values.warn).toHaveBeenCalledWith(
        "WebSocket 连接被资源边界拒绝。",
        expect.objectContaining({ reason: "GLOBAL_LIMIT" }),
      );

      session.values.handleCommand.mockRejectedValueOnce(new Error("command failed"));
      client.socket.send(JSON.stringify({ type: "command", command: "first" }));
      client.socket.send(JSON.stringify({ type: "command", command: "second" }));
      client.socket.send(JSON.stringify({ type: "command", command: "third" }));
      await vi.waitFor(() => {
        expect(client.messages.some(message => message.code === "INTERNAL_ERROR")).toBe(true);
        expect(client.messages.some(message => message.code === "RATE_LIMITED")).toBe(true);
      });
      expect(session.values.handleCommand).toHaveBeenCalledTimes(2);
      expect(log.values.error).toHaveBeenCalledWith(
        "处理 WebSocket 输入失败。",
        expect.any(Error),
        expect.objectContaining({ connectionId: expect.any(String) }),
      );
    } finally {
      client.socket.terminate();
      await once(client.socket, "close");
      await gateway.close();
    }
  });

  it("畸形握手失败后释放连接预留并继续接入", async () => {
    const session = sessionMocks();
    const log = loggerMocks();
    const gateway = new WebSocketGateway(websocketConfig({
      maxConnections: 1,
      maxConnectionsPerIp: 1,
    }), session.sessions, log.logger);
    await gateway.listen();
    const address = websocketAddress(gateway);
    let client: Awaited<ReturnType<typeof openWebSocket>> | undefined;
    try {
      const port = Number(new URL(address.http).port);
      expect(await invalidRequestTarget(port, false)).toContain("400 Bad Request");
      expect(await invalidRequestTarget(port, true)).toContain("400 Bad Request");
      const response = await malformedWebSocketUpgrade(Number(new URL(address.http).port));
      expect(response).toContain("400 Bad Request");
      expect(gateway.connectionCount()).toBe(0);
      client = await openWebSocket(`${address.ws}/game`);
      expect(gateway.connectionCount()).toBe(1);
    } finally {
      if (client && client.socket.readyState !== WebSocket.CLOSED) {
        client.socket.terminate();
        await once(client.socket, "close");
      }
      await gateway.close();
    }
  });

  it("v2 协商后拒绝缺少 requestId 的 v1 形状命令", async () => {
    const session = sessionMocks();
    const log = loggerMocks();
    const gateway = new WebSocketGateway(websocketConfig(), session.sessions, log.logger);
    await gateway.listen();
    const client = await openWebSocket(`${websocketAddress(gateway).ws}/game`);
    try {
      client.socket.send(JSON.stringify({
        type: "hello",
        protocolVersion: 2,
        client: "unit-v2",
      }));
      await vi.waitFor(() => expect(client.messages.some(message =>
        message.type === "hello" && message.protocolVersion === 2,
      )).toBe(true));

      client.socket.send(JSON.stringify({ type: "command", command: "status" }));
      await vi.waitFor(() => expect(client.messages.some(message =>
        message.code === "PROTOCOL_VERSION_MISMATCH",
      )).toBe(true));
      expect(session.values.handleCommand).not.toHaveBeenCalled();

      client.socket.send(JSON.stringify({
        type: "command",
        protocolVersion: 2,
        requestId: "unit:req-1",
        command: "status",
      }));
      await vi.waitFor(() => expect(session.values.handleCommand).toHaveBeenCalledWith(
        expect.any(Object),
        "status",
        "unit:req-1",
      ));
      expect(client.messages.some(message =>
        message.type === "command_started" && message.requestId === "unit:req-1",
      )).toBe(true);
    } finally {
      client.socket.terminate();
      await once(client.socket, "close");
      await gateway.close();
    }
  });

  it("未认证连接达到登录时限后自动关闭", async () => {
    const session = sessionMocks();
    session.values.isAuthenticated.mockReturnValue(false);
    const log = loggerMocks();
    const gateway = new WebSocketGateway(websocketConfig({ loginTimeoutMs: 25 }), session.sessions, log.logger);
    await gateway.listen();
    const address = websocketAddress(gateway);
    const client = await openWebSocket(`${address.ws}/game`);
    try {
      await once(client.socket, "close");
      expect(client.messages.some(message =>
        message.type === "text" && String(message.text).includes("登录等待超时"),
      )).toBe(true);
    } finally {
      await gateway.close();
    }
  });

  it("仅对可信代理解析转发客户端地址", async () => {
    const session = sessionMocks();
    const log = loggerMocks();
    const gateway = new WebSocketGateway(websocketConfig({
      trustedProxies: ["127.0.0.1"],
      maxConnections: 2,
      maxConnectionsPerIp: 1,
    }), session.sessions, log.logger);
    await gateway.listen();
    const address = websocketAddress(gateway);
    const first = await openForwardedWebSocket(`${address.ws}/game`, "198.51.100.1");
    const second = await openForwardedWebSocket(`${address.ws}/game`, "198.51.100.2");
    try {
      expect(gateway.connectionCount()).toBe(2);
    } finally {
      first.terminate();
      second.terminate();
      await Promise.all([once(first, "close"), once(second, "close")]);
      await gateway.close();
    }
  });

  it("关闭网关前等待会话断线持久化完成", async () => {
    const session = sessionMocks();
    const disconnect = deferred();
    session.values.onDisconnect.mockImplementation(() => disconnect.promise);
    const log = loggerMocks();
    const gateway = new WebSocketGateway(websocketConfig(), session.sessions, log.logger);
    await gateway.listen();
    const client = await openWebSocket(`${websocketAddress(gateway).ws}/game`);
    let closing: Promise<void> | undefined;
    try {
      client.socket.close();
      await once(client.socket, "close");
      await vi.waitFor(() => expect(session.values.onDisconnect).toHaveBeenCalledOnce());

      let settled = false;
      closing = gateway.close().then(() => { settled = true; });
      await Promise.resolve();
      expect(settled).toBe(false);

      disconnect.resolve();
      await closing;
      expect(settled).toBe(true);
    } finally {
      disconnect.resolve();
      if (client.socket.readyState !== WebSocket.CLOSED) client.socket.terminate();
      await closing;
      await gateway.close();
    }
  });
});

describe("TelnetGateway", () => {
  it("处理多行输入并严格串行执行命令", async () => {
    const session = sessionMocks();
    const log = loggerMocks();
    const gateway = new TelnetGateway(telnetConfig(), session.sessions, log.logger);
    await gateway.listen();
    const client = await openTelnet(telnetPort(gateway));
    try {
      await vi.waitFor(() => expect(client.output.value).toContain("welcome"));
      expect(gateway.connectionCount()).toBe(1);
      const gate = deferred();
      const order: string[] = [];
      session.values.handleCommand.mockImplementation(async (_connection, line) => {
        order.push(`start:${line}`);
        if (line === "first") await gate.promise;
        order.push(`end:${line}`);
      });
      client.socket.write("first\r\n\r\nsecond\n");
      await vi.waitFor(() => expect(order).toContain("start:first"));
      expect(order).not.toContain("start:second");
      gate.resolve();
      await vi.waitFor(() => expect(order).toEqual([
        "start:first", "end:first", "start:second", "end:second",
      ]));
    } finally {
      await closeSocket(client.socket);
      await vi.waitFor(() => expect(session.values.onDisconnect).toHaveBeenCalledOnce());
      await gateway.close();
    }
  });

  it("执行连接与命令限额并隔离命令异常", async () => {
    const session = sessionMocks();
    const log = loggerMocks();
    const gateway = new TelnetGateway(telnetConfig({
      commandsPerWindow: 2,
      maxConnections: 1,
      maxConnectionsPerIp: 1,
    }), session.sessions, log.logger);
    await gateway.listen();
    const first = await openTelnet(telnetPort(gateway));
    const second = await openTelnet(telnetPort(gateway));
    try {
      await vi.waitFor(() => expect(second.output.value).toContain("服务器连接数已满"));
      await resetTcpConnection(telnetPort(gateway));
      expect(gateway.connectionCount()).toBe(1);
      const rejectedTransport = new PassThrough();
      const destroyRejectedTransport = vi.spyOn(rejectedTransport, "destroy");
      const rejectedFinished = once(rejectedTransport, "finish");
      (gateway as unknown as {
        reject(socket: PassThrough, message: string): void;
      }).reject(rejectedTransport, "rejected\r\n");
      await rejectedFinished;
      expect(destroyRejectedTransport).toHaveBeenCalledOnce();
      session.values.handleCommand.mockRejectedValueOnce(new Error("command failed"));
      first.socket.write("first\nsecond\nthird\n");
      await vi.waitFor(() => {
        expect(first.output.value).toContain("处理输入时发生错误");
        expect(first.output.value).toContain("命令发送过于频繁");
      });
      expect(session.values.handleCommand).toHaveBeenCalledTimes(2);
      expect(log.values.error).toHaveBeenCalled();
    } finally {
      await closeSocket(first.socket);
      await closeSocket(second.socket);
      await gateway.close();
    }
  });

  it.each([
    ["过长命令", Buffer.from("123456789\n"), "命令超过长度限制"],
    ["无效 UTF-8", Buffer.from([0xc3, 0x28, 0x0a]), "输入包含无效的 UTF-8"],
  ])("拒绝%s", async (_label, payload, expected) => {
    const session = sessionMocks();
    const log = loggerMocks();
    const gateway = new TelnetGateway(telnetConfig({ maxLineBytes: 8 }), session.sessions, log.logger);
    await gateway.listen();
    const client = await openTelnet(telnetPort(gateway));
    try {
      client.socket.write(payload);
      await once(client.socket, "close");
      expect(client.output.value).toContain(expected);
    } finally {
      await gateway.close();
    }
  });

  it("支持禁用并让未认证连接在时限后退出", async () => {
    const disabledSession = sessionMocks();
    const log = loggerMocks();
    const disabled = new TelnetGateway(telnetConfig({ enabled: false }), disabledSession.sessions, log.logger);
    await disabled.listen();
    expect(disabled.connectionCount()).toBe(0);
    await disabled.close();

    const session = sessionMocks();
    session.values.isAuthenticated.mockReturnValue(false);
    const gateway = new TelnetGateway(telnetConfig({ loginTimeoutMs: 25 }), session.sessions, log.logger);
    await gateway.listen();
    const client = await openTelnet(telnetPort(gateway));
    try {
      await once(client.socket, "close");
      expect(client.output.value).toContain("登录等待超时");
    } finally {
      await gateway.close();
    }
  });

  it("关闭网关前等待会话断线持久化完成", async () => {
    const session = sessionMocks();
    const disconnect = deferred();
    session.values.onDisconnect.mockImplementation(() => disconnect.promise);
    const log = loggerMocks();
    const gateway = new TelnetGateway(telnetConfig(), session.sessions, log.logger);
    await gateway.listen();
    const client = await openTelnet(telnetPort(gateway));
    let closing: Promise<void> | undefined;
    try {
      await closeSocket(client.socket);
      await vi.waitFor(() => expect(session.values.onDisconnect).toHaveBeenCalledOnce());

      let settled = false;
      closing = gateway.close().then(() => { settled = true; });
      await Promise.resolve();
      expect(settled).toBe(false);

      disconnect.resolve();
      await closing;
      expect(settled).toBe(true);
    } finally {
      disconnect.resolve();
      if (!client.socket.destroyed) client.socket.destroy();
      await closing;
      await gateway.close();
    }
  });
});

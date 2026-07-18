import WebSocket from "ws";
import type { ServerMessage } from "../../packages/access-protocol/src/index.js";

const host = process.env.E2E_HOST ?? "127.0.0.1";
const port = Number(process.env.E2E_PORT ?? 3001);
const url = `ws://${host}:${port}/game`;

interface Waiter {
  predicate(message: ServerMessage): boolean;
  resolve(message: ServerMessage): void;
  reject(error: Error): void;
  timer: NodeJS.Timeout;
}

class V2Client {
  private readonly messages: ServerMessage[] = [];
  private readonly waiters: Waiter[] = [];

  private constructor(readonly socket: WebSocket) {
    socket.on("message", data => {
      const message = JSON.parse(data.toString()) as ServerMessage;
      const index = this.waiters.findIndex(waiter => waiter.predicate(message));
      if (index >= 0) {
        const waiter = this.waiters.splice(index, 1)[0]!;
        clearTimeout(waiter.timer);
        waiter.resolve(message);
      } else {
        this.messages.push(message);
      }
    });
  }

  static async connect(): Promise<V2Client> {
    const socket = new WebSocket(url);
    const client = new V2Client(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once("open", resolve);
      socket.once("error", reject);
    });
    await client.wait(message => message.type === "hello");
    socket.send(JSON.stringify({
      type: "hello",
      protocolVersion: 2,
      client: "protocol-v2-e2e",
    }));
    const hello = await client.wait(message => message.type === "hello" && message.protocolVersion === 2);
    if (hello.type !== "hello" || hello.minimumVersion !== 1 || hello.maximumVersion !== 2) {
      throw new Error("v2 negotiation did not preserve the v1-v2 compatibility range");
    }
    await client.wait(message => message.type === "auth_required");
    return client;
  }

  command(command: string, id: string): void {
    this.socket.send(JSON.stringify({
      type: "command",
      protocolVersion: 2,
      requestId: id,
      command,
    }));
  }

  resume(token: string, id: string): void {
    this.socket.send(JSON.stringify({
      type: "resume",
      protocolVersion: 2,
      requestId: id,
      sessionToken: token,
      deviceName: "E2E 浏览器",
    }));
  }

  wait(predicate: (message: ServerMessage) => boolean, timeoutMs = 8_000): Promise<ServerMessage> {
    const existing = this.messages.findIndex(predicate);
    if (existing >= 0) return Promise.resolve(this.messages.splice(existing, 1)[0]!);
    return new Promise((resolve, reject) => {
      const waiter = {} as Waiter;
      waiter.predicate = predicate;
      waiter.resolve = resolve;
      waiter.reject = reject;
      waiter.timer = setTimeout(() => {
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) this.waiters.splice(index, 1);
        reject(new Error("timed out waiting for Access Protocol v2 message"));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  close(): void {
    for (const waiter of this.waiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error("client closed"));
    }
    this.socket.close();
  }
}

function messageFor(type: ServerMessage["type"], requestId?: string) {
  return (message: ServerMessage): boolean =>
    message.type === type &&
    (requestId === undefined || ("requestId" in message && message.requestId === requestId));
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const suffix = Date.now().toString(36).slice(-7);
const account = `v2_${suffix}`;
const receiverAccount = `v2r_${suffix}`;
const first = await V2Client.connect();

const registerId = `v2:register:${suffix}`;
first.command(`register ${account} 协议修士${suffix.slice(-3)}`, registerId);
await first.wait(messageFor("command_started", registerId));
const registered = await first.wait(messageFor("registration_succeeded", registerId));
assert(registered.type === "registration_succeeded", "registration event missing");
const recovery = await first.wait(messageFor("recovery_secret", registerId));
assert(recovery.type === "recovery_secret" && recovery.recoverySecret.length >= 16, "one-time recovery secret missing");
const authenticated = await first.wait(messageFor("auth_succeeded", registerId));
assert(authenticated.type === "auth_succeeded", "structured authentication event missing");
const originalToken = authenticated.session.sessionToken;
console.log("PASS v2 structured registration and authentication");

const statusId = `v2:status:${suffix}`;
first.command("status", statusId);
await first.wait(messageFor("command_started", statusId));
const status = await first.wait(messageFor("command_result", statusId));
assert(
  status.type === "command_result" &&
  status.protocolVersion === 2 &&
  status.requestId === statusId &&
  status.result.view === "character",
  "v2 command result was not correlated or structured",
);
console.log("PASS v2 request correlation and structured result");

first.close();
const resumedClient = await V2Client.connect();
const resumeId = `v2:resume:${suffix}`;
resumedClient.resume(originalToken, resumeId);
const resumed = await resumedClient.wait(messageFor("session_resumed", resumeId));
assert(resumed.type === "session_resumed", "session resume event missing");
assert(resumed.session.sessionToken !== originalToken, "session token did not rotate");
const rotatedToken = resumed.session.sessionToken;
console.log("PASS v2 session rotation");

const replay = await V2Client.connect();
const replayId = `v2:replay:${suffix}`;
replay.resume(originalToken, replayId);
const replayFailure = await replay.wait(messageFor("auth_failed", replayId));
assert(replayFailure.type === "auth_failed" && replayFailure.code === "SESSION_INVALID", "rotated token replay was accepted");
replay.close();
console.log("PASS v2 rotated token replay rejection");

const sessionsId = `v2:sessions:${suffix}`;
resumedClient.command("sessions list", sessionsId);
const sessions = await resumedClient.wait(messageFor("command_result", sessionsId));
assert(
  sessions.type === "command_result" &&
  sessions.protocolVersion === 2 &&
  sessions.result.view === "sessions" &&
  Array.isArray((sessions.result.data as { sessions?: unknown[] }).sessions),
  "session inventory was not available",
);
console.log("PASS v2 session inventory");

const receiver = await V2Client.connect();
const receiverRegisterId = `v2:receiver:${suffix}`;
receiver.command(`register ${receiverAccount} 接收修士${suffix.slice(-3)}`, receiverRegisterId);
await receiver.wait(messageFor("auth_succeeded", receiverRegisterId));
const chatId = `v2:chat:${suffix}`;
resumedClient.command("chat world 协议事件验证", chatId);
await resumedClient.wait(messageFor("command_result", chatId));
const event = await receiver.wait(message => message.type === "event" && message.protocolVersion === 2);
assert(
  event.type === "event" &&
  event.protocolVersion === 2 &&
  event.eventId.length > 0 &&
  event.eventType === "chat" &&
  event.channel === "world" &&
  event.occurredAt.length > 0 &&
  event.fallback.includes("协议事件验证"),
  "structured chat event metadata was incomplete",
);
console.log("PASS v2 stable event metadata");

const logoutId = `v2:logout:${suffix}`;
resumedClient.command("quit", logoutId);
await resumedClient.wait(messageFor("command_result", logoutId));
await resumedClient.wait(message => message.type === "session_revoked" && message.reason === "LOGOUT");
const afterLogout = await V2Client.connect();
const revokedId = `v2:revoked:${suffix}`;
afterLogout.resume(rotatedToken, revokedId);
const revoked = await afterLogout.wait(messageFor("auth_failed", revokedId));
assert(revoked.type === "auth_failed" && revoked.code === "SESSION_INVALID", "logged-out token remained valid");
console.log("PASS v2 logout revocation");

receiver.close();
resumedClient.close();
afterLogout.close();
console.log("ACCESS_PROTOCOL_V2_E2E_OK");

import assert from "node:assert/strict";
import WebSocket from "ws";

const url = process.env.SOAK_WS_URL ?? "ws://127.0.0.1:3001/game";
const operationsUrl = process.env.SOAK_OPS_URL ?? "http://127.0.0.1:3002";
const durationSeconds = Number(process.env.SOAK_DURATION_SECONDS ?? 72 * 60 * 60);
const clientCount = Number(process.env.SOAK_CLIENTS ?? 10);
const tickMs = Number(process.env.SOAK_TICK_MS ?? 5_000);
const commandIntervalMs = Number(process.env.SOAK_COMMAND_INTERVAL_MS ?? 30_000);
const runId = Date.now().toString(36).slice(-7);

assert.ok(Number.isSafeInteger(durationSeconds) && durationSeconds >= 5);
assert.ok(Number.isSafeInteger(clientCount) && clientCount >= 1 && clientCount <= 100);

class SoakClient {
  private socket: WebSocket | undefined;
  private secret = "";
  private authenticated = false;
  private stopping = false;
  private initialResolve: (() => void) | undefined;
  private initialReject: ((error: Error) => void) | undefined;
  readonly account: string;
  readonly name: string;
  reconnects = 0;
  commands = 0;
  messages = 0;
  errors = 0;

  constructor(readonly index: number) {
    this.account = `soak_${runId}_${index}`;
    this.name = `稳态修士${index}`;
  }

  start(): Promise<void> {
    const initial = new Promise<void>((resolve, reject) => {
      this.initialResolve = resolve;
      this.initialReject = reject;
    });
    this.connect();
    const timeout = setTimeout(() => this.initialReject?.(new Error(`${this.account} authentication timeout`)), 20_000);
    return initial.finally(() => clearTimeout(timeout));
  }

  tick(sendCommand: boolean): void {
    if (this.socket?.readyState !== WebSocket.OPEN || !this.authenticated) return;
    this.socket.send(JSON.stringify({ type: "ping", protocolVersion: 1, timestamp: Date.now() }));
    if (sendCommand) {
      this.socket.send(JSON.stringify({ type: "command", protocolVersion: 1, command: "status" }));
      this.commands += 1;
    }
  }

  stop(): void {
    this.stopping = true;
    this.socket?.close();
  }

  private connect(): void {
    const socket = new WebSocket(url, { perMessageDeflate: false });
    this.socket = socket;
    this.authenticated = false;
    socket.once("open", () => {
      const command = this.secret
        ? `login ${this.account} ${this.secret}`
        : `register ${this.account} ${this.name}`;
      socket.send(JSON.stringify({ type: "command", protocolVersion: 1, command }));
    });
    socket.on("message", data => {
      this.messages += 1;
      const message = JSON.parse(data.toString()) as {
        type: string;
        text?: string;
        code?: string;
        result?: { type: string; lines: string[] };
      };
      if (message.type === "text" && message.text) {
        this.secret ||= message.text.match(/恢复密钥：([^\r\n]+)/u)?.[1] ?? "";
        if (/已自动登录|欢迎回来/u.test(message.text)) {
          this.authenticated = true;
          this.initialResolve?.();
          this.initialResolve = undefined;
          this.initialReject = undefined;
        }
      }
      if (message.type === "protocol_error" || message.result?.type === "error") this.errors += 1;
    });
    socket.once("error", () => { this.errors += 1; });
    socket.once("close", () => {
      this.authenticated = false;
      if (!this.stopping) {
        this.reconnects += 1;
        setTimeout(() => this.connect(), Math.min(5_000, 250 * this.reconnects)).unref();
      }
    });
  }
}

async function residentMemory(): Promise<number> {
  const metrics = await fetch(`${operationsUrl}/metrics`).then(response => {
    if (!response.ok) throw new Error(`metrics returned ${response.status}`);
    return response.text();
  });
  return Number(metrics.match(/process_resident_memory_bytes (\d+)/u)?.[1] ?? 0);
}

const clients = Array.from({ length: clientCount }, (_, index) => new SoakClient(index));
await Promise.all(clients.map(client => client.start()));
const memoryStart = await residentMemory();
const startedAt = Date.now();
let nextCommandAt = startedAt;
let readinessFailures = 0;

while (Date.now() - startedAt < durationSeconds * 1_000) {
  const sendCommand = Date.now() >= nextCommandAt;
  if (sendCommand) nextCommandAt = Date.now() + commandIntervalMs;
  for (const client of clients) client.tick(sendCommand);
  try {
    const ready = await fetch(`${operationsUrl}/readyz`);
    if (!ready.ok) readinessFailures += 1;
  } catch {
    readinessFailures += 1;
  }
  await new Promise(resolve => setTimeout(resolve, Math.min(tickMs, durationSeconds * 1_000 - (Date.now() - startedAt))));
}

const memoryEnd = await residentMemory();
for (const client of clients) client.stop();
await new Promise(resolve => setTimeout(resolve, 300));
const errors = clients.reduce((total, client) => total + client.errors, 0);
assert.equal(readinessFailures, 0, "readiness failed during soak run");
assert.equal(errors, 0, "client protocol errors occurred during soak run");
console.log(JSON.stringify({
  status: "SOAK_OK",
  requestedDurationSeconds: durationSeconds,
  actualDurationSeconds: Number(((Date.now() - startedAt) / 1_000).toFixed(3)),
  clients: clientCount,
  commands: clients.reduce((total, client) => total + client.commands, 0),
  messages: clients.reduce((total, client) => total + client.messages, 0),
  reconnects: clients.reduce((total, client) => total + client.reconnects, 0),
  readinessFailures,
  memoryStart,
  memoryEnd,
  memoryDelta: memoryEnd - memoryStart,
}));

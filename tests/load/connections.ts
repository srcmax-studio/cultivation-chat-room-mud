import assert from "node:assert/strict";
import WebSocket from "ws";

const url = process.env.LOAD_WS_URL ?? "ws://127.0.0.1:3001/game";
const operationsUrl = process.env.LOAD_OPS_URL ?? "http://127.0.0.1:3002";
const connectionCount = Number(process.env.LOAD_CONNECTIONS ?? 100);
const timeoutMs = Number(process.env.LOAD_CONNECT_TIMEOUT_MS ?? 10_000);
const holdMs = Number(process.env.LOAD_HOLD_MS ?? 1_000);

assert.ok(Number.isSafeInteger(connectionCount) && connectionCount >= 1 && connectionCount <= 10_000);

interface ConnectedClient {
  socket: WebSocket;
  latencyMs: number;
}

function connect(index: number): Promise<ConnectedClient> {
  return new Promise((resolve, reject) => {
    const startedAt = performance.now();
    const socket = new WebSocket(url, { perMessageDeflate: false });
    const timeout = setTimeout(() => {
      socket.terminate();
      reject(new Error(`connection ${index} timed out`));
    }, timeoutMs);
    let openedAt = 0;
    socket.once("open", () => {
      openedAt = performance.now();
      socket.send(JSON.stringify({ type: "ping", protocolVersion: 1, timestamp: index }));
    });
    socket.on("message", data => {
      const message = JSON.parse(data.toString()) as { type: string; timestamp?: number };
      if (message.type !== "pong" || message.timestamp !== index) return;
      clearTimeout(timeout);
      resolve({ socket, latencyMs: openedAt - startedAt });
    });
    socket.once("error", error => {
      clearTimeout(timeout);
      reject(error);
    });
  });
}

const startedAt = performance.now();
const results = await Promise.allSettled(Array.from({ length: connectionCount }, (_, index) => connect(index)));
const clients = results
  .filter((result): result is PromiseFulfilledResult<ConnectedClient> => result.status === "fulfilled")
  .map(result => result.value);
const failures = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
if (failures.length) console.error(failures.slice(0, 5).map(result => String(result.reason)).join("\n"));
assert.equal(clients.length, connectionCount, `${failures.length} load connections failed`);

await new Promise(resolve => setTimeout(resolve, holdMs));
const metrics = await fetch(`${operationsUrl}/metrics`).then(response => response.text());
const reported = Number(metrics.match(/mud_gateway_connections\{gateway="websocket"\} (\d+)/u)?.[1] ?? -1);
assert.ok(reported >= connectionCount, `metrics reported ${reported}, expected at least ${connectionCount}`);

const latencies = clients.map(client => client.latencyMs).sort((left, right) => left - right);
const percentile = (value: number) => latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * value))]!;
await Promise.all(clients.map(client => new Promise<void>(resolve => {
  client.socket.once("close", () => resolve());
  client.socket.close();
  setTimeout(() => { client.socket.terminate(); resolve(); }, 1_000).unref();
})));

console.log(JSON.stringify({
  status: "LOAD_OK",
  connections: clients.length,
  elapsedMs: Math.round(performance.now() - startedAt),
  connectP50Ms: Math.round(percentile(0.5)),
  connectP95Ms: Math.round(percentile(0.95)),
  connectMaxMs: Math.round(latencies.at(-1) ?? 0),
}));

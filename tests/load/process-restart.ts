import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { registration, WebSocketTestClient } from "../e2e/AccessTestClients.js";

const execute = promisify(execFile);
const container = process.env.RESTART_APP_CONTAINER;
const host = process.env.RESTART_WS_HOST ?? "127.0.0.1";
const port = Number(process.env.RESTART_WS_PORT ?? 3001);
const operationsUrl = process.env.RESTART_OPS_URL ?? "http://127.0.0.1:3002";
const suffix = Date.now().toString().slice(-8);
assert.ok(container, "RESTART_APP_CONTAINER must name the disposable application container");

async function waitReady(): Promise<void> {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${operationsUrl}/readyz`, { signal: AbortSignal.timeout(3_000) });
      if (response.ok) return;
    } catch {
      // The port is expected to disappear while the container restarts.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("application did not become ready after restart");
}

const account = `restart_${suffix}`;
const name = `重启修士${suffix.slice(-4)}`;
const before = new WebSocketTestClient(host, port);
await before.connect();
const registered = await before.command(`register ${account} ${name}`);
const identity = registration(registered);
assert.match(await before.command("practice basic_breathing"), /基础纳息法/u);
assert.match(await before.command("retreat start"), /已开始闭关/u);
assert.match(await before.command("retreat status"), /闭关中/u);
await before.close();

await execute("docker", ["restart", container]);
await waitReady();

const after = new WebSocketTestClient(host, port);
await after.connect();
assert.match(await after.command(`login ${account} ${identity.secret}`), new RegExp(name, "u"));
assert.match(await after.command("retreat status"), /闭关中/u);
assert.match(await after.command("status"), /世俗货币[\s\S]*灵感/u);
assert.match(await after.command("retreat stop"), /结束闭关/u);
await after.close();

console.log(JSON.stringify({
  status: "PROCESS_RESTART_OK",
  container,
  account,
  persistedState: "retreat_active",
}));

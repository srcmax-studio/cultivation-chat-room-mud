import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);
const container = process.env.FAULT_DB_CONTAINER;
const operationsUrl = process.env.FAULT_OPS_URL ?? "http://127.0.0.1:3002";
const timeoutMs = Number(process.env.FAULT_TIMEOUT_MS ?? 30_000);
assert.ok(container, "FAULT_DB_CONTAINER must name the disposable MariaDB container");

async function waitForStatus(expected: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${operationsUrl}/readyz`, { signal: AbortSignal.timeout(5_000) });
      if (response.status === expected) return;
    } catch {
      if (expected === 503) return;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`readiness did not reach HTTP ${expected}`);
}

await waitForStatus(200);
try {
  await execute("docker", ["pause", container]);
  await waitForStatus(503);
  console.log("PASS database interruption made readiness fail");
} finally {
  await execute("docker", ["unpause", container]).catch(() => undefined);
}
await waitForStatus(200);
console.log(JSON.stringify({ status: "FAULT_INJECTION_OK", container, recovered: true }));

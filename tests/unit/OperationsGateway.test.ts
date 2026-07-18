import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OperationsGateway } from "../../src/adapters/inbound/operations/OperationsGateway.js";
import type { AppLogger } from "../../src/infrastructure/logging/AppLogger.js";

const logger = {
  info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(),
} as unknown as AppLogger;

function address(gateway: OperationsGateway): string {
  const server = (gateway as unknown as { server: Server }).server;
  const port = (server.address() as AddressInfo).port;
  return `http://127.0.0.1:${port}`;
}

afterEach(() => {
  delete process.env.APP_VERSION;
  vi.clearAllMocks();
});

describe("OperationsGateway", () => {
  it("提供存活、就绪和 Prometheus 指标", async () => {
    let ready = true;
    let database = true;
    const gateway = new OperationsGateway(
      { host: "127.0.0.1", port: 0 },
      {
        isReady: () => ready,
        databaseReady: async () => database,
        connectionCounts: () => ({ websocket: 2, 'telnet"bad': 1 }),
        commandMetrics: () => ["mud_commands_total 7"],
        operationalMetrics: async () => ["mud_risk_signals_open 2"],
      },
      logger,
    );
    process.env.APP_VERSION = '1.0.0"dirty';
    await gateway.listen();
    const base = address(gateway);
    try {
      expect(await (await fetch(`${base}/livez`)).json()).toEqual({ status: "ok" });
      const readyResponse = await fetch(`${base}/readyz`);
      expect(readyResponse.status).toBe(200);
      expect(await readyResponse.json()).toMatchObject({ status: "ready", database: "up" });

      const metrics = await (await fetch(`${base}/metrics`)).text();
      expect(metrics).toContain('mud_app_info{version="1.0.0_dirty"} 1');
      expect(metrics).toContain('mud_gateway_connections{gateway="telnet_bad"} 1');
      expect(metrics).toContain("mud_connections 3");
      expect(metrics).toContain("mud_commands_total 7");
      expect(metrics).toContain("mud_risk_signals_open 2");

      ready = false;
      database = false;
      const unavailable = await fetch(`${base}/readyz`);
      expect(unavailable.status).toBe(503);
      expect(await unavailable.json()).toMatchObject({ status: "not_ready", database: "down" });
      expect((await fetch(`${base}/missing`)).status).toBe(404);
    } finally {
      await gateway.close();
    }
    await gateway.close();
  });

  it("尚未监听时可以安全关闭", async () => {
    const gateway = new OperationsGateway(
      { host: "127.0.0.1", port: 0 },
      {
        isReady: () => false,
        databaseReady: async () => false,
        connectionCounts: () => ({}),
        commandMetrics: () => [],
        operationalMetrics: async () => [],
      },
      logger,
    );
    await expect(gateway.close()).resolves.toBeUndefined();
  });
});

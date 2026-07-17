import { describe, expect, it, vi } from "vitest";
import type { AccessGateway } from "../../src/application/ports/AccessGateway.js";
import { GatewayHost } from "../../src/bootstrap/GatewayHost.js";

function gateway(name: string, events: string[], count = 0): AccessGateway {
  return {
    name,
    connectionCount: () => count,
    listen: vi.fn(async () => { events.push(`listen:${name}`); }),
    close: vi.fn(async () => { events.push(`close:${name}`); }),
  };
}

describe("GatewayHost", () => {
  it("顺序启动、汇总连接数并逆序关闭", async () => {
    const events: string[] = [];
    const first = gateway("websocket", events, 3);
    const second = gateway("telnet", events, 2);
    const host = new GatewayHost([first, second]);

    await host.listen();
    expect(host.connectionCounts()).toEqual({ websocket: 3, telnet: 2 });
    await host.close();
    expect(events).toEqual([
      "listen:websocket",
      "listen:telnet",
      "close:telnet",
      "close:websocket",
    ]);
    await host.close();
    expect(first.close).toHaveBeenCalledTimes(1);
  });

  it("启动失败时关闭已经启动的网关并保留原始错误", async () => {
    const events: string[] = [];
    const first = gateway("first", events);
    const failure = new Error("listen failed");
    const second = gateway("second", events);
    vi.mocked(second.listen).mockRejectedValueOnce(failure);
    const host = new GatewayHost([first, second]);

    await expect(host.listen()).rejects.toBe(failure);
    expect(first.close).toHaveBeenCalledOnce();
  });

  it("关闭失败时上报第一个错误且仍尝试关闭所有网关", async () => {
    const events: string[] = [];
    const first = gateway("first", events);
    const second = gateway("second", events);
    const failure = new Error("close failed");
    vi.mocked(second.close).mockRejectedValueOnce(failure);
    const host = new GatewayHost([first, second]);
    await host.listen();

    await expect(host.close()).rejects.toBe(failure);
    expect(first.close).toHaveBeenCalledOnce();
  });
});

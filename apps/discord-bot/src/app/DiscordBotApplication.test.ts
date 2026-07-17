import { describe, expect, it, vi } from "vitest";
import type {
  DiscordClientPort,
  DiscordCommandRegistrarPort,
  DiscordInteraction,
  DiscordInteractionHandlerPort,
} from "../discord/DiscordPorts.js";
import { silentLogger } from "../test/fakes.js";
import { DiscordBotApplication } from "./DiscordBotApplication.js";
import type { HealthServerPort } from "./HealthServer.js";

function fixtures(registerError?: Error) {
  let delivery: ((interaction: DiscordInteraction) => Promise<void>) | undefined;
  const client: DiscordClientPort & { login: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> } = {
    onInteraction: handler => { delivery = handler; },
    login: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn().mockResolvedValue(undefined),
  };
  const registrar: DiscordCommandRegistrarPort & { register: ReturnType<typeof vi.fn> } = {
    register: registerError
      ? vi.fn().mockRejectedValue(registerError)
      : vi.fn().mockResolvedValue(undefined),
  };
  const handler: DiscordInteractionHandlerPort & { handle: ReturnType<typeof vi.fn> } = {
    handle: vi.fn().mockResolvedValue(undefined),
  };
  const health = {
    listen: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    setReady: vi.fn<(ready: boolean) => void>(),
  } satisfies HealthServerPort;
  return { client, registrar, handler, health, delivery: () => delivery };
}

describe("DiscordBotApplication", () => {
  it("注册命令、连接 Client、发布就绪并优雅关闭", async () => {
    const f = fixtures();
    const app = new DiscordBotApplication(
      { botToken: "token", readyTimeoutMs: 5_000 },
      f.client,
      f.registrar,
      f.handler,
      f.health,
      silentLogger,
    );

    await app.start();
    expect(f.health.listen).toHaveBeenCalledBefore(f.registrar.register);
    expect(f.registrar.register).toHaveBeenCalledBefore(f.client.login);
    expect(f.client.login).toHaveBeenCalledWith("token", 5_000);
    expect(f.health.setReady).toHaveBeenLastCalledWith(true);
    expect(f.delivery()).toBeTypeOf("function");

    await app.stop();
    expect(f.health.setReady).toHaveBeenLastCalledWith(false);
    expect(f.client.destroy).toHaveBeenCalledOnce();
    expect(f.health.close).toHaveBeenCalledOnce();
  });

  it("启动失败时清理 Client 和健康端口", async () => {
    const f = fixtures(new Error("registration failed"));
    const app = new DiscordBotApplication(
      { botToken: "token", readyTimeoutMs: 5_000 },
      f.client,
      f.registrar,
      f.handler,
      f.health,
      silentLogger,
    );

    await expect(app.start()).rejects.toThrow("registration failed");
    expect(f.health.setReady).toHaveBeenCalledWith(false);
    expect(f.client.destroy).toHaveBeenCalledOnce();
    expect(f.health.close).toHaveBeenCalledOnce();
  });
});

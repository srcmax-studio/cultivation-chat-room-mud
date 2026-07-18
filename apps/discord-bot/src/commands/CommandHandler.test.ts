import { describe, expect, it, vi } from "vitest";
import { BackendError } from "../backend/GameBackendClient.js";
import { FakeInteraction, fakeBackend, silentLogger } from "../test/fakes.js";
import { DiscordCommandHandler } from "./CommandHandler.js";

const config = { commandsPerWindow: 8, rateLimitWindowMs: 10_000, maxQueuedPerUser: 3 };

describe("DiscordCommandHandler", () => {
  it("以临时响应执行绑定、解绑和固定游戏命令", async () => {
    const backend = fakeBackend();
    const handler = new DiscordCommandHandler(backend, config, silentLogger);
    const bind = new FakeInteraction("绑定", "100000000000000011", undefined, { 绑定码: "code1234" });
    const unbind = new FakeInteraction("解绑", "100000000000000012", undefined, {}, { 确认: true });
    const status = new FakeInteraction("状态", "100000000000000013");

    await handler.handle(bind);
    await handler.handle(unbind);
    await handler.handle(status);

    expect(bind.deferred).toBe(1);
    expect(bind.edits[0]).toContain("绑定成功");
    expect(backend.bind).toHaveBeenCalledWith(bind.userId, "CODE1234", `dc:${bind.id}`);
    expect(backend.unbind).toHaveBeenCalledWith(unbind.userId, `dc:${unbind.id}`);
    expect(backend.command).toHaveBeenCalledWith(status.userId, "status", `dc:${status.id}`);
    expect(status.edits[0]).toContain("一切正常");
  });

  it("映射排行榜并阻止身份命令从通用入口执行", async () => {
    const backend = fakeBackend();
    const handler = new DiscordCommandHandler(backend, config, silentLogger);
    const ranking = new FakeInteraction("排行榜", "100000000000000021", undefined, { 类别: "realm" });
    const login = new FakeInteraction("命令", "100000000000000022", undefined, { 内容: "login someone secret" });

    await handler.handle(ranking);
    await handler.handle(login);

    expect(backend.command).toHaveBeenCalledWith(ranking.userId, "leaderboard realm", `dc:${ranking.id}`);
    expect(login.edits[0]).toContain("不能执行注册、登录或恢复命令");
    expect(backend.command).toHaveBeenCalledTimes(1);
  });

  it("通过正式入口访问赛季，并通过通用入口访问队伍、团本、多人世界和持久邮件通知", async () => {
    const backend = fakeBackend();
    const handler = new DiscordCommandHandler(backend, config, silentLogger);
    const interactions = [
      new FakeInteraction("赛季", "100000000000000020", undefined, { 操作: "leaderboard", 赛季id: "v1_opening_season" }),
      new FakeInteraction("命令", "100000000000000023", undefined, { 内容: "party status" }),
      new FakeInteraction("命令", "100000000000000024", undefined, { 内容: "raid replay" }),
      new FakeInteraction("命令", "100000000000000025", undefined, { 内容: "mp list" }),
      new FakeInteraction("命令", "100000000000000026", undefined, { 内容: "mail" }),
    ];

    for (const interaction of interactions) await handler.handle(interaction);

    expect(backend.command.mock.calls.map(call => call[1])).toEqual([
      "season leaderboard v1_opening_season",
      "party status",
      "raid replay",
      "mp list",
      "mail",
    ]);
  });

  it("按用户限流并保持不同用户相互独立", async () => {
    const backend = fakeBackend();
    const handler = new DiscordCommandHandler(backend, {
      ...config,
      commandsPerWindow: 1,
    }, silentLogger, () => 1_000);
    const first = new FakeInteraction("状态", "100000000000000031", "200000000000000031");
    const limited = new FakeInteraction("背包", "100000000000000032", first.userId);
    const other = new FakeInteraction("背包", "100000000000000033", "200000000000000033");

    await handler.handle(first);
    await handler.handle(limited);
    await handler.handle(other);

    expect(limited.edits).toEqual(["操作过于频繁，请稍后再试。"]);
    expect(backend.command).toHaveBeenCalledTimes(2);
  });

  it("同一 Discord 用户的命令严格串行", async () => {
    const backend = fakeBackend();
    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    backend.command.mockImplementationOnce(async () => {
      await blocked;
      return {
        result: { type: "info", lines: ["first"] },
        messages: [],
        character: { id: "1", publicId: "P1", name: "角色" },
      };
    });
    const handler = new DiscordCommandHandler(backend, config, silentLogger);
    const first = new FakeInteraction("状态", "100000000000000041");
    const second = new FakeInteraction("背包", "100000000000000042");

    const firstTask = handler.handle(first);
    const secondTask = handler.handle(second);
    await vi.waitFor(() => expect(backend.command).toHaveBeenCalledTimes(1));
    expect(first.deferred).toBe(1);
    expect(second.deferred).toBe(1);
    release();
    await Promise.all([firstTask, secondTask]);
    expect(backend.command.mock.calls.map(call => call[1])).toEqual(["status", "inventory"]);
  });

  it("呈现后端权限错误且不暴露异常对象", async () => {
    const backend = fakeBackend();
    backend.command.mockRejectedValue(new BackendError("DISCORD_NOT_BOUND", "Discord 用户尚未绑定游戏角色。", 401));
    const handler = new DiscordCommandHandler(backend, config, silentLogger);
    const interaction = new FakeInteraction("状态");

    await handler.handle(interaction);

    expect(interaction.edits).toEqual(["Discord 用户尚未绑定游戏角色。（DISCORD_NOT_BOUND）"]);
    expect(silentLogger.warn).toHaveBeenCalled();
  });

  it("对长输出分片并转义 mention", async () => {
    const backend = fakeBackend();
    backend.command.mockResolvedValue({
      result: { type: "info", lines: [`@everyone ${"内容 ".repeat(800)}`] },
      messages: [],
      character: { id: "1", publicId: "P1", name: "角色" },
    });
    const handler = new DiscordCommandHandler(backend, config, silentLogger);
    const interaction = new FakeInteraction("状态");

    await handler.handle(interaction);

    expect(interaction.followUps.length).toBeGreaterThan(0);
    expect([...interaction.edits, ...interaction.followUps].every(value => !value.includes("@"))).toBe(true);
  });
});

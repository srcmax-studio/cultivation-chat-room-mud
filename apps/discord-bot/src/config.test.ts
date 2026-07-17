import { describe, expect, it } from "vitest";
import { loadDiscordBotConfig } from "./config.js";

const valid = {
  DISCORD_BOT_TOKEN: "valid.discord.bot.token.value",
  DISCORD_APPLICATION_ID: "123456789012345678",
  DISCORD_GUILD_ID: "223456789012345678",
  INTERNAL_SERVICE_TOKEN: "service-token-at-least-sixteen",
  GAME_INTERNAL_API_URL: "https://game.example.test/internal/",
};

describe("loadDiscordBotConfig", () => {
  it("加载并规范化完整配置", () => {
    expect(loadDiscordBotConfig(valid)).toMatchObject({
      applicationId: "123456789012345678",
      guildId: "223456789012345678",
      internalApiUrl: "https://game.example.test/internal",
      healthPort: 3004,
      requestRetries: 2,
    });
  });

  it("拒绝缺失凭据和无效 Discord ID", () => {
    expect(() => loadDiscordBotConfig({ ...valid, DISCORD_BOT_TOKEN: "" })).toThrow("DISCORD_BOT_TOKEN");
    expect(() => loadDiscordBotConfig({ ...valid, DISCORD_APPLICATION_ID: "not-an-id" })).toThrow("Discord ID");
    expect(() => loadDiscordBotConfig({ ...valid, INTERNAL_SERVICE_TOKEN: "short" })).toThrow("至少需要 16");
  });

  it("拒绝带凭据的 API URL 和越界配置", () => {
    expect(() => loadDiscordBotConfig({
      ...valid,
      GAME_INTERNAL_API_URL: "https://user:pass@example.test",
    })).toThrow("不含用户凭据");
    expect(() => loadDiscordBotConfig({ ...valid, DISCORD_REQUEST_RETRIES: "9" })).toThrow("0 到 5");
  });
});

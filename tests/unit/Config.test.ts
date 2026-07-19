import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../src/bootstrap/config.js";

const keys = [
  "NODE_ENV", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD",
  "DB_LOGGING", "DB_CONNECT_ATTEMPTS", "DB_CONNECT_RETRY_MS", "DB_CONNECT_TIMEOUT_MS",
  "GAME_TIME_ZONE",
      "CONTENT_DIR", "WS_HOST", "WS_PORT", "WS_PATH", "WS_ALLOWED_ORIGINS",
      "WS_REQUIRE_ORIGIN",
  "WS_TRUSTED_PROXIES",
  "WS_MAX_MESSAGE_BYTES", "WS_MAX_COMMAND_BYTES", "WS_COMMANDS_PER_WINDOW",
  "WS_RATE_LIMIT_WINDOW_MS", "WS_IDLE_TIMEOUT_MS", "WS_LOGIN_TIMEOUT_MS",
  "WS_MAX_CONNECTIONS", "WS_MAX_CONNECTIONS_PER_IP", "WS_MAX_PENDING_OUTPUT_BYTES",
  "TELNET_ENABLED", "TELNET_HOST", "TELNET_PORT", "TELNET_ANSI", "TELNET_MAX_LINE_BYTES",
  "TELNET_COMMANDS_PER_WINDOW", "TELNET_RATE_LIMIT_WINDOW_MS", "TELNET_IDLE_TIMEOUT_MS",
  "TELNET_LOGIN_TIMEOUT_MS", "TELNET_MAX_CONNECTIONS", "TELNET_MAX_CONNECTIONS_PER_IP",
  "TELNET_MAX_PENDING_OUTPUT_BYTES", "API_ENABLED", "API_HOST", "API_PORT",
  "API_ALLOWED_ORIGINS", "API_TRUSTED_PROXIES", "API_MAX_BODY_BYTES", "INTERNAL_SERVICE_TOKEN",
  "ADMIN_BOOTSTRAP_USERNAME", "ADMIN_BOOTSTRAP_PASSWORD", "ADMIN_SESSION_HOURS",
  "AUTH_ATTEMPTS_PER_WINDOW", "AUTH_RATE_LIMIT_WINDOW_MS", "REGISTRATIONS_PER_IP_PER_DAY",
  "PLAYER_SESSION_DAYS", "RISK_HASH_SALT",
  "OPS_HOST", "OPS_PORT", "GAME_SERVER_ID", "CONTENT_STAGING_DATABASE",
  "OPERATIONS_SCHEDULER_INTERVAL_MS",
] as const;
const original = new Map(keys.map(key => [key, process.env[key]]));

beforeEach(() => {
  for (const key of keys) delete process.env[key];
});

afterEach(() => {
  for (const key of keys) {
    const value = original.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("loadConfig", () => {
  it("提供仅监听本机的安全默认值", () => {
    const config = loadConfig();
    expect(config.environment).toBe("development");
    expect(config.contentDirectory).toBe(resolve("content"));
    expect(config.database.connectTimeoutMs).toBe(5_000);
    expect(config.websocket).toMatchObject({ host: "127.0.0.1", port: 3001, path: "/game" });
    expect(config.telnet).toMatchObject({ enabled: true, host: "127.0.0.1", ansi: false });
    expect(config.api.enabled).toBe(true);
  });

  it("解析完整环境变量和列表", () => {
    Object.assign(process.env, {
      NODE_ENV: "test", DB_HOST: "db", DB_PORT: "3307", DB_NAME: "mud", DB_USER: "runner",
      DB_PASSWORD: "secret", DB_LOGGING: "true", DB_CONNECT_ATTEMPTS: "4", DB_CONNECT_RETRY_MS: "100",
      DB_CONNECT_TIMEOUT_MS: "4500",
      GAME_TIME_ZONE: "UTC", CONTENT_DIR: "fixtures/content", WS_HOST: "0.0.0.0", WS_PORT: "4101",
      WS_PATH: "/socket", WS_ALLOWED_ORIGINS: "https://one.example, https://two.example",
      WS_TRUSTED_PROXIES: "10.0.0.1, 172.16.0.0/12",
      TELNET_ENABLED: "false", TELNET_ANSI: "true", API_ENABLED: "false",
      API_ALLOWED_ORIGINS: "https://admin.example", INTERNAL_SERVICE_TOKEN: "service-token",
      API_TRUSTED_PROXIES: "10.1.0.0/16",
      ADMIN_SESSION_HOURS: "6", RISK_HASH_SALT: "integration-risk-hash-salt",
      OPS_PORT: "4102", GAME_SERVER_ID: "realm-2", CONTENT_STAGING_DATABASE: "mud_stage",
      OPERATIONS_SCHEDULER_INTERVAL_MS: "2500",
    });
    const config = loadConfig();
    expect(config.database).toMatchObject({
      host: "db",
      port: 3307,
      logging: true,
      connectAttempts: 4,
      connectTimeoutMs: 4_500,
    });
    expect(config.websocket.allowedOrigins).toEqual(["https://one.example", "https://two.example"]);
    expect(config.websocket.trustedProxies).toEqual(["10.0.0.1", "172.16.0.0/12"]);
    expect(config.telnet).toMatchObject({ enabled: false, ansi: true });
    expect(config.api).toMatchObject({
      enabled: false,
      serviceToken: "service-token",
      trustedProxies: ["10.1.0.0/16"],
      adminSessionHours: 6,
    });
    expect(config.security.riskHashSalt).toBe("integration-risk-hash-salt");
    expect(config.operations).toMatchObject({
      port: 4102,
      serverId: "realm-2",
      stagingDatabase: "mud_stage",
      schedulerIntervalMs: 2500,
    });
  });

  it.each([
    ["NODE_ENV", "preview", /NODE_ENV/u],
    ["DB_PORT", "0", /DB_PORT/u],
    ["DB_PORT", "3.5", /DB_PORT/u],
    ["DB_CONNECT_RETRY_MS", "99", /DB_CONNECT_RETRY_MS/u],
    ["DB_CONNECT_TIMEOUT_MS", "99", /DB_CONNECT_TIMEOUT_MS/u],
    ["TELNET_ENABLED", "yes", /TELNET_ENABLED/u],
    ["GAME_TIME_ZONE", "Mars/Olympus", /GAME_TIME_ZONE/u],
    ["WS_PATH", "game", /WS_PATH/u],
    ["WS_PATH", "/game?token=x", /WS_PATH/u],
  ])("拒绝无效配置 %s=%s", (key, value, expected) => {
    process.env[key] = value;
    expect(() => loadConfig()).toThrow(expected);
  });

  it("生产环境要求数据库密码、精确 WebSocket Origin 和显式风险哈希盐", () => {
    process.env.NODE_ENV = "production";
    expect(() => loadConfig()).toThrow(/DB_PASSWORD/u);
    process.env.DB_PASSWORD = "configured";
    expect(() => loadConfig()).toThrow(/WS_ALLOWED_ORIGINS/u);
    process.env.WS_ALLOWED_ORIGINS = "https://game.example";
    expect(() => loadConfig()).toThrow(/RISK_HASH_SALT/u);
    process.env.RISK_HASH_SALT = "too-short";
    expect(() => loadConfig()).toThrow(/RISK_HASH_SALT/u);
    process.env.RISK_HASH_SALT = "production-risk-hash-salt";
    expect(loadConfig().environment).toBe("production");
  });

  it.each(["*", "wss://game.example", "https://game.example/path"])(
    "拒绝非精确 HTTP Origin %s",
    origin => {
      process.env.WS_ALLOWED_ORIGINS = origin;
      expect(() => loadConfig()).toThrow(/WS_ALLOWED_ORIGINS/u);
    },
  );
});

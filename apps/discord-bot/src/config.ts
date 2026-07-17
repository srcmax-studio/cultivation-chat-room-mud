export interface DiscordBotConfig {
  botToken: string;
  applicationId: string;
  guildId?: string;
  internalApiUrl: string;
  serviceToken: string;
  healthHost: string;
  healthPort: number;
  requestTimeoutMs: number;
  requestRetries: number;
  commandsPerWindow: number;
  rateLimitWindowMs: number;
  maxQueuedPerUser: number;
  readyTimeoutMs: number;
}

type Environment = Readonly<Record<string, string | undefined>>;

function required(environment: Environment, name: string): string {
  const value = environment[name]?.trim();
  if (!value) throw new Error(`${name} 必须配置。`);
  return value;
}

function integer(
  environment: Environment,
  name: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const raw = environment[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} 必须是 ${minimum} 到 ${maximum} 之间的整数。`);
  }
  return value;
}

function snowflake(environment: Environment, name: string, optional = false): string | undefined {
  const value = environment[name]?.trim();
  if (!value && optional) return undefined;
  if (!value || !/^\d{5,32}$/u.test(value)) throw new Error(`${name} 必须是有效的 Discord ID。`);
  return value;
}

function internalApiUrl(environment: Environment): string {
  const raw = environment.GAME_INTERNAL_API_URL?.trim() || "http://127.0.0.1:3003";
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("GAME_INTERNAL_API_URL 必须是有效的 HTTP(S) URL。");
  }
  if (!/^https?:$/u.test(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error("GAME_INTERNAL_API_URL 必须是不含用户凭据的 HTTP(S) URL。");
  }
  parsed.hash = "";
  parsed.search = "";
  return parsed.toString().replace(/\/$/u, "");
}

export function loadDiscordBotConfig(environment: Environment = process.env): DiscordBotConfig {
  const botToken = required(environment, "DISCORD_BOT_TOKEN");
  if (/\s/u.test(botToken) || botToken.length < 20) {
    throw new Error("DISCORD_BOT_TOKEN 格式无效。");
  }
  const serviceToken = required(environment, "INTERNAL_SERVICE_TOKEN");
  if (serviceToken.length < 16) throw new Error("INTERNAL_SERVICE_TOKEN 至少需要 16 个字符。");

  return {
    botToken,
    applicationId: snowflake(environment, "DISCORD_APPLICATION_ID")!,
    guildId: snowflake(environment, "DISCORD_GUILD_ID", true),
    internalApiUrl: internalApiUrl(environment),
    serviceToken,
    healthHost: environment.DISCORD_HEALTH_HOST?.trim() || "127.0.0.1",
    healthPort: integer(environment, "DISCORD_HEALTH_PORT", 3004, 1, 65_535),
    requestTimeoutMs: integer(environment, "DISCORD_REQUEST_TIMEOUT_MS", 8_000, 500, 60_000),
    requestRetries: integer(environment, "DISCORD_REQUEST_RETRIES", 2, 0, 5),
    commandsPerWindow: integer(environment, "DISCORD_COMMANDS_PER_WINDOW", 8, 1, 100),
    rateLimitWindowMs: integer(environment, "DISCORD_RATE_LIMIT_WINDOW_MS", 10_000, 1_000, 3_600_000),
    maxQueuedPerUser: integer(environment, "DISCORD_MAX_QUEUED_PER_USER", 3, 1, 20),
    readyTimeoutMs: integer(environment, "DISCORD_READY_TIMEOUT_MS", 30_000, 1_000, 120_000),
  };
}

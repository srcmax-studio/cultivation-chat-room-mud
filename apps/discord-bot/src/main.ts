import "dotenv/config";
import { DiscordBotApplication } from "./app/DiscordBotApplication.js";
import { HealthServer } from "./app/HealthServer.js";
import { GameBackendClient } from "./backend/GameBackendClient.js";
import { DiscordCommandHandler } from "./commands/CommandHandler.js";
import { loadDiscordBotConfig } from "./config.js";
import { DiscordClientAdapter } from "./discord/DiscordClientAdapter.js";
import { DiscordCommandRegistrar } from "./discord/DiscordCommandRegistrar.js";
import { JsonBotLogger } from "./logging.js";

const config = loadDiscordBotConfig();
const logger = new JsonBotLogger();
const backend = new GameBackendClient(config);
const client = new DiscordClientAdapter(logger);
const application = new DiscordBotApplication(
  config,
  client,
  new DiscordCommandRegistrar(config, logger),
  new DiscordCommandHandler(backend, config, logger),
  new HealthServer(config.healthHost, config.healthPort),
  logger,
);

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  logger.info("discord_bot_shutdown", { signal });
  try {
    await application.stop();
    process.exitCode = 0;
  } catch (error) {
    logger.error("discord_bot_shutdown_failed", error, { signal });
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

try {
  await application.start();
} catch (error) {
  logger.error("discord_bot_start_failed", error);
  process.exitCode = 1;
}

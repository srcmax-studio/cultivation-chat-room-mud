import type { DiscordBotConfig } from "../config.js";
import type {
  DiscordClientPort,
  DiscordCommandRegistrarPort,
  DiscordInteractionHandlerPort,
} from "../discord/DiscordPorts.js";
import type { BotLogger } from "../logging.js";
import type { HealthServerPort } from "./HealthServer.js";

export class DiscordBotApplication {
  private started = false;

  constructor(
    private readonly config: Pick<DiscordBotConfig, "botToken" | "readyTimeoutMs">,
    private readonly client: DiscordClientPort,
    private readonly registrar: DiscordCommandRegistrarPort,
    private readonly handler: DiscordInteractionHandlerPort,
    private readonly health: HealthServerPort,
    private readonly logger: BotLogger,
  ) {}

  async start(): Promise<void> {
    if (this.started) return;
    await this.health.listen();
    try {
      await this.registrar.register();
      this.client.onInteraction(interaction => this.handler.handle(interaction));
      await this.client.login(this.config.botToken, this.config.readyTimeoutMs);
      this.health.setReady(true);
      this.started = true;
      this.logger.info("discord_bot_started");
    } catch (error) {
      await this.stopResources();
      throw error;
    }
  }

  async stop(): Promise<void> {
    if (!this.started) return;
    this.started = false;
    await this.stopResources();
    this.logger.info("discord_bot_stopped");
  }

  private async stopResources(): Promise<void> {
    this.health.setReady(false);
    await this.client.destroy();
    await this.health.close();
  }
}

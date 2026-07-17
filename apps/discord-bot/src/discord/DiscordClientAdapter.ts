import {
  Client,
  Events,
  GatewayIntentBits,
  type ChatInputCommandInteraction,
  type InteractionReplyOptions,
} from "discord.js";
import type { BotLogger } from "../logging.js";
import type { DiscordClientPort, DiscordInteraction } from "./DiscordPorts.js";

const privateMessage = (content: string): InteractionReplyOptions => ({
  content,
  ephemeral: true,
  allowedMentions: { parse: [] },
});

class DiscordJsInteraction implements DiscordInteraction {
  constructor(private readonly interaction: ChatInputCommandInteraction) {}

  get id(): string { return this.interaction.id; }
  get userId(): string { return this.interaction.user.id; }
  get commandName(): string { return this.interaction.commandName; }

  stringOption(name: string): string | null {
    return this.interaction.options.getString(name);
  }

  booleanOption(name: string): boolean | null {
    return this.interaction.options.getBoolean(name);
  }

  async deferEphemeral(): Promise<void> {
    await this.interaction.deferReply({ ephemeral: true });
  }

  async editReply(content: string): Promise<void> {
    await this.interaction.editReply({ content, allowedMentions: { parse: [] } });
  }

  async followUpEphemeral(content: string): Promise<void> {
    await this.interaction.followUp(privateMessage(content));
  }
}

export class DiscordClientAdapter implements DiscordClientPort {
  private readonly client = new Client({ intents: [GatewayIntentBits.Guilds] });

  constructor(private readonly logger: BotLogger) {}

  onInteraction(handler: (interaction: DiscordInteraction) => Promise<void>): void {
    this.client.on(Events.InteractionCreate, interaction => {
      if (!interaction.isChatInputCommand()) return;
      void handler(new DiscordJsInteraction(interaction)).catch(error => {
        this.logger.error("discord_interaction_delivery_failed", error, { interactionId: interaction.id });
      });
    });
  }

  async login(token: string, timeoutMs: number): Promise<void> {
    if (this.client.isReady()) return;
    const ready = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Discord Client 就绪超时。")), timeoutMs);
      this.client.once(Events.ClientReady, () => {
        clearTimeout(timeout);
        resolve();
      });
    });
    await this.client.login(token);
    await ready;
    this.logger.info("discord_client_ready", { userId: this.client.user?.id });
  }

  destroy(): void {
    this.client.destroy();
  }
}

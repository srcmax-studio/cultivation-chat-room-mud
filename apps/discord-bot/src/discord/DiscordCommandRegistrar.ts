import { REST, Routes } from "discord.js";
import type { DiscordBotConfig } from "../config.js";
import { slashCommandDefinitions } from "../commands/commandDefinitions.js";
import type { BotLogger } from "../logging.js";
import type { DiscordCommandRegistrarPort } from "./DiscordPorts.js";

export class DiscordCommandRegistrar implements DiscordCommandRegistrarPort {
  constructor(
    private readonly config: Pick<DiscordBotConfig, "botToken" | "applicationId" | "guildId">,
    private readonly logger: BotLogger,
  ) {}

  async register(): Promise<void> {
    const rest = new REST({ version: "10" }).setToken(this.config.botToken);
    const route = this.config.guildId
      ? Routes.applicationGuildCommands(this.config.applicationId, this.config.guildId)
      : Routes.applicationCommands(this.config.applicationId);
    await rest.put(route, { body: slashCommandDefinitions });
    this.logger.info("discord_commands_registered", {
      scope: this.config.guildId ? "guild" : "global",
      commandCount: slashCommandDefinitions.length,
    });
  }
}

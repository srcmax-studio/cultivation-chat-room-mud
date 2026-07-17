export interface DiscordInteraction {
  readonly id: string;
  readonly userId: string;
  readonly commandName: string;
  stringOption(name: string): string | null;
  booleanOption(name: string): boolean | null;
  deferEphemeral(): Promise<void>;
  editReply(content: string): Promise<void>;
  followUpEphemeral(content: string): Promise<void>;
}

export interface DiscordClientPort {
  onInteraction(handler: (interaction: DiscordInteraction) => Promise<void>): void;
  login(token: string, timeoutMs: number): Promise<void>;
  destroy(): Promise<void> | void;
}

export interface DiscordCommandRegistrarPort {
  register(): Promise<void>;
}

export interface DiscordInteractionHandlerPort {
  handle(interaction: DiscordInteraction): Promise<void>;
}

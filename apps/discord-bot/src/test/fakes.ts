import { vi } from "vitest";
import type { GameBackend } from "../backend/GameBackendClient.js";
import type { DiscordInteraction } from "../discord/DiscordPorts.js";
import type { BotLogger } from "../logging.js";

export const silentLogger: BotLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

export class FakeInteraction implements DiscordInteraction {
  readonly edits: string[] = [];
  readonly followUps: string[] = [];
  deferred = 0;

  constructor(
    readonly commandName: string,
    readonly id = "100000000000000001",
    readonly userId = "200000000000000002",
    private readonly strings: Record<string, string> = {},
    private readonly booleans: Record<string, boolean> = {},
  ) {}

  stringOption(name: string): string | null { return this.strings[name] ?? null; }
  booleanOption(name: string): boolean | null { return this.booleans[name] ?? null; }
  async deferEphemeral(): Promise<void> { this.deferred += 1; }
  async editReply(content: string): Promise<void> { this.edits.push(content); }
  async followUpEphemeral(content: string): Promise<void> { this.followUps.push(content); }
}

export function fakeBackend(): GameBackend & {
  bind: ReturnType<typeof vi.fn<GameBackend["bind"]>>;
  unbind: ReturnType<typeof vi.fn<GameBackend["unbind"]>>;
  command: ReturnType<typeof vi.fn<GameBackend["command"]>>;
} {
  return {
    bind: vi.fn<GameBackend["bind"]>().mockResolvedValue({ bound: true, characterId: "character-1" }),
    unbind: vi.fn<GameBackend["unbind"]>().mockResolvedValue({ unbound: true }),
    command: vi.fn<GameBackend["command"]>().mockResolvedValue({
      result: { type: "info", title: "状态", lines: ["一切正常"] },
      messages: [],
      character: { id: "character-1", publicId: "P001", name: "测试角色" },
    }),
  };
}

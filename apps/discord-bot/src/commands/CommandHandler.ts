import { BackendError, type GameBackend } from "../backend/GameBackendClient.js";
import type { DiscordBotConfig } from "../config.js";
import type { DiscordInteraction } from "../discord/DiscordPorts.js";
import type { BotLogger } from "../logging.js";
import { renderCommandResponse, splitDiscordMessage } from "./presentation.js";

const COMMANDS = new Set(["绑定", "解绑", "帮助", "状态", "签到", "任务", "背包", "赛季", "排行榜", "命令"]);
const BLOCKED_GENERIC_COMMAND = /^(?:register|login|recover|注册|登录|恢复)(?:\s|$)/iu;

class UserRateLimits {
  private readonly timestamps = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number,
  ) {}

  consume(userId: string): boolean {
    const current = this.now();
    const active = (this.timestamps.get(userId) ?? []).filter(value => value > current - this.windowMs);
    if (active.length >= this.limit) {
      this.timestamps.set(userId, active);
      return false;
    }
    active.push(current);
    this.timestamps.set(userId, active);
    return true;
  }
}

export class DiscordCommandHandler {
  private readonly rateLimits: UserRateLimits;
  private readonly queueTails = new Map<string, Promise<void>>();
  private readonly queueDepth = new Map<string, number>();

  constructor(
    private readonly backend: GameBackend,
    private readonly config: Pick<DiscordBotConfig,
      "commandsPerWindow" | "rateLimitWindowMs" | "maxQueuedPerUser">,
    private readonly logger: BotLogger,
    now: () => number = Date.now,
  ) {
    this.rateLimits = new UserRateLimits(config.commandsPerWindow, config.rateLimitWindowMs, now);
  }

  async handle(interaction: DiscordInteraction): Promise<void> {
    if (!COMMANDS.has(interaction.commandName)) return;
    await interaction.deferEphemeral();
    if (!this.rateLimits.consume(interaction.userId)) {
      await interaction.editReply("操作过于频繁，请稍后再试。");
      return;
    }
    const depth = this.queueDepth.get(interaction.userId) ?? 0;
    if (depth >= this.config.maxQueuedPerUser) {
      await interaction.editReply("已有较多操作正在处理，请等待完成后再试。");
      return;
    }

    this.queueDepth.set(interaction.userId, depth + 1);
    const previous = this.queueTails.get(interaction.userId) ?? Promise.resolve();
    const task = previous.catch(() => undefined).then(() => this.execute(interaction));
    this.queueTails.set(interaction.userId, task);
    try {
      await task;
    } finally {
      const remaining = (this.queueDepth.get(interaction.userId) ?? 1) - 1;
      if (remaining > 0) this.queueDepth.set(interaction.userId, remaining);
      else this.queueDepth.delete(interaction.userId);
      if (this.queueTails.get(interaction.userId) === task) this.queueTails.delete(interaction.userId);
    }
  }

  private async execute(interaction: DiscordInteraction): Promise<void> {
    const requestId = `dc:${interaction.id}`.slice(0, 64);
    try {
      const output = await this.dispatch(interaction, requestId);
      const chunks = splitDiscordMessage(output);
      await interaction.editReply(chunks[0]!);
      for (const chunk of chunks.slice(1)) await interaction.followUpEphemeral(chunk);
      this.logger.info("discord_command_completed", {
        interactionId: interaction.id,
        command: interaction.commandName,
        chunkCount: chunks.length,
      });
    } catch (error) {
      const message = error instanceof BackendError
        ? `${error.message}（${error.code}）`
        : error instanceof Error
          ? error.message
          : "操作失败，请稍后重试。";
      await interaction.editReply(splitDiscordMessage(message)[0]!);
      if (error instanceof BackendError) {
        this.logger.warn("discord_command_rejected", {
          interactionId: interaction.id,
          command: interaction.commandName,
          code: error.code,
          status: error.status,
        });
      } else {
        this.logger.error("discord_command_failed", error, {
          interactionId: interaction.id,
          command: interaction.commandName,
        });
      }
    }
  }

  private async dispatch(interaction: DiscordInteraction, requestId: string): Promise<string> {
    if (interaction.commandName === "帮助") return this.help();
    if (interaction.commandName === "绑定") {
      const code = interaction.stringOption("绑定码")?.trim().toUpperCase() ?? "";
      if (!/^[A-Z0-9_-]{6,64}$/u.test(code)) throw new Error("绑定码格式无效，请重新从游戏内生成。");
      const result = await this.backend.bind(interaction.userId, code, requestId);
      return result.bound ? "绑定成功。此后可直接使用游戏 Slash Command。" : "绑定未完成。";
    }
    if (interaction.commandName === "解绑") {
      if (interaction.booleanOption("确认") !== true) throw new Error("必须确认后才能撤销绑定。");
      const result = await this.backend.unbind(interaction.userId, requestId);
      return result.unbound ? "绑定已撤销。" : "当前 Discord 用户尚未绑定角色。";
    }

    const command = this.gameCommand(interaction);
    const result = await this.backend.command(interaction.userId, command, requestId);
    return renderCommandResponse(result);
  }

  private gameCommand(interaction: DiscordInteraction): string {
    if (interaction.commandName === "状态") return "status";
    if (interaction.commandName === "签到") return "sign";
    if (interaction.commandName === "任务") return "quests";
    if (interaction.commandName === "背包") return "inventory";
    if (interaction.commandName === "赛季") {
      const action = interaction.stringOption("操作") ?? "status";
      if (!new Set(["status", "tasks", "history", "leaderboard"]).has(action)) {
        throw new Error("赛季操作无效。");
      }
      const seasonId = interaction.stringOption("赛季id")?.trim();
      return `season ${action}${action === "leaderboard" && seasonId ? ` ${seasonId}` : ""}`;
    }
    if (interaction.commandName === "排行榜") {
      const category = interaction.stringOption("类别") ?? "rank";
      if (!new Set(["rank", "realm", "quest", "expedition"]).has(category)) {
        throw new Error("排行榜类别无效。");
      }
      return `leaderboard ${category}`;
    }
    const command = interaction.stringOption("内容")?.trim() ?? "";
    if (!command || command.length > 512 || /[\r\n]/u.test(command) || command.includes("\u0000")) {
      throw new Error("游戏命令必须是 1 到 512 个字符的单行文本。");
    }
    if (BLOCKED_GENERIC_COMMAND.test(command)) {
      throw new Error("Discord 已使用独立绑定身份，不能执行注册、登录或恢复命令。");
    }
    return command;
  }

  private help(): string {
    return [
      "**修真聊天群 MUD Discord 命令**",
      "/绑定 绑定码：绑定游戏角色（绑定码由游戏内 `discord code` 生成）",
      "/解绑 确认：撤销身份绑定",
      "/状态、/签到、/任务、/背包、/赛季、/排行榜：常用游戏操作",
      "/命令 内容：执行其他正式游戏命令，例如 `party status`、`raid status`、`mp list` 或 `mail`",
      "所有角色信息均以临时可见消息返回；机器人不会索取玩家恢复密钥。",
    ].join("\n");
  }
}

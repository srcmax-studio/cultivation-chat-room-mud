import type { Database } from "../../infrastructure/database/Database.js";
import { Account } from "../../infrastructure/database/models/Account.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import {
  InternalApiRequest,
} from "../../infrastructure/database/models/V1Models.js";
import type { CommandExecutor } from "../../command/CommandExecutor.js";
import { CommandError } from "../../command/CommandError.js";
import type { ClientConnection } from "../ports/ClientConnection.js";
import type { CommandResult } from "../presentation/CommandResult.js";
import type { Session } from "../../session/Session.js";
import type { DiscordBindingService } from "./DiscordBindingService.js";

export interface InternalCommandResponse {
  result: CommandResult | null;
  messages: string[];
  character: { id: string; publicId: string; name: string };
}

export class InternalGameService {
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly database: Database,
    private readonly executor: CommandExecutor,
    private readonly bindings: DiscordBindingService,
  ) {}

  bind(discordUserId: string, code: string, requestId: string): Promise<Record<string, unknown>> {
    return this.once(requestId, "DISCORD_BIND", () =>
      this.database.transaction(async transaction => {
        const binding = await this.bindings.bind(discordUserId, code, requestId, transaction);
        return { bound: true, characterId: binding.characterId };
      }),
    );
  }

  unbind(discordUserId: string, requestId: string): Promise<Record<string, unknown>> {
    return this.once(requestId, "DISCORD_UNBIND", () =>
      this.database.transaction(async transaction => ({
        unbound: await this.bindings.unbind(discordUserId, requestId, transaction),
      })),
    );
  }

  command(
    discordUserId: string,
    command: string,
    requestId: string,
  ): Promise<InternalCommandResponse> {
    return this.once(requestId, "DISCORD_COMMAND", async () => {
      const binding = await this.bindings.binding(discordUserId);
      if (!binding) throw new CommandError("Discord 用户尚未绑定游戏角色。", "DISCORD_NOT_BOUND");
      const [account, character] = await Promise.all([
        Account.findByPk(binding.accountId),
        Character.findByPk(binding.characterId),
      ]);
      if (!account || !character) throw new CommandError("绑定的游戏身份不存在。", "DISCORD_IDENTITY_MISSING");
      const messages: string[] = [];
      const connection: ClientConnection = {
        id: `discord:${discordUserId}:${requestId}`,
        channel: "discord",
        remoteIp: "discord",
        remoteAddress: `discord:${discordUserId}`,
        sendText: message => messages.push(message),
        sendResult: () => undefined,
        close: message => {
          if (message) messages.push(message);
        },
      };
      const session: Session = {
        id: `discord:${requestId}`,
        accountId: account.id,
        characterId: character.id,
        characterName: character.name,
        publicId: character.publicId,
        role: account.role,
        connection,
      };
      return {
        result: await this.executor.execute(session, command, requestId),
        messages,
        character: { id: character.id, publicId: character.publicId, name: character.name },
      };
    });
  }

  private async once<T>(
    requestId: string,
    operation: string,
    work: () => Promise<T>,
  ): Promise<T> {
    if (!/^[A-Za-z0-9:_-]{8,64}$/u.test(requestId)) {
      throw new CommandError("requestId 格式无效。", "REQUEST_ID_INVALID");
    }
    const existingFlight = this.inFlight.get(requestId);
    if (existingFlight) return existingFlight as Promise<T>;
    const task = this.executeOnce(requestId, operation, work);
    this.inFlight.set(requestId, task);
    try {
      return await task;
    } finally {
      this.inFlight.delete(requestId);
    }
  }

  private async executeOnce<T>(
    requestId: string,
    operation: string,
    work: () => Promise<T>,
  ): Promise<T> {
    const existing = await InternalApiRequest.findByPk(requestId);
    if (existing) {
      if (existing.operation !== operation) {
        throw new CommandError("requestId 已用于其他内部操作。", "REQUEST_ID_CONFLICT");
      }
      return JSON.parse(existing.responseData) as T;
    }
    const result = await work();
    await InternalApiRequest.create({
      requestId,
      operation,
      status: "SUCCESS",
      responseData: JSON.stringify(result),
      expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
      createdAt: new Date(),
    });
    return result;
  }
}

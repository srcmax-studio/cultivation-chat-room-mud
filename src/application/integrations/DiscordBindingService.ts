import { createHash, randomBytes } from "node:crypto";
import type { Transaction } from "sequelize";
import { CommandError } from "../../command/CommandError.js";
import {
  DiscordBinding,
  DiscordBindingAudit,
  DiscordBindingCode,
} from "../../infrastructure/database/models/V1Models.js";

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export class DiscordBindingService {
  async createCode(
    accountId: string,
    characterId: string,
    transaction: Transaction,
  ): Promise<{ code: string; expiresAt: Date }> {
    await DiscordBindingCode.update(
      { consumedAt: new Date() },
      { where: { accountId, consumedAt: null }, transaction },
    );
    const code = randomBytes(6).toString("base64url").toUpperCase();
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    await DiscordBindingCode.create({
      accountId,
      characterId,
      codeHash: hash(code),
      expiresAt,
      consumedAt: null,
    }, { transaction });
    return { code, expiresAt };
  }

  async bind(
    discordUserId: string,
    code: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<DiscordBinding> {
    if (!/^\d{5,32}$/u.test(discordUserId)) {
      throw new CommandError("Discord 用户 ID 无效。", "DISCORD_USER_INVALID");
    }
    const bindingCode = await DiscordBindingCode.findOne({
      where: { codeHash: hash(code.trim().toUpperCase()), consumedAt: null },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!bindingCode || bindingCode.expiresAt <= new Date()) {
      throw new CommandError("绑定码无效或已经过期。", "DISCORD_CODE_INVALID");
    }
    const [byAccount, byDiscord] = await Promise.all([
      DiscordBinding.findOne({
        where: { accountId: bindingCode.accountId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      }),
      DiscordBinding.findOne({
        where: { discordUserId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      }),
    ]);
    if (byAccount && !byAccount.revokedAt && byAccount.discordUserId !== discordUserId) {
      throw new CommandError("该游戏账号已经绑定其他 Discord 用户。", "DISCORD_ACCOUNT_BOUND");
    }
    if (byDiscord && !byDiscord.revokedAt && byDiscord.accountId !== bindingCode.accountId) {
      throw new CommandError("该 Discord 用户已经绑定其他游戏账号。", "DISCORD_USER_BOUND");
    }
    if (byAccount && byDiscord && byAccount.id !== byDiscord.id) {
      await byDiscord.destroy({ transaction });
    }
    const binding = byAccount ?? byDiscord ?? DiscordBinding.build();
    binding.discordUserId = discordUserId;
    binding.accountId = bindingCode.accountId;
    binding.characterId = bindingCode.characterId;
    binding.revokedAt = null;
    await binding.save({ transaction });
    bindingCode.consumedAt = new Date();
    await bindingCode.save({ transaction });
    await DiscordBindingAudit.create({
      discordUserId,
      accountId: binding.accountId,
      characterId: binding.characterId,
      action: "BIND",
      requestId,
    }, { transaction });
    return binding;
  }

  async unbind(
    discordUserId: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<boolean> {
    const binding = await DiscordBinding.findOne({
      where: { discordUserId, revokedAt: null },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!binding) return false;
    binding.revokedAt = new Date();
    await binding.save({ transaction });
    await DiscordBindingAudit.create({
      discordUserId,
      accountId: binding.accountId,
      characterId: binding.characterId,
      action: "UNBIND",
      requestId,
    }, { transaction });
    return true;
  }

  binding(discordUserId: string): Promise<DiscordBinding | null> {
    return DiscordBinding.findOne({ where: { discordUserId, revokedAt: null } });
  }

  accountBinding(accountId: string): Promise<DiscordBinding | null> {
    return DiscordBinding.findOne({ where: { accountId, revokedAt: null } });
  }
}

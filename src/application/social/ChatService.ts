import { Op, type Transaction } from "sequelize";
import { createHash } from "node:crypto";
import { CommandError } from "../../command/CommandError.js";
import { Account } from "../../infrastructure/database/models/Account.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import {
  ChatMessage,
  type ChatChannelType,
} from "../../infrastructure/database/models/ChatMessage.js";
import { GroupMember } from "../../infrastructure/database/models/GroupMember.js";
import { SocialRelation } from "../../infrastructure/database/models/SocialRelation.js";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type { LiveMessagePublisher } from "./LiveMessagePublisher.js";
import type { TargetResolver } from "./TargetResolver.js";

export class ChatService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly live: LiveMessagePublisher,
    private readonly targets: TargetResolver,
  ) {}
  private clean(body: string): string {
    const text = body.trim();
    if (!text || text.length > 500)
      throw new CommandError(
        "消息长度必须为 1–500 个字符。",
        "INVALID_MESSAGE",
      );
    return text;
  }
  private async assertCanSpeak(characterId: string): Promise<Character> {
    const character = await Character.findByPk(characterId);
    if (!character)
      throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    const account = await Account.findByPk(character.accountId);
    if (account?.mutedUntil && account.mutedUntil > new Date())
      throw new CommandError(
        `你已被禁言至 ${account.mutedUntil.toLocaleString()}。`,
        "ACCOUNT_MUTED",
      );
    return character;
  }
  private async removeBlocked(
    senderId: string,
    recipients: string[],
  ): Promise<string[]> {
    const blocks = await SocialRelation.findAll({
      where: {
        requesterId: { [Op.in]: recipients },
        addresseeId: senderId,
        type: "BLOCK",
        status: "ACCEPTED",
      },
    });
    const blocked = new Set(blocks.map((block) => block.requesterId));
    return recipients.filter((id) => !blocked.has(id));
  }
  async send(
    characterId: string,
    channel: "world" | "city" | "nearby",
    bodyInput: string,
    transaction: Transaction,
  ): Promise<string> {
    const sender = await this.assertCanSpeak(characterId);
    const body = this.clean(bodyInput);
    const profile = await CharacterProfile.findByPk(characterId, {
      transaction,
    });
    if (!profile) throw new CommandError("位置不存在。", "LOCATION_NOT_FOUND");
    let channelType: ChatChannelType = "WORLD";
    let channelId = "world";
    let recipients = this.live.onlineCharacterIds();
    if (channel !== "world") {
      const onlineProfiles = await CharacterProfile.findAll({
        where: { characterId: { [Op.in]: recipients } },
        transaction,
      });
      if (channel === "nearby") {
        channelType = "NEARBY";
        channelId = profile.roomId;
        recipients = onlineProfiles
          .filter((p) => p.roomId === profile.roomId)
          .map((p) => p.characterId);
      } else {
        channelType = "CITY";
        const area = this.catalog.getRoom(profile.roomId)?.areaId ?? "unknown";
        channelId = area;
        recipients = onlineProfiles
          .filter((p) => this.catalog.getRoom(p.roomId)?.areaId === area)
          .map((p) => p.characterId);
      }
    }
    const message = await ChatMessage.create(
      {
        channelType,
        channelId,
        senderCharacterId: characterId,
        recipientCharacterId: null,
        body,
        metadata: null,
      },
      { transaction },
    );
    recipients = await this.removeBlocked(characterId, recipients);
    const label =
      channel === "world" ? "世界" : channel === "city" ? "城市" : "附近";
    const fallback = `[${label}] ${sender.name}：${body}`;
    this.live.publish(recipients, {
      eventId: message.id,
      eventType: "chat",
      channel,
      occurredAt: message.createdAt.toISOString(),
      payload: {
        sender: { id: sender.id, publicId: sender.publicId, name: sender.name },
        channelId,
        body,
      },
      fallback,
    });
    return `消息已发送到${label}频道。`;
  }
  async tell(
    characterId: string,
    targetQuery: string,
    bodyInput: string,
    transaction: Transaction,
  ): Promise<string> {
    const sender = await this.assertCanSpeak(characterId);
    const target = await this.targets.resolve(targetQuery, characterId);
    const body = this.clean(bodyInput);
    const blocked = await SocialRelation.findOne({
      where: {
        requesterId: target.id,
        addresseeId: characterId,
        type: "BLOCK",
        status: "ACCEPTED",
      },
      transaction,
    });
    if (blocked) throw new CommandError("对方拒收你的私聊。", "TARGET_BLOCKED");
    const channelId = createHash("sha256")
      .update([characterId, target.id].sort().join(":"))
      .digest("hex");
    const message = await ChatMessage.create(
      {
        channelType: "PRIVATE",
        channelId,
        senderCharacterId: characterId,
        recipientCharacterId: target.id,
        body,
        metadata: null,
      },
      { transaction },
    );
    const fallback = `[私聊] ${sender.name}：${body}`;
    this.live.publish([target.id], {
      eventId: message.id,
      eventType: "chat",
      channel: "private",
      occurredAt: message.createdAt.toISOString(),
      payload: {
        sender: { id: sender.id, publicId: sender.publicId, name: sender.name },
        recipient: { id: target.id, publicId: target.publicId, name: target.name },
        channelId,
        body,
      },
      fallback,
    });
    return `你对 ${target.name} 说：${body}`;
  }
  async reply(
    characterId: string,
    body: string,
    transaction: Transaction,
  ): Promise<string> {
    const latest = await ChatMessage.findOne({
      where: {
        channelType: "PRIVATE",
        [Op.or]: [
          { senderCharacterId: characterId },
          { recipientCharacterId: characterId },
        ],
      },
      order: [["createdAt", "DESC"]],
      transaction,
    });
    if (!latest)
      throw new CommandError("没有可以回复的私聊。", "NO_PRIVATE_MESSAGE");
    const targetId =
      latest.senderCharacterId === characterId
        ? latest.recipientCharacterId
        : latest.senderCharacterId;
    const target = await Character.findByPk(targetId!, { transaction });
    if (!target) throw new CommandError("私聊对象不存在。", "TARGET_NOT_FOUND");
    return this.tell(characterId, target.publicId, body, transaction);
  }
  async group(
    characterId: string,
    bodyInput: string,
    transaction: Transaction,
  ): Promise<string> {
    const sender = await this.assertCanSpeak(characterId);
    const body = this.clean(bodyInput);
    const membership = await GroupMember.findOne({
      where: { characterId, status: "ACTIVE" },
      transaction,
    });
    if (!membership)
      throw new CommandError("你尚未加入群组。", "GROUP_NOT_FOUND");
    const members = await GroupMember.findAll({
      where: { groupId: membership.groupId, status: "ACTIVE" },
      transaction,
    });
    const message = await ChatMessage.create(
      {
        channelType: "GROUP",
        channelId: membership.groupId,
        senderCharacterId: characterId,
        recipientCharacterId: null,
        body,
        metadata: null,
      },
      { transaction },
    );
    const fallback = `[群组] ${sender.name}：${body}`;
    this.live.publish(
      await this.removeBlocked(
        characterId,
        members.map((m) => m.characterId),
      ),
      {
        eventId: message.id,
        eventType: "chat",
        channel: "group",
        occurredAt: message.createdAt.toISOString(),
        payload: {
          sender: { id: sender.id, publicId: sender.publicId, name: sender.name },
          groupId: membership.groupId,
          body,
        },
        fallback,
      },
    );
    return "群组消息已发送。";
  }
  async history(characterId: string, limit = 20): Promise<string[]> {
    const [profile, memberships] = await Promise.all([
      CharacterProfile.findByPk(characterId),
      GroupMember.findAll({ where: { characterId, status: "ACTIVE" } }),
    ]);
    const visibility: Array<Record<PropertyKey, unknown>> = [
      { channelType: "WORLD" },
      {
        channelType: "PRIVATE",
        [Op.or]: [
          { senderCharacterId: characterId },
          { recipientCharacterId: characterId },
        ],
      },
    ];
    if (profile) {
      visibility.push({ channelType: "NEARBY", channelId: profile.roomId });
      visibility.push({
        channelType: "CITY",
        channelId: this.catalog.getRoom(profile.roomId)?.areaId ?? "unknown",
      });
    }
    if (memberships.length) {
      visibility.push({
        channelType: "GROUP",
        channelId: { [Op.in]: memberships.map((member) => member.groupId) },
      });
    }
    const safeLimit =
      Number.isSafeInteger(limit) && limit > 0 ? Math.min(50, limit) : 20;
    const messages = await ChatMessage.findAll({
      where: { [Op.or]: visibility },
      order: [["createdAt", "DESC"]],
      limit: safeLimit,
    });
    const ids = [
      ...new Set(
        messages
          .flatMap((m) => [m.senderCharacterId, m.recipientCharacterId])
          .filter(Boolean) as string[],
      ),
    ];
    const chars = await Character.findAll({ where: { id: { [Op.in]: ids } } });
    const names = new Map(chars.map((c) => [c.id, c.name]));
    return messages
      .reverse()
      .map(
        (m) =>
          `[${m.channelType}] ${m.senderCharacterId ? names.get(m.senderCharacterId) : "系统"}：${m.body}`,
      );
  }
  async who(): Promise<string[]> {
    const chars = await Character.findAll({
      where: { id: { [Op.in]: this.live.onlineCharacterIds() } },
    });
    return chars.map((c) => `${c.name}（${c.publicId}）`);
  }
}

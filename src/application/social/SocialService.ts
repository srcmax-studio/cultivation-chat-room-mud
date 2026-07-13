import { Op, type Transaction } from "sequelize";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { ContractRecord } from "../../infrastructure/database/models/ContractRecord.js";
import {
  GroupMember,
  type GroupRole,
} from "../../infrastructure/database/models/GroupMember.js";
import { PlayerGroup } from "../../infrastructure/database/models/PlayerGroup.js";
import { SocialRelation } from "../../infrastructure/database/models/SocialRelation.js";
import type { TargetResolver } from "./TargetResolver.js";
export class SocialService {
  constructor(private readonly targets: TargetResolver) {}
  async friend(
    characterId: string,
    action: string,
    query: string | undefined,
    transaction: Transaction,
  ): Promise<string | string[]> {
    if (action === "list") {
      const rows = await SocialRelation.findAll({
        where: {
          type: "FRIEND",
          status: "ACCEPTED",
          [Op.or]: [{ requesterId: characterId }, { addresseeId: characterId }],
        },
        transaction,
      });
      const ids = rows.map((r) =>
        r.requesterId === characterId ? r.addresseeId : r.requesterId,
      );
      const chars = await Character.findAll({
        where: { id: { [Op.in]: ids } },
        transaction,
      });
      return chars.map((c) => `${c.name}（${c.publicId}）`);
    }
    if (!query) throw new CommandError("请指定玩家。", "TARGET_REQUIRED");
    const target = await this.targets.resolve(query, characterId);
    if (action === "add") {
      const [relation, created] = await SocialRelation.findOrCreate({
        where: {
          requesterId: characterId,
          addresseeId: target.id,
          type: "FRIEND",
        },
        defaults: {
          requesterId: characterId,
          addresseeId: target.id,
          type: "FRIEND",
          status: "PENDING",
        },
        transaction,
      });
      if (!created && relation.status === "ACCEPTED") return "你们已经是好友。";
      return `已向 ${target.name} 发送好友请求。`;
    }
    if (action === "accept") {
      const relation = await SocialRelation.findOne({
        where: {
          requesterId: target.id,
          addresseeId: characterId,
          type: "FRIEND",
          status: "PENDING",
        },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!relation)
        throw new CommandError(
          "没有对应的好友请求。",
          "FRIEND_REQUEST_NOT_FOUND",
        );
      relation.status = "ACCEPTED";
      await relation.save({ transaction });
      return `你已接受 ${target.name} 的好友请求。`;
    }
    if (action === "remove") {
      await SocialRelation.destroy({
        where: {
          type: "FRIEND",
          [Op.or]: [
            { requesterId: characterId, addresseeId: target.id },
            { requesterId: target.id, addresseeId: characterId },
          ],
        },
        transaction,
      });
      return `已移除好友 ${target.name}。`;
    }
    throw new CommandError("好友操作无效。", "INVALID_ACTION");
  }
  async block(
    characterId: string,
    action: string,
    query: string | undefined,
    transaction: Transaction,
  ): Promise<string | string[]> {
    if (action === "list") {
      const rows = await SocialRelation.findAll({
        where: { requesterId: characterId, type: "BLOCK", status: "ACCEPTED" },
        transaction,
      });
      const chars = await Character.findAll({
        where: { id: { [Op.in]: rows.map((r) => r.addresseeId) } },
        transaction,
      });
      return chars.map((c) => `${c.name}（${c.publicId}）`);
    }
    if (!query) throw new CommandError("请指定玩家。", "TARGET_REQUIRED");
    const target = await this.targets.resolve(query, characterId);
    if (action === "add") {
      await SocialRelation.findOrCreate({
        where: {
          requesterId: characterId,
          addresseeId: target.id,
          type: "BLOCK",
        },
        defaults: {
          requesterId: characterId,
          addresseeId: target.id,
          type: "BLOCK",
          status: "ACCEPTED",
        },
        transaction,
      });
      return `已屏蔽 ${target.name}。`;
    }
    if (action === "remove") {
      await SocialRelation.destroy({
        where: {
          requesterId: characterId,
          addresseeId: target.id,
          type: "BLOCK",
        },
        transaction,
      });
      return `已取消屏蔽 ${target.name}。`;
    }
    throw new CommandError("屏蔽操作无效。", "INVALID_ACTION");
  }
  async contract(
    characterId: string,
    action: string,
    query: string | undefined,
    transaction: Transaction,
  ): Promise<string | string[]> {
    if (action === "status") {
      const rows = await ContractRecord.findAll({
        where: {
          status: { [Op.in]: ["PENDING", "ACTIVE"] },
          [Op.or]: [{ initiatorId: characterId }, { recipientId: characterId }],
        },
        transaction,
      });
      return rows.map(
        (r) =>
          `${r.id} [${r.status}] ${r.initiatorId === characterId ? "发起" : "收到"}`,
      );
    }
    if (!query)
      throw new CommandError("请指定玩家或契约编号。", "TARGET_REQUIRED");
    if (action === "propose") {
      const target = await this.targets.resolve(query, characterId);
      const blocked = await SocialRelation.findOne({
        where: {
          requesterId: target.id,
          addresseeId: characterId,
          type: "BLOCK",
        },
        transaction,
      });
      if (blocked) throw new CommandError("对方拒绝该请求。", "TARGET_BLOCKED");
      const row = await ContractRecord.create(
        {
          initiatorId: characterId,
          recipientId: target.id,
          status: "PENDING",
          termsData: JSON.stringify({ kind: "DAO_COMPANION" }),
          respondedAt: null,
        },
        { transaction },
      );
      return `已向 ${target.name} 发起结契，编号 ${row.id}。`;
    }
    const row = await ContractRecord.findByPk(query, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row) throw new CommandError("契约不存在。", "CONTRACT_NOT_FOUND");
    if (action === "accept" || action === "reject") {
      if (row.recipientId !== characterId || row.status !== "PENDING")
        throw new CommandError("无法处理该契约。", "CONTRACT_INVALID");
      row.status = action === "accept" ? "ACTIVE" : "REJECTED";
      row.respondedAt = new Date();
      await row.save({ transaction });
      return action === "accept" ? "结契成功。" : "已拒绝结契。";
    }
    if (action === "cancel") {
      if (
        ![row.initiatorId, row.recipientId].includes(characterId) ||
        !["PENDING", "ACTIVE"].includes(row.status)
      )
        throw new CommandError("无法取消该契约。", "CONTRACT_INVALID");
      row.status = "CANCELLED";
      row.respondedAt = new Date();
      await row.save({ transaction });
      return "契约已取消。";
    }
    throw new CommandError("契约操作无效。", "INVALID_ACTION");
  }
  async group(
    characterId: string,
    action: string,
    args: string[],
    transaction: Transaction,
  ): Promise<string | string[]> {
    if (action === "create") {
      if (await GroupMember.findOne({ where: { characterId }, transaction }))
        throw new CommandError(
          "你已有群组或待处理邀请。",
          "GROUP_MEMBERSHIP_EXISTS",
        );
      const name = args.join(" ").trim();
      if (name.length < 2 || name.length > 32)
        throw new CommandError("群组名需为 2–32 字。", "INVALID_GROUP_NAME");
      const group = await PlayerGroup.create(
        { name, ownerId: characterId, announcement: "" },
        { transaction },
      );
      await GroupMember.create(
        { groupId: group.id, characterId, role: "OWNER", status: "ACTIVE" },
        { transaction },
      );
      return `群组「${name}」创建成功。`;
    }
    if (action === "status" || action === "members") {
      const member = await GroupMember.findOne({
        where: { characterId, status: "ACTIVE" },
        transaction,
      });
      if (!member) throw new CommandError("尚未加入群组。", "GROUP_NOT_FOUND");
      const group = await PlayerGroup.findByPk(member.groupId, { transaction });
      const members = await GroupMember.findAll({
        where: { groupId: member.groupId, status: "ACTIVE" },
        transaction,
      });
      const chars = await Character.findAll({
        where: { id: { [Op.in]: members.map((m) => m.characterId) } },
        transaction,
      });
      const names = new Map(chars.map((c) => [c.id, c.name]));
      return [
        `群组：${group?.name} / 公告：${group?.announcement || "无"}`,
        ...members.map((m) => `${names.get(m.characterId)} [${m.role}]`),
      ];
    }
    if (action === "accept") {
      const invite = await GroupMember.findOne({
        where: { characterId, status: "INVITED" },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!invite)
        throw new CommandError("没有群组邀请。", "GROUP_INVITE_NOT_FOUND");
      invite.status = "ACTIVE";
      await invite.save({ transaction });
      return "已加入群组。";
    }
    const self = await GroupMember.findOne({
      where: { characterId, status: "ACTIVE" },
      transaction,
    });
    if (!self) throw new CommandError("尚未加入群组。", "GROUP_NOT_FOUND");
    if (action === "invite") {
      const target = await this.targets.resolve(args[0] ?? "", characterId);
      const existing = await GroupMember.findOne({
        where: { characterId: target.id },
        transaction,
      });
      if (existing && existing.groupId !== self.groupId)
        throw new CommandError(
          "目标已有群组或待处理邀请。",
          "GROUP_MEMBERSHIP_EXISTS",
        );
      await GroupMember.findOrCreate({
        where: { groupId: self.groupId, characterId: target.id },
        defaults: {
          groupId: self.groupId,
          characterId: target.id,
          role: "MEMBER",
          status: "INVITED",
        },
        transaction,
      });
      return `已邀请 ${target.name}。`;
    }
    if (action === "announce") {
      if (!["OWNER", "OFFICER"].includes(self.role))
        throw new CommandError("权限不足。", "PERMISSION_DENIED");
      const group = await PlayerGroup.findByPk(self.groupId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      group!.announcement = args.join(" ").slice(0, 500);
      await group!.save({ transaction });
      return "群公告已更新。";
    }
    if (action === "appoint") {
      if (self.role !== "OWNER")
        throw new CommandError("只有群主可以任命。", "PERMISSION_DENIED");
      const target = await this.targets.resolve(args[0] ?? "", characterId);
      const role = (args[1]?.toUpperCase() ?? "MEMBER") as GroupRole;
      if (!["OFFICER", "MEMBER"].includes(role))
        throw new CommandError("职位仅支持 officer/member。", "INVALID_ROLE");
      const member = await GroupMember.findOne({
        where: {
          groupId: self.groupId,
          characterId: target.id,
          status: "ACTIVE",
        },
        transaction,
      });
      if (!member)
        throw new CommandError("目标不在群组。", "GROUP_MEMBER_NOT_FOUND");
      member.role = role;
      await member.save({ transaction });
      return `已任命 ${target.name} 为 ${role}。`;
    }
    if (action === "leave") {
      if (self.role === "OWNER")
        throw new CommandError(
          "群主不能直接退出。",
          "GROUP_OWNER_CANNOT_LEAVE",
        );
      await self.destroy({ transaction });
      return "已退出群组。";
    }
    throw new CommandError("群组操作无效。", "INVALID_ACTION");
  }
}

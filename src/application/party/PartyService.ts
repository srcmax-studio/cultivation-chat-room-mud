import { Op, type Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type { PartyCombatRole } from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import {
  PartyInstance,
  PartyMemberV13,
} from "../../infrastructure/database/models/V13Models.js";
import type { TargetResolver } from "../social/TargetResolver.js";

const ACTIVE_MEMBERSHIP = ["INVITED", "APPLIED", "ACTIVE"] as const;
const ROLES: PartyCombatRole[] = ["VANGUARD", "STRIKER", "SUPPORT", "FLEX"];

export class PartyService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly targets: TargetResolver,
  ) {}

  async create(
    characterId: string,
    raidQuery: string | undefined,
    transaction: Transaction,
  ): Promise<string> {
    await this.lockCharacter(characterId, transaction);
    await this.assertAvailable(characterId, transaction);
    const raid = raidQuery ? this.catalog.findTeamRaid(raidQuery) : undefined;
    if (raidQuery && !raid) throw new CommandError("团队秘境不存在。", "TEAM_RAID_NOT_FOUND");
    const party = await PartyInstance.create({
      leaderCharacterId: characterId,
      targetRaidId: raid?.id ?? null,
      status: "OPEN",
      maxMembers: raid?.maxPlayers ?? 4,
      settingsData: JSON.stringify({ loot: "VERIFIABLE_ROUND_ROBIN" }),
    }, { transaction });
    await PartyMemberV13.create({
      partyId: party.id,
      characterId,
      role: "FLEX",
      status: "ACTIVE",
      ready: false,
      contribution: "0",
      joinedAt: new Date(),
    }, { transaction });
    return `队伍已创建，编号 ${party.id}${raid ? `，目标「${raid.name}」` : ""}。`;
  }

  async status(characterId: string): Promise<string[]> {
    const membership = await this.activeMembership(characterId);
    if (!membership) return ["当前没有队伍。"];
    const party = await PartyInstance.findByPk(membership.partyId);
    if (!party || party.status === "DISBANDED") return ["队伍记录已结束。"];
    const members = await PartyMemberV13.findAll({
      where: { partyId: party.id, status: "ACTIVE" },
      order: [["joinedAt", "ASC"]],
    });
    const characters = await Character.findAll({ where: { id: members.map(member => member.characterId) } });
    const names = new Map(characters.map(character => [character.id, character.name]));
    return [
      `队伍 ${party.id} / ${party.status} / 目标 ${party.targetRaidId ?? "未指定"}`,
      ...members.map(member =>
        `${member.characterId === party.leaderCharacterId ? "队长" : "成员"} ` +
        `${names.get(member.characterId) ?? member.characterId} / ${member.role} / ` +
        `${member.ready ? "已准备" : "未准备"}`,
      ),
    ];
  }

  async invite(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const target = await this.targets.resolve(query, characterId);
    await this.lockCharacter(target.id, transaction);
    const { party } = await this.requireLeader(characterId, transaction);
    this.assertPartyOpen(party);
    await this.assertAvailable(target.id, transaction);
    await this.assertCapacity(party, transaction);
    await this.upsertRequest(party.id, target.id, "INVITED", transaction);
    return `已邀请 ${target.name} 加入队伍 ${party.id}。`;
  }

  async apply(
    characterId: string,
    partyId: string,
    transaction: Transaction,
  ): Promise<string> {
    await this.lockCharacter(characterId, transaction);
    await this.assertAvailable(characterId, transaction);
    const party = await PartyInstance.findByPk(partyId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!party || !["OPEN", "MATCHING"].includes(party.status)) {
      throw new CommandError("队伍不存在或不再接收申请。", "PARTY_NOT_OPEN");
    }
    await this.assertCapacity(party, transaction);
    await this.upsertRequest(party.id, characterId, "APPLIED", transaction);
    return `已申请加入队伍 ${party.id}。`;
  }

  async respondInvite(
    characterId: string,
    accept: boolean,
    transaction: Transaction,
  ): Promise<string> {
    await this.lockCharacter(characterId, transaction);
    const pending = await PartyMemberV13.findOne({
      where: { characterId, status: "INVITED" },
      transaction,
    });
    if (!pending) throw new CommandError("没有待处理的队伍邀请。", "PARTY_INVITE_NOT_FOUND");
    const party = await PartyInstance.findByPk(pending.partyId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const member = await PartyMemberV13.findByPk(pending.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!member || member.status !== "INVITED") {
      throw new CommandError("没有待处理的队伍邀请。", "PARTY_INVITE_NOT_FOUND");
    }
    if (!accept) {
      member.status = "LEFT";
      await member.save({ transaction });
      return "已拒绝队伍邀请。";
    }
    if (!party || !["OPEN", "MATCHING"].includes(party.status)) {
      throw new CommandError("队伍已不可加入。", "PARTY_NOT_OPEN");
    }
    await this.assertCapacity(party, transaction);
    member.status = "ACTIVE";
    member.ready = false;
    member.joinedAt = new Date();
    await member.save({ transaction });
    return `已加入队伍 ${party.id}。`;
  }

  async reviewApplication(
    characterId: string,
    query: string,
    approve: boolean,
    transaction: Transaction,
  ): Promise<string> {
    const target = await this.targets.resolve(query, characterId);
    await this.lockCharacter(target.id, transaction);
    const { party } = await this.requireLeader(characterId, transaction);
    this.assertPartyOpen(party);
    const member = await PartyMemberV13.findOne({
      where: { partyId: party.id, characterId: target.id, status: "APPLIED" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!member) throw new CommandError("没有该玩家的入队申请。", "PARTY_APPLICATION_NOT_FOUND");
    if (approve) await this.assertCapacity(party, transaction);
    member.status = approve ? "ACTIVE" : "LEFT";
    member.ready = false;
    member.joinedAt = approve ? new Date() : null;
    await member.save({ transaction });
    return approve ? `${target.name} 已加入队伍。` : `已拒绝 ${target.name} 的申请。`;
  }

  async transfer(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const { party } = await this.requireLeader(characterId, transaction);
    const target = await this.targets.resolve(query, characterId);
    const member = await PartyMemberV13.findOne({
      where: { partyId: party.id, characterId: target.id, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!member) throw new CommandError("目标不在当前队伍。", "PARTY_MEMBER_NOT_FOUND");
    party.leaderCharacterId = target.id;
    await party.save({ transaction });
    return `队长已转交给 ${target.name}。`;
  }

  async setRole(
    characterId: string,
    roleText: string,
    targetQuery: string | undefined,
    transaction: Transaction,
  ): Promise<string> {
    const role = roleText.toUpperCase() as PartyCombatRole;
    if (!ROLES.includes(role)) throw new CommandError("定位仅支持 vanguard、striker、support、flex。", "PARTY_ROLE_INVALID");
    const membership = await this.activeMembership(characterId, transaction);
    if (!membership) throw new CommandError("当前没有队伍。", "PARTY_NOT_FOUND");
    const party = await PartyInstance.findByPk(membership.partyId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!party || party.status === "DISBANDED") throw new CommandError("当前没有队伍。", "PARTY_NOT_FOUND");
    if (party.status === "IN_RAID") throw new CommandError("团队秘境中不能调整战斗定位。", "PARTY_IN_RAID");
    const self = await PartyMemberV13.findByPk(membership.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!self || self.status !== "ACTIVE") throw new CommandError("当前没有队伍。", "PARTY_NOT_FOUND");
    let target = self;
    if (targetQuery) {
      if (party.leaderCharacterId !== characterId) {
        throw new CommandError("只有队长可以调整他人定位。", "PARTY_LEADER_REQUIRED");
      }
      const character = await this.targets.resolve(targetQuery, characterId);
      const found = await PartyMemberV13.findOne({
        where: { partyId: self.partyId, characterId: character.id, status: "ACTIVE" },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!found) throw new CommandError("目标不在当前队伍。", "PARTY_MEMBER_NOT_FOUND");
      target = found;
    }
    target.role = role;
    target.ready = false;
    await target.save({ transaction });
    return `战斗定位已设为 ${role}。`;
  }

  async setReady(characterId: string, ready: boolean, transaction: Transaction): Promise<string> {
    const membership = await this.activeMembership(characterId, transaction);
    if (!membership) throw new CommandError("当前没有队伍。", "PARTY_NOT_FOUND");
    const party = await PartyInstance.findByPk(membership.partyId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!party || party.status === "DISBANDED") throw new CommandError("当前没有队伍。", "PARTY_NOT_FOUND");
    if (party.status === "IN_RAID") throw new CommandError("团队秘境中不能变更准备状态。", "PARTY_IN_RAID");
    const member = await PartyMemberV13.findByPk(membership.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!member || member.status !== "ACTIVE") throw new CommandError("当前没有队伍。", "PARTY_NOT_FOUND");
    member.ready = ready;
    await member.save({ transaction });
    return ready ? "已准备。" : "已取消准备。";
  }

  async match(
    characterId: string,
    raidQuery: string,
    transaction: Transaction,
  ): Promise<string> {
    const raid = this.catalog.findTeamRaid(raidQuery);
    if (!raid) throw new CommandError("团队秘境不存在。", "TEAM_RAID_NOT_FOUND");
    await this.lockCharacter(characterId, transaction);
    const existing = await this.activeMembership(characterId, transaction);
    if (existing) {
      const party = await PartyInstance.findByPk(existing.partyId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!party || party.leaderCharacterId !== characterId) {
        throw new CommandError("只有队长可以将现有队伍加入匹配。", "PARTY_LEADER_REQUIRED");
      }
      if (!["OPEN", "MATCHING"].includes(party.status)) {
        throw new CommandError("团队秘境中不能重新匹配。", "PARTY_IN_RAID");
      }
      const memberCount = await PartyMemberV13.count({
        where: { partyId: party.id, status: "ACTIVE" },
        transaction,
      });
      if (memberCount > raid.maxPlayers) {
        throw new CommandError(`该秘境最多允许 ${raid.maxPlayers} 人。`, "TEAM_RAID_PARTY_SIZE");
      }
      party.status = "MATCHING";
      party.targetRaidId = raid.id;
      party.maxMembers = raid.maxPlayers;
      await party.save({ transaction });
      return `队伍已进入「${raid.name}」匹配。`;
    }
    await this.assertAvailable(characterId, transaction);
    const candidates = await PartyInstance.findAll({
      where: { status: "MATCHING", targetRaidId: raid.id },
      order: [["createdAt", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    for (const party of candidates) {
      const count = await PartyMemberV13.count({ where: { partyId: party.id, status: "ACTIVE" }, transaction });
      if (count >= party.maxMembers) continue;
      await PartyMemberV13.create({
        partyId: party.id,
        characterId,
        role: "FLEX",
        status: "ACTIVE",
        ready: false,
        contribution: "0",
        joinedAt: new Date(),
      }, { transaction });
      return `已自动加入匹配队伍 ${party.id}，目标「${raid.name}」。`;
    }
    return this.createMatchingParty(characterId, raid.id, raid.maxPlayers, transaction);
  }

  async leave(characterId: string, transaction: Transaction): Promise<string> {
    const current = await this.activeMembership(characterId, transaction);
    if (!current) throw new CommandError("当前没有队伍。", "PARTY_NOT_FOUND");
    const party = await PartyInstance.findByPk(current.partyId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!party || party.status === "IN_RAID") throw new CommandError("团队秘境中不能直接离队。", "PARTY_IN_RAID");
    const membership = await PartyMemberV13.findByPk(current.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new CommandError("当前没有队伍。", "PARTY_NOT_FOUND");
    }
    membership.status = "LEFT";
    membership.ready = false;
    await membership.save({ transaction });
    if (party.leaderCharacterId === characterId) {
      const next = await PartyMemberV13.findOne({
        where: { partyId: party.id, status: "ACTIVE" },
        order: [["joinedAt", "ASC"]],
        transaction,
      });
      if (next) party.leaderCharacterId = next.characterId;
      else party.status = "DISBANDED";
      await party.save({ transaction });
    }
    return "已退出队伍。";
  }

  activeMembership(
    characterId: string,
    transaction?: Transaction,
    lock = false,
  ): Promise<PartyMemberV13 | null> {
    return PartyMemberV13.findOne({
      where: { characterId, status: "ACTIVE" },
      order: [["joinedAt", "DESC"]],
      transaction,
      lock: lock && transaction ? transaction.LOCK.UPDATE : undefined,
    });
  }

  private async requireLeader(characterId: string, transaction: Transaction) {
    const member = await this.activeMembership(characterId, transaction);
    if (!member) throw new CommandError("当前没有队伍。", "PARTY_NOT_FOUND");
    const party = await PartyInstance.findByPk(member.partyId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!party || party.leaderCharacterId !== characterId) {
      throw new CommandError("只有队长可以执行该操作。", "PARTY_LEADER_REQUIRED");
    }
    return { party, member };
  }

  private async assertAvailable(characterId: string, transaction: Transaction): Promise<void> {
    const existing = await PartyMemberV13.findOne({
      where: { characterId, status: { [Op.in]: [...ACTIVE_MEMBERSHIP] } },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (existing) throw new CommandError("已有队伍、邀请或申请。", "PARTY_MEMBERSHIP_EXISTS");
  }

  private async assertCapacity(party: PartyInstance, transaction: Transaction): Promise<void> {
    const count = await PartyMemberV13.count({ where: { partyId: party.id, status: "ACTIVE" }, transaction });
    if (count >= party.maxMembers) throw new CommandError("队伍已满。", "PARTY_FULL");
  }

  private assertPartyOpen(party: PartyInstance): void {
    if (!["OPEN", "MATCHING"].includes(party.status)) {
      throw new CommandError("队伍当前不接收成员变更。", "PARTY_NOT_OPEN");
    }
  }

  private async upsertRequest(
    partyId: string,
    characterId: string,
    status: "INVITED" | "APPLIED",
    transaction: Transaction,
  ): Promise<void> {
    const existing = await PartyMemberV13.findOne({ where: { partyId, characterId }, transaction });
    if (existing) {
      existing.status = status;
      existing.ready = false;
      existing.joinedAt = null;
      await existing.save({ transaction });
      return;
    }
    await PartyMemberV13.create({
      partyId,
      characterId,
      role: "FLEX",
      status,
      ready: false,
      contribution: "0",
      joinedAt: null,
    }, { transaction });
  }

  private async createMatchingParty(
    characterId: string,
    raidId: string,
    maxMembers: number,
    transaction: Transaction,
  ): Promise<string> {
    const party = await PartyInstance.create({
      leaderCharacterId: characterId,
      targetRaidId: raidId,
      status: "MATCHING",
      maxMembers,
      settingsData: JSON.stringify({ loot: "VERIFIABLE_ROUND_ROBIN" }),
    }, { transaction });
    await PartyMemberV13.create({
      partyId: party.id,
      characterId,
      role: "FLEX",
      status: "ACTIVE",
      ready: false,
      contribution: "0",
      joinedAt: new Date(),
    }, { transaction });
    return `已创建匹配队伍 ${party.id}。`;
  }

  private async lockCharacter(characterId: string, transaction: Transaction): Promise<void> {
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
  }
}

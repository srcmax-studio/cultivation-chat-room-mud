import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import {
  MentorRelation,
  Organization,
  OrganizationMember,
} from "../../infrastructure/database/models/V1Models.js";
import type { Currency } from "../../infrastructure/database/models/WalletAccount.js";
import type { LedgerService } from "../economy/LedgerService.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import type { TargetResolver } from "../social/TargetResolver.js";

interface SectData {
  levels: Record<string, number>;
  warehouse: Record<string, number>;
}

const CREATE_COST = 1_000_000n;

function data(value: string): SectData {
  try {
    const parsed = JSON.parse(value) as Partial<SectData>;
    return { levels: parsed.levels ?? {}, warehouse: parsed.warehouse ?? {} };
  } catch {
    return { levels: {}, warehouse: {} };
  }
}

export class OrganizationService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly ledger: LedgerService,
    private readonly inventory: InventoryService,
    private readonly targets: TargetResolver,
  ) {}

  async create(
    characterId: string,
    name: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    if (!/^[\p{L}\p{N}_-]{2,32}$/u.test(name)) {
      throw new CommandError("宗门名称需为 2–32 位文字、数字、下划线或连字符。", "INVALID_SECT_NAME");
    }
    const active = await OrganizationMember.findOne({
      where: { characterId, role: ["OWNER", "ELDER", "MEMBER"] },
      transaction,
    });
    if (active) throw new CommandError("你已经加入宗门。", "SECT_MEMBERSHIP_EXISTS");
    if (await Organization.findOne({ where: { name }, transaction })) {
      throw new CommandError("宗门名称已经存在。", "SECT_NAME_EXISTS");
    }
    const player = await this.ledger.getOrCreateWallet("CHARACTER", characterId, "MUNDANE", transaction);
    const system = await this.ledger.getSystemWallet("MUNDANE", transaction);
    await this.ledger.transfer({
      fromAccountId: player.id,
      toAccountId: system.id,
      currency: "MUNDANE",
      amount: CREATE_COST,
      reason: "SECT_CREATE",
      requestId,
      metadata: { characterId, name },
    }, transaction);
    const organization = await Organization.create({
      type: "SECT",
      name,
      ownerCharacterId: characterId,
      announcement: "新宗门已经在九州灵网登记。",
      facilitiesData: JSON.stringify({ levels: {}, warehouse: {} }),
      status: "ACTIVE",
    }, { transaction });
    await OrganizationMember.create({
      organizationId: organization.id,
      characterId,
      role: "OWNER",
      contribution: "0",
    }, { transaction });
    for (const currency of ["MUNDANE", "SPIRIT_STONE", "SECT_CONTRIBUTION"] as const) {
      await this.ledger.getOrCreateWallet("SECT", organization.id, currency, transaction);
    }
    return `宗门「${name}」创建成功，编号 ${organization.id}。`;
  }

  async status(characterId: string): Promise<string[]> {
    const member = await OrganizationMember.findOne({
      where: { characterId, role: ["OWNER", "ELDER", "MEMBER"] },
    });
    if (!member) return ["尚未加入宗门。"];
    const organization = await Organization.findByPk(member.organizationId);
    if (!organization) return ["宗门记录已进入隔离状态。"];
    const state = data(organization.facilitiesData);
    const members = await OrganizationMember.findAll({
      where: { organizationId: organization.id, role: ["OWNER", "ELDER", "MEMBER"] },
    });
    const characters = await Character.findAll({ where: { id: members.map(item => item.characterId) } });
    const names = new Map(characters.map(character => [character.id, character.name]));
    return [
      `${organization.name}（${organization.id}）`,
      `身份：${member.role} / 公告：${organization.announcement}`,
      `成员：${members.map(item => `${names.get(item.characterId) ?? item.characterId}[${item.role}]`).join("、")}`,
      `设施：${Object.entries(state.levels).map(([id, level]) => `${id} Lv.${level}`).join("、") || "无"}`,
      `仓库：${Object.entries(state.warehouse).map(([id, quantity]) => `${id} x${quantity}`).join("、") || "空"}`,
    ];
  }

  async invite(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const member = await this.requireOfficer(characterId, transaction);
    const target = await this.targets.resolve(query, characterId);
    const existing = await OrganizationMember.findOne({
      where: { organizationId: member.organizationId, characterId: target.id },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (existing) return "该玩家已经是成员或已收到邀请。";
    await OrganizationMember.create({
      organizationId: member.organizationId,
      characterId: target.id,
      role: "INVITED",
      contribution: "0",
    }, { transaction });
    return `已邀请 ${target.name} 加入宗门。`;
  }

  async accept(characterId: string, organizationId: string, transaction: Transaction): Promise<string> {
    const current = await OrganizationMember.findOne({
      where: { characterId, role: ["OWNER", "ELDER", "MEMBER"] },
      transaction,
    });
    if (current) throw new CommandError("你已经加入宗门。", "SECT_MEMBERSHIP_EXISTS");
    const invitation = await OrganizationMember.findOne({
      where: { organizationId, characterId, role: "INVITED" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!invitation) throw new CommandError("没有找到宗门邀请。", "SECT_INVITATION_NOT_FOUND");
    invitation.role = "MEMBER";
    await invitation.save({ transaction });
    return "已经接受宗门邀请。";
  }

  async appoint(characterId: string, query: string, role: string, transaction: Transaction): Promise<string> {
    const owner = await OrganizationMember.findOne({
      where: { characterId, role: "OWNER" },
      transaction,
    });
    if (!owner) throw new CommandError("只有宗主可以任命职位。", "SECT_OWNER_REQUIRED");
    if (!['elder', 'member'].includes(role)) throw new CommandError("职位仅支持 elder 或 member。", "INVALID_SECT_ROLE");
    const target = await this.targets.resolve(query, characterId);
    const member = await OrganizationMember.findOne({
      where: { organizationId: owner.organizationId, characterId: target.id },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!member || member.role === "INVITED") throw new CommandError("目标不是正式宗门成员。", "SECT_MEMBER_NOT_FOUND");
    member.role = role.toUpperCase();
    await member.save({ transaction });
    return `${target.name} 已任命为 ${member.role}。`;
  }

  async upgrade(
    characterId: string,
    facilityQuery: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const member = await this.requireOfficer(characterId, transaction);
    const organization = await Organization.findByPk(member.organizationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!organization) throw new CommandError("宗门不存在。", "SECT_NOT_FOUND");
    const facility = this.catalog.sectFacilities.find(item =>
      [item.id, item.name].some(value => value.toLocaleLowerCase("en-US") === facilityQuery.toLocaleLowerCase("en-US")),
    );
    if (!facility) throw new CommandError("宗门设施不存在。", "FACILITY_NOT_FOUND");
    const state = data(organization.facilitiesData);
    const nextLevel = (state.levels[facility.id] ?? 0) + 1;
    if (nextLevel > facility.maxLevel) return "该设施已经达到最高等级。";
    const cost = facility.costs.find(item => item.level === nextLevel) ?? facility.costs.at(-1);
    if (!cost) throw new CommandError("设施升级成本未配置。", "FACILITY_COST_MISSING");
    const currency = cost.currency as Currency;
    const player = await this.ledger.getOrCreateWallet("CHARACTER", characterId, currency, transaction);
    const sect = await this.ledger.getOrCreateWallet("SECT", organization.id, currency, transaction);
    await this.ledger.transfer({
      fromAccountId: player.id,
      toAccountId: sect.id,
      currency,
      amount: BigInt(cost.amount),
      reason: "SECT_FACILITY_UPGRADE",
      requestId,
      metadata: { characterId, organizationId: organization.id, facilityId: facility.id, level: nextLevel },
    }, transaction);
    state.levels[facility.id] = nextLevel;
    organization.facilitiesData = JSON.stringify(state);
    await organization.save({ transaction });
    return `${facility.name} 已升级到 Lv.${nextLevel}。`;
  }

  async warehouse(
    characterId: string,
    action: "deposit" | "withdraw",
    itemQuery: string,
    quantity: number,
    transaction: Transaction,
  ): Promise<string> {
    const member = action === "withdraw"
      ? await this.requireOfficer(characterId, transaction)
      : await this.requireMember(characterId, transaction);
    const organization = await Organization.findByPk(member.organizationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const item = this.catalog.findItem(itemQuery);
    if (!organization || !character || !item) throw new CommandError("宗门、角色或物品不存在。", "SECT_WAREHOUSE_INVALID");
    const state = data(organization.facilitiesData);
    if (action === "deposit") {
      this.inventory.take(character, item, quantity);
      state.warehouse[item.id] = (state.warehouse[item.id] ?? 0) + quantity;
    } else {
      if ((state.warehouse[item.id] ?? 0) < quantity) throw new CommandError("宗门仓库数量不足。", "SECT_WAREHOUSE_INSUFFICIENT");
      state.warehouse[item.id] -= quantity;
      if (state.warehouse[item.id] === 0) delete state.warehouse[item.id];
      this.inventory.add(character, item, quantity);
    }
    organization.facilitiesData = JSON.stringify(state);
    await Promise.all([organization.save({ transaction }), character.save({ transaction })]);
    return `宗门仓库${action === "deposit" ? "存入" : "取出"}成功：${item.name} x${quantity}。`;
  }

  async mentor(
    characterId: string,
    action: string,
    query: string | undefined,
    requestId: string,
    transaction: Transaction,
  ): Promise<string[]> {
    if (action === "list") {
      const relations = await MentorRelation.findAll({
        where: { mentorId: characterId },
        transaction,
      });
      const asApprentice = await MentorRelation.findAll({
        where: { apprenticeId: characterId },
        transaction,
      });
      return [...relations, ...asApprentice].length
        ? [...relations, ...asApprentice].map(item =>
            `${item.id} / 师父 ${item.mentorId} / 徒弟 ${item.apprenticeId} / ${item.status}`,
          )
        : ["暂无师徒关系。"];
    }
    if (!query) throw new CommandError("请指定玩家或关系编号。", "MENTOR_TARGET_REQUIRED");
    if (action === "propose") {
      const target = await this.targets.resolve(query, characterId);
      const [mentorState, apprenticeState] = await Promise.all([
        CharacterCultivation.findByPk(characterId, { transaction }),
        CharacterCultivation.findByPk(target.id, { transaction }),
      ]);
      const mentorOrder = this.catalog.getRealm(mentorState?.realmId ?? "")?.order ?? 0;
      const apprenticeOrder = this.catalog.getRealm(apprenticeState?.realmId ?? "")?.order ?? 0;
      if (mentorOrder < 2 || mentorOrder <= apprenticeOrder) {
        throw new CommandError("师父至少需达到开脉境且境界高于徒弟。", "MENTOR_REALM_REQUIRED");
      }
      const relation = await MentorRelation.create({
        mentorId: characterId,
        apprenticeId: target.id,
        status: "PENDING",
        requestId,
        acceptedAt: null,
      }, { transaction });
      return [`已向 ${target.name} 发出收徒邀请，编号 ${relation.id}。`];
    }
    const relation = await MentorRelation.findByPk(query, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!relation) throw new CommandError("师徒关系不存在。", "MENTOR_RELATION_NOT_FOUND");
    if (action === "accept") {
      if (relation.apprenticeId !== characterId || relation.status !== "PENDING") {
        throw new CommandError("无法接受该师徒邀请。", "MENTOR_ACCEPT_DENIED");
      }
      relation.status = "ACTIVE";
      relation.acceptedAt = new Date();
    } else if (action === "end") {
      if (![relation.mentorId, relation.apprenticeId].includes(characterId)) {
        throw new CommandError("无法结束他人的师徒关系。", "MENTOR_END_DENIED");
      }
      relation.status = "ENDED";
    } else {
      throw new CommandError("师徒操作仅支持 propose、accept、end、list。", "MENTOR_ACTION_INVALID");
    }
    await relation.save({ transaction });
    return [`师徒关系已更新为 ${relation.status}。`];
  }

  private async requireMember(characterId: string, transaction: Transaction): Promise<OrganizationMember> {
    const member = await OrganizationMember.findOne({
      where: { characterId, role: ["OWNER", "ELDER", "MEMBER"] },
      transaction,
    });
    if (!member) throw new CommandError("你尚未加入宗门。", "SECT_MEMBER_REQUIRED");
    return member;
  }

  private async requireOfficer(characterId: string, transaction: Transaction): Promise<OrganizationMember> {
    const member = await OrganizationMember.findOne({
      where: { characterId, role: ["OWNER", "ELDER"] },
      transaction,
    });
    if (!member) throw new CommandError("该操作需要宗主或长老权限。", "SECT_OFFICER_REQUIRED");
    return member;
  }
}

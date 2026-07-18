import { Op, type Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  ContentCurrency,
  SectPermission,
  SectResearchDefinition,
  SectTaskDefinition,
} from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import {
  MentorRelation,
  Organization,
  OrganizationMember,
} from "../../infrastructure/database/models/V1Models.js";
import {
  SectApplication,
  SectAuditLog,
  SectDiplomacy,
  SectQueueJob,
  SectTaskProgress,
  SectWarehouseEntry,
} from "../../infrastructure/database/models/V13Models.js";
import {
  CURRENCIES,
  type Currency,
} from "../../infrastructure/database/models/WalletAccount.js";
import type { LedgerService } from "../economy/LedgerService.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import type { TargetResolver } from "../social/TargetResolver.js";

interface SectData {
  version: 2;
  levels: Record<string, number>;
  warehouse: Record<string, number>;
  level: number;
  experience: string;
  resources: Record<string, string>;
  research: string[];
}

const CREATE_COST = 1_000_000n;

function data(value: string): SectData {
  try {
    const parsed = JSON.parse(value) as Partial<SectData>;
    return {
      version: 2,
      levels: parsed.levels ?? {},
      warehouse: parsed.warehouse ?? {},
      level: Number.isSafeInteger(parsed.level) && (parsed.level ?? 0) > 0 ? parsed.level! : 1,
      experience: typeof parsed.experience === "string" && /^\d+$/u.test(parsed.experience)
        ? parsed.experience
        : "0",
      resources: parsed.resources ?? {},
      research: Array.isArray(parsed.research) ? parsed.research : [],
    };
  } catch {
    return {
      version: 2,
      levels: {},
      warehouse: {},
      level: 1,
      experience: "0",
      resources: {},
      research: [],
    };
  }
}

const ACTIVE_ROLES = ["OWNER", "ELDER", "STEWARD", "MEMBER"];

function periodKey(period: "DAILY" | "WEEKLY" | "REPEATABLE", now = new Date()): string {
  if (period === "REPEATABLE") return now.toISOString();
  const day = now.toISOString().slice(0, 10);
  if (period === "DAILY") return day;
  const start = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((now.getTime() - start.getTime()) / 86_400_000 + start.getUTCDay() + 1) / 7);
  return `${now.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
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
    const replay = await SectAuditLog.findOne({ where: { requestId: `${requestId}:audit` }, transaction });
    if (replay) {
      const replayData = JSON.parse(replay.data) as { name?: string };
      if (
        replay.action !== "CREATE" ||
        replay.actorCharacterId !== characterId ||
        replayData.name !== name
      ) throw new CommandError("requestId 已用于不同的宗门创建操作。", "IDEMPOTENCY_CONFLICT");
      return `宗门「${name}」创建成功，编号 ${replay.targetId}。`;
    }
    await this.lockCharacter(characterId, transaction);
    const active = await OrganizationMember.findOne({
      where: { characterId, role: ACTIVE_ROLES },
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
      facilitiesData: JSON.stringify(data("{}")),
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
    await this.audit(
      organization.id,
      characterId,
      "CREATE",
      organization.id,
      `${requestId}:audit`,
      { name },
      transaction,
    );
    return `宗门「${name}」创建成功，编号 ${organization.id}。`;
  }

  async status(characterId: string): Promise<string[]> {
    const member = await OrganizationMember.findOne({
      where: { characterId, role: ACTIVE_ROLES },
    });
    if (!member) return ["尚未加入宗门。"];
    const organization = await Organization.findByPk(member.organizationId);
    if (!organization) return ["宗门记录已进入隔离状态。"];
    const state = data(organization.facilitiesData);
    const members = await OrganizationMember.findAll({
      where: { organizationId: organization.id, role: ACTIVE_ROLES },
    });
    const characters = await Character.findAll({ where: { id: members.map(item => item.characterId) } });
    const names = new Map(characters.map(character => [character.id, character.name]));
    return [
      `${organization.name}（${organization.id}）`,
      `等级：Lv.${state.level} / 经验 ${state.experience} / 身份：${member.role}`,
      `公告：${organization.announcement}`,
      `成员：${members.map(item => `${names.get(item.characterId) ?? item.characterId}[${item.role}]`).join("、")}`,
      `设施：${Object.entries(state.levels).map(([id, level]) => `${id} Lv.${level}`).join("、") || "无"}`,
      `仓库：${Object.entries(state.warehouse).map(([id, quantity]) => `${id} x${quantity}`).join("、") || "空"}`,
      `资源：${Object.entries(state.resources).map(([id, amount]) => `${id} ${amount}`).join("、") || "无"}`,
      `研究：${state.research.join("、") || "无"}`,
    ];
  }

  async invite(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const target = await this.targets.resolve(query, characterId);
    await this.lockCharacter(target.id, transaction);
    const member = await this.requirePermission(characterId, "RECRUIT", transaction);
    await this.lockActiveOrganization(member.organizationId, transaction);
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
    await this.lockCharacter(characterId, transaction);
    const current = await OrganizationMember.findOne({
      where: { characterId, role: ACTIVE_ROLES },
      transaction,
    });
    if (current) throw new CommandError("你已经加入宗门。", "SECT_MEMBERSHIP_EXISTS");
    const invitation = await OrganizationMember.findOne({
      where: { organizationId, characterId, role: "INVITED" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!invitation) throw new CommandError("没有找到宗门邀请。", "SECT_INVITATION_NOT_FOUND");
    await this.assertMemberCapacity(organizationId, transaction);
    invitation.role = "MEMBER";
    await invitation.save({ transaction });
    return "已经接受宗门邀请。";
  }

  async appoint(characterId: string, query: string, role: string, transaction: Transaction): Promise<string> {
    const roleId = role.toUpperCase();
    if (!this.catalog.findSectRole(roleId) && !["ELDER", "STEWARD", "MEMBER"].includes(roleId)) {
      throw new CommandError("职位不存在。", "INVALID_SECT_ROLE");
    }
    const target = await this.targets.resolve(query, characterId);
    await this.lockCharacter(target.id, transaction);
    const owner = await this.requirePermission(characterId, "APPOINT", transaction);
    await this.lockActiveOrganization(owner.organizationId, transaction);
    const member = await OrganizationMember.findOne({
      where: { organizationId: owner.organizationId, characterId: target.id },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!member || member.role === "INVITED") throw new CommandError("目标不是正式宗门成员。", "SECT_MEMBER_NOT_FOUND");
    if (member.role === "OWNER") throw new CommandError("不能通过任命操作变更宗主。", "SECT_OWNER_ROLE_LOCKED");
    member.role = roleId;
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
    if (!organization || organization.status !== "ACTIVE") {
      throw new CommandError("宗门当前已暂停或解散。", "SECT_NOT_ACTIVE");
    }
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
      ? await this.requirePermission(characterId, "WAREHOUSE_WITHDRAW", transaction)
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
    if (!organization || organization.status !== "ACTIVE" || !character || !item) {
      throw new CommandError("宗门、角色或物品不存在，或宗门当前不可操作。", "SECT_WAREHOUSE_INVALID");
    }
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
    await Promise.all([
      organization.save({ transaction }),
      character.save({ transaction }),
      SectWarehouseEntry.create({
        organizationId: organization.id,
        characterId,
        action: action === "deposit" ? "DEPOSIT" : "WITHDRAW",
        itemId: item.id,
        quantity,
        balanceAfter: state.warehouse[item.id] ?? 0,
        createdAt: new Date(),
      }, { transaction }),
      this.audit(
        organization.id,
        characterId,
        action === "deposit" ? "WAREHOUSE_DEPOSIT" : "WAREHOUSE_WITHDRAW",
        item.id,
        null,
        { quantity, balanceAfter: state.warehouse[item.id] ?? 0 },
        transaction,
      ),
    ]);
    return `宗门仓库${action === "deposit" ? "存入" : "取出"}成功：${item.name} x${quantity}。`;
  }

  async directory(): Promise<string[]> {
    const organizations = await Organization.findAll({
      where: { type: "SECT", status: "ACTIVE" },
      order: [["createdAt", "ASC"]],
    });
    return organizations.length
      ? Promise.all(organizations.map(async organization => {
          const state = data(organization.facilitiesData);
          const members = await OrganizationMember.count({
            where: { organizationId: organization.id, role: ACTIVE_ROLES },
          });
          const limit = this.catalog.sectLevel(state.level)?.memberLimit ?? 50;
          return `${organization.id} / ${organization.name} / Lv.${state.level} / 成员 ${members}/${limit}`;
        }))
      : ["当前没有开放宗门。"];
  }

  async apply(
    characterId: string,
    organizationQuery: string,
    message: string,
    transaction: Transaction,
  ): Promise<string> {
    await this.lockCharacter(characterId, transaction);
    const existingMember = await OrganizationMember.findOne({
      where: { characterId, role: ACTIVE_ROLES },
      transaction,
    });
    if (existingMember) throw new CommandError("你已经加入宗门。", "SECT_MEMBERSHIP_EXISTS");
    const organization = await this.findOrganization(organizationQuery, transaction);
    await this.assertMemberCapacity(organization.id, transaction);
    const existing = await SectApplication.findOne({
      where: { organizationId: organization.id, characterId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (existing?.status === "PENDING") return `入门申请已经提交，编号 ${existing.id}。`;
    const application = existing ?? SectApplication.build({
      organizationId: organization.id,
      characterId,
    });
    application.status = "PENDING";
    application.message = message.slice(0, 500);
    application.reviewedBy = null;
    application.reviewedAt = null;
    await application.save({ transaction });
    await this.audit(organization.id, characterId, "APPLICATION_SUBMIT", application.id, null, {}, transaction);
    return `入门申请已经提交，编号 ${application.id}。`;
  }

  async applications(characterId: string, transaction: Transaction): Promise<string[]> {
    const member = await this.requirePermission(characterId, "RECRUIT", transaction);
    const applications = await SectApplication.findAll({
      where: { organizationId: member.organizationId, status: "PENDING" },
      order: [["createdAt", "ASC"]],
      transaction,
    });
    const characters = await Character.findAll({
      where: { id: applications.map(application => application.characterId) },
      transaction,
    });
    const names = new Map(characters.map(character => [character.id, character.name]));
    return applications.length
      ? applications.map(application =>
          `${application.id} / ${names.get(application.characterId) ?? application.characterId} / ${application.message || "无附言"}`,
        )
      : ["没有待审核的入门申请。"];
  }

  async reviewApplication(
    characterId: string,
    applicationId: string,
    approve: boolean,
    transaction: Transaction,
  ): Promise<string> {
    const pending = await SectApplication.findByPk(applicationId, { transaction });
    if (!pending || pending.status !== "PENDING") {
      throw new CommandError("入门申请不存在或已经处理。", "SECT_APPLICATION_NOT_PENDING");
    }
    await this.lockCharacter(pending.characterId, transaction);
    const reviewer = await this.requirePermission(characterId, "RECRUIT", transaction);
    const application = await SectApplication.findOne({
      where: { id: applicationId, organizationId: reviewer.organizationId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!application || application.status !== "PENDING") {
      throw new CommandError("入门申请不存在或已经处理。", "SECT_APPLICATION_NOT_PENDING");
    }
    if (approve) {
      await this.assertMemberCapacity(reviewer.organizationId, transaction);
      const active = await OrganizationMember.findOne({
        where: { characterId: application.characterId, role: ACTIVE_ROLES },
        transaction,
      });
      if (active) throw new CommandError("申请人已经加入其他宗门。", "SECT_MEMBERSHIP_EXISTS");
      const membership = await OrganizationMember.findOne({
        where: { organizationId: reviewer.organizationId, characterId: application.characterId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (membership) {
        membership.role = "MEMBER";
        await membership.save({ transaction });
      } else {
        await OrganizationMember.create({
          organizationId: reviewer.organizationId,
          characterId: application.characterId,
          role: "MEMBER",
          contribution: "0",
        }, { transaction });
      }
    }
    application.status = approve ? "APPROVED" : "REJECTED";
    application.reviewedBy = characterId;
    application.reviewedAt = new Date();
    await application.save({ transaction });
    await this.audit(
      reviewer.organizationId,
      characterId,
      approve ? "APPLICATION_APPROVE" : "APPLICATION_REJECT",
      application.characterId,
      null,
      { applicationId },
      transaction,
    );
    return approve ? "入门申请已批准。" : "入门申请已拒绝。";
  }

  async leave(characterId: string, transaction: Transaction): Promise<string> {
    const member = await this.requireMember(characterId, transaction);
    if (member.role === "OWNER") throw new CommandError("宗主必须先解散宗门或转移治理职责。", "SECT_OWNER_CANNOT_LEAVE");
    member.role = "LEFT";
    await member.save({ transaction });
    await this.audit(member.organizationId, characterId, "MEMBER_LEAVE", characterId, null, {}, transaction);
    return "已退出宗门，历史贡献和审计记录保留。";
  }

  async disband(
    characterId: string,
    confirmation: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const replay = await SectAuditLog.findOne({ where: { requestId: `${requestId}:audit` }, transaction });
    if (replay) {
      if (
        replay.action !== "DISBAND" ||
        replay.actorCharacterId !== characterId ||
        replay.targetId !== confirmation
      ) throw new CommandError("requestId 已用于不同的宗门操作。", "IDEMPOTENCY_CONFLICT");
      return (JSON.parse(replay.data) as { message?: string }).message ?? "宗门已经解散。";
    }
    const member = await this.requirePermission(characterId, "DISBAND", transaction);
    const organization = await Organization.findByPk(member.organizationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!organization || organization.status !== "ACTIVE") return "宗门已经解散。";
    if (member.role !== "OWNER" || confirmation !== organization.id) {
      throw new CommandError("解散宗门需要宗主精确确认宗门编号。", "SECT_DISBAND_CONFIRMATION");
    }
    const message = `宗门「${organization.name}」已解散，账本与审计记录保留。`;
    await this.audit(
      organization.id,
      characterId,
      "DISBAND",
      organization.id,
      `${requestId}:audit`,
      { message },
      transaction,
    );
    organization.status = "DISBANDED";
    await Promise.all([
      organization.save({ transaction }),
      OrganizationMember.update({ role: "LEFT" }, {
        where: { organizationId: organization.id, role: ACTIVE_ROLES },
        transaction,
      }),
      SectQueueJob.update({ status: "CANCELLED", settledAt: new Date() }, {
        where: { organizationId: organization.id, status: "ACTIVE" },
        transaction,
      }),
    ]);
    return message;
  }

  async announce(
    characterId: string,
    announcement: string,
    transaction: Transaction,
  ): Promise<string> {
    const member = await this.requirePermission(characterId, "ANNOUNCE", transaction);
    const organization = await Organization.findByPk(member.organizationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!organization || organization.status !== "ACTIVE") {
      throw new CommandError("宗门当前已暂停或解散。", "SECT_NOT_ACTIVE");
    }
    organization.announcement = announcement.slice(0, 1_000);
    await organization.save({ transaction });
    await this.audit(organization.id, characterId, "ANNOUNCE", null, null, {}, transaction);
    return "宗门公告已更新。";
  }

  async contribute(
    characterId: string,
    currency: ContentCurrency,
    amount: bigint,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    if (!CURRENCIES.includes(currency as Currency) || amount < 1n) {
      throw new CommandError("贡献货币或数量无效。", "SECT_CONTRIBUTION_INVALID");
    }
    const replay = await SectAuditLog.findOne({ where: { requestId: `${requestId}:audit` }, transaction });
    if (replay) {
      const replayData = JSON.parse(replay.data) as { amount?: string; message?: string };
      if (
        replay.action !== "CONTRIBUTE" ||
        replay.actorCharacterId !== characterId ||
        replay.targetId !== currency ||
        replayData.amount !== amount.toString()
      ) throw new CommandError("requestId 已用于不同的宗门贡献。", "IDEMPOTENCY_CONFLICT");
      return replayData.message ?? "宗门贡献已经完成。";
    }
    const member = await this.requireMember(characterId, transaction);
    const organization = await Organization.findByPk(member.organizationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!organization || organization.status !== "ACTIVE") {
      throw new CommandError("宗门当前已暂停或解散。", "SECT_NOT_ACTIVE");
    }
    const player = await this.ledger.getOrCreateWallet("CHARACTER", characterId, currency as Currency, transaction);
    const sect = await this.ledger.getOrCreateWallet("SECT", organization.id, currency as Currency, transaction);
    await this.ledger.transfer({
      fromAccountId: player.id,
      toAccountId: sect.id,
      currency: currency as Currency,
      amount,
      reason: "SECT_CONTRIBUTION",
      requestId,
      metadata: { characterId, organizationId: organization.id },
    }, transaction);
    const state = data(organization.facilitiesData);
    state.experience = (BigInt(state.experience) + amount).toString();
    state.resources[currency] = (BigInt(state.resources[currency] ?? "0") + amount).toString();
    this.updateLevel(state);
    member.contribution = (BigInt(member.contribution) + amount).toString();
    organization.facilitiesData = JSON.stringify(state);
    const message = `宗门贡献成功：${amount} ${currency}，宗门现为 Lv.${state.level}。`;
    await Promise.all([
      member.save({ transaction }),
      organization.save({ transaction }),
      this.audit(
        organization.id,
        characterId,
        "CONTRIBUTE",
        currency,
        `${requestId}:audit`,
        { amount: amount.toString(), message },
        transaction,
      ),
    ]);
    await this.advanceTaskEvent(
      organization,
      member,
      "CONTRIBUTION",
      currency,
      Number(amount > BigInt(Number.MAX_SAFE_INTEGER) ? BigInt(Number.MAX_SAFE_INTEGER) : amount),
      transaction,
    );
    return message;
  }

  async startFacilityBuild(
    characterId: string,
    query: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const replay = await SectQueueJob.findOne({ where: { requestId }, transaction });
    if (replay) {
      const snapshot = JSON.parse(replay.snapshotData) as {
        actorCharacterId?: string;
        facility?: { name: string };
        nextLevel?: number;
      };
      if (
        replay.kind !== "FACILITY" ||
        replay.definitionId !== (this.findFacility(query)?.id ?? query) ||
        snapshot.actorCharacterId !== characterId
      ) {
        throw new CommandError("requestId 已用于不同的宗门队列。", "IDEMPOTENCY_CONFLICT");
      }
      return snapshot.facility && snapshot.nextLevel
        ? `设施建设已排队：${snapshot.facility.name} Lv.${snapshot.nextLevel}，任务 ${replay.id}。`
        : `设施建设已经排队，任务 ${replay.id}。`;
    }
    const member = await this.requirePermission(characterId, "BUILD", transaction);
    const organization = await Organization.findByPk(member.organizationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const facility = this.findFacility(query);
    if (!organization || organization.status !== "ACTIVE" || !facility) {
      throw new CommandError("宗门或设施不存在，或宗门当前不可操作。", "FACILITY_NOT_FOUND");
    }
    if (await SectQueueJob.findOne({
      where: { organizationId: organization.id, kind: "FACILITY", status: "ACTIVE" },
      transaction,
    })) throw new CommandError("已有设施建设任务进行中。", "SECT_BUILD_QUEUE_BUSY");
    const state = data(organization.facilitiesData);
    if (state.level < (facility.levelRequired ?? 1)) throw new CommandError("宗门等级不足。", "SECT_LEVEL_REQUIRED");
    const nextLevel = (state.levels[facility.id] ?? 0) + 1;
    if (nextLevel > facility.maxLevel) throw new CommandError("设施已经达到最高等级。", "FACILITY_MAX_LEVEL");
    const slotLimit = this.catalog.sectLevel(state.level)?.facilitySlots ?? Number.MAX_SAFE_INTEGER;
    if (nextLevel === 1 && Object.values(state.levels).filter(level => level > 0).length >= slotLimit) {
      throw new CommandError("当前宗门等级的设施槽位已满。", "SECT_FACILITY_SLOTS_FULL");
    }
    const cost = facility.costs.find(candidate => candidate.level === nextLevel) ?? facility.costs.at(-1);
    if (!cost) throw new CommandError("设施升级成本未配置。", "FACILITY_COST_MISSING");
    await this.paySectCost(organization.id, cost.currency as Currency, BigInt(cost.amount), requestId, "SECT_BUILD", transaction);
    const startedAt = new Date();
    const job = await SectQueueJob.create({
      organizationId: organization.id,
      kind: "FACILITY",
      definitionId: facility.id,
      requestId,
      status: "ACTIVE",
      snapshotData: JSON.stringify({ facility, nextLevel, actorCharacterId: characterId }),
      resultData: null,
      startedAt,
      completesAt: new Date(startedAt.getTime() + (facility.buildMinutes ?? 1) * 60_000),
      settledAt: null,
    }, { transaction });
    await this.audit(organization.id, characterId, "BUILD_START", facility.id, `${requestId}:audit`, { jobId: job.id }, transaction);
    return `设施建设已排队：${facility.name} Lv.${nextLevel}，任务 ${job.id}。`;
  }

  async startResearch(
    characterId: string,
    query: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const replay = await SectQueueJob.findOne({ where: { requestId }, transaction });
    if (replay) {
      const snapshot = JSON.parse(replay.snapshotData) as {
        actorCharacterId?: string;
        research?: { name: string };
      };
      if (
        replay.kind !== "RESEARCH" ||
        replay.definitionId !== (this.catalog.findSectResearch(query)?.id ?? query) ||
        snapshot.actorCharacterId !== characterId
      ) {
        throw new CommandError("requestId 已用于不同的宗门队列。", "IDEMPOTENCY_CONFLICT");
      }
      return snapshot.research
        ? `宗门研究已排队：${snapshot.research.name}，任务 ${replay.id}。`
        : `宗门研究已经排队，任务 ${replay.id}。`;
    }
    const member = await this.requirePermission(characterId, "RESEARCH", transaction);
    const organization = await Organization.findByPk(member.organizationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const research = this.catalog.findSectResearch(query);
    if (!organization || organization.status !== "ACTIVE" || !research) {
      throw new CommandError("宗门或研究不存在，或宗门当前不可操作。", "SECT_RESEARCH_NOT_FOUND");
    }
    if (await SectQueueJob.findOne({
      where: { organizationId: organization.id, kind: "RESEARCH", status: "ACTIVE" },
      transaction,
    })) throw new CommandError("已有宗门研究进行中。", "SECT_RESEARCH_QUEUE_BUSY");
    const state = data(organization.facilitiesData);
    this.assertResearchAvailable(state, research);
    for (const [index, cost] of research.costs.entries()) {
      await this.paySectCost(
        organization.id,
        cost.currency as Currency,
        BigInt(cost.amount),
        `${requestId}:${index}`,
        "SECT_RESEARCH",
        transaction,
      );
    }
    const startedAt = new Date();
    const job = await SectQueueJob.create({
      organizationId: organization.id,
      kind: "RESEARCH",
      definitionId: research.id,
      requestId,
      status: "ACTIVE",
      snapshotData: JSON.stringify({ research, actorCharacterId: characterId }),
      resultData: null,
      startedAt,
      completesAt: new Date(startedAt.getTime() + research.durationMinutes * 60_000),
      settledAt: null,
    }, { transaction });
    await this.audit(organization.id, characterId, "RESEARCH_START", research.id, `${requestId}:audit`, { jobId: job.id }, transaction);
    return `宗门研究已排队：${research.name}，任务 ${job.id}。`;
  }

  async queueStatus(characterId: string): Promise<string[]> {
    const member = await this.requireMemberRead(characterId);
    const jobs = await SectQueueJob.findAll({
      where: { organizationId: member.organizationId },
      order: [["createdAt", "DESC"]],
      limit: 20,
    });
    return jobs.length
      ? jobs.map(job =>
          `${job.id} / ${job.kind} / ${job.definitionId} / ${job.status} / 完成时间 ${job.completesAt.toLocaleString()}`,
        )
      : ["宗门建设与研究队列为空。"];
  }

  async settleQueue(
    characterId: string,
    jobId: string,
    transaction: Transaction,
  ): Promise<string> {
    const member = await this.requireMember(characterId, transaction);
    const organization = await this.lockActiveOrganization(member.organizationId, transaction);
    const job = await SectQueueJob.findOne({
      where: { id: jobId, organizationId: member.organizationId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!job) throw new CommandError("队列任务不存在。", "SECT_QUEUE_NOT_FOUND");
    this.assertPermission(member, job.kind === "FACILITY" ? "BUILD" : "RESEARCH");
    if (job.status === "COMPLETED") return job.resultData ?? "队列任务已经完成。";
    if (job.status !== "ACTIVE") throw new CommandError("队列任务已经取消。", "SECT_QUEUE_CANCELLED");
    if (job.completesAt > new Date()) throw new CommandError("队列任务尚未完成。", "SECT_QUEUE_NOT_READY");
    const state = data(organization.facilitiesData);
    let message: string;
    if (job.kind === "FACILITY") {
      const snapshot = JSON.parse(job.snapshotData) as { facility: { id: string; name: string }; nextLevel: number };
      state.levels[snapshot.facility.id] = snapshot.nextLevel;
      message = `${snapshot.facility.name} 已完成建设，达到 Lv.${snapshot.nextLevel}。`;
    } else {
      const snapshot = JSON.parse(job.snapshotData) as { research: SectResearchDefinition };
      if (!state.research.includes(snapshot.research.id)) state.research.push(snapshot.research.id);
      message = `宗门研究「${snapshot.research.name}」已经完成。`;
    }
    organization.facilitiesData = JSON.stringify(state);
    job.status = "COMPLETED";
    job.resultData = message;
    job.settledAt = new Date();
    await Promise.all([
      organization.save({ transaction }),
      job.save({ transaction }),
      this.audit(
        organization.id,
        characterId,
        `${job.kind}_COMPLETE`,
        job.definitionId,
        `${job.requestId}:settle-audit`,
        { jobId: job.id },
        transaction,
      ),
    ]);
    return message;
  }

  async taskList(characterId: string): Promise<string[]> {
    const member = await this.requireMemberRead(characterId);
    const organization = await Organization.findByPk(member.organizationId);
    if (!organization) return ["宗门不存在。"];
    const state = data(organization.facilitiesData);
    const progress = await SectTaskProgress.findAll({
      where: { organizationId: organization.id },
      order: [["createdAt", "DESC"]],
      limit: 20,
    });
    return [
      ...this.catalog.sectTasks
        .filter(task => task.levelRequired <= state.level)
        .map(task => `可开启 ${task.id} / ${task.name} / ${task.objective.type} ${task.objective.amount}`),
      ...progress.map(item => `${item.id} / ${item.taskId} / ${item.status} / ${item.progress}`),
    ];
  }

  async researchList(characterId: string): Promise<string[]> {
    const member = await this.requireMemberRead(characterId);
    const organization = await Organization.findByPk(member.organizationId);
    if (!organization) return ["宗门不存在。"];
    const state = data(organization.facilitiesData);
    return this.catalog.sectResearch
      .filter(research => research.levelRequired <= state.level)
      .map(research =>
        `${research.id} / ${research.name} / ` +
        `${state.research.includes(research.id) ? "已完成" : "可研究"} / ${research.durationMinutes} 分钟`,
      );
  }

  async startTask(
    characterId: string,
    query: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const member = await this.requirePermission(characterId, "TASK_MANAGE", transaction);
    const organization = await Organization.findByPk(member.organizationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const task = this.catalog.findSectTask(query);
    if (!organization || organization.status !== "ACTIVE" || !task) {
      throw new CommandError("宗门或任务不存在，或宗门当前不可操作。", "SECT_TASK_NOT_FOUND");
    }
    const state = data(organization.facilitiesData);
    if (state.level < task.levelRequired) throw new CommandError("宗门等级不足。", "SECT_LEVEL_REQUIRED");
    const key = task.period === "REPEATABLE" ? requestId : periodKey(task.period);
    const [progress, created] = await SectTaskProgress.findOrCreate({
      where: { organizationId: organization.id, taskId: task.id, periodKey: key },
      defaults: {
        organizationId: organization.id,
        taskId: task.id,
        periodKey: key,
        status: "ACTIVE",
        progress: 0,
        contributorsData: "{}",
        rewardData: null,
        startedAt: new Date(),
        completedAt: null,
      },
      transaction,
    });
    if (!created) return `宗门任务已经存在，编号 ${progress.id}。`;
    await this.audit(organization.id, characterId, "TASK_START", task.id, `${requestId}:audit`, { progressId: progress.id }, transaction);
    return `宗门任务「${task.name}」已开启，编号 ${progress.id}。`;
  }

  async contributeTaskItem(
    characterId: string,
    taskQuery: string,
    quantity: number,
    transaction: Transaction,
  ): Promise<string> {
    const member = await this.requireMember(characterId, transaction);
    const organization = await this.lockActiveOrganization(member.organizationId, transaction);
    const task = this.catalog.findSectTask(taskQuery);
    if (!task || task.objective.type !== "ITEM" || !task.objective.targetId) {
      throw new CommandError("该宗门任务不接收物品。", "SECT_TASK_ITEM_INVALID");
    }
    const progress = await SectTaskProgress.findOne({
      where: { organizationId: member.organizationId, taskId: task.id, status: "ACTIVE" },
      order: [["createdAt", "DESC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!progress) throw new CommandError("宗门任务尚未开启。", "SECT_TASK_NOT_ACTIVE");
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const item = this.catalog.findItem(task.objective.targetId);
    const accepted = Math.min(quantity, task.objective.amount - progress.progress);
    if (!character || !item || accepted < 1) throw new CommandError("物品、数量或任务进度无效。", "SECT_TASK_ITEM_INVALID");
    this.inventory.take(character, item, accepted);
    await character.save({ transaction });
    await this.advanceProgress(organization, member, progress, task, accepted, transaction);
    return `宗门任务提交 ${item.name} x${accepted}，进度 ${progress.progress}/${task.objective.amount}。`;
  }

  async recordTaskEvent(
    characterId: string,
    type: "RAID" | "WORLD_EVENT",
    targetId: string,
    amount: number,
    transaction: Transaction,
  ): Promise<void> {
    const member = await OrganizationMember.findOne({
      where: { characterId, role: ACTIVE_ROLES },
      transaction,
    });
    if (!member) return;
    const organization = await Organization.findByPk(member.organizationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!organization || organization.status !== "ACTIVE") return;
    await this.advanceTaskEvent(organization, member, type, targetId, amount, transaction);
  }

  async diplomacyList(characterId: string): Promise<string[]> {
    const member = await this.requireMemberRead(characterId);
    const rows = await SectDiplomacy.findAll({
      where: {
        [Op.or]: [
          { leftOrganizationId: member.organizationId },
          { rightOrganizationId: member.organizationId },
        ],
      },
      order: [["updatedAt", "DESC"]],
    });
    return rows.length
      ? rows.map(row =>
          `${row.id} / ${row.leftOrganizationId} ↔ ${row.rightOrganizationId} / ${row.relation} / ${row.status}`,
        )
      : ["暂无宗门外交记录。"];
  }

  async proposeDiplomacy(
    characterId: string,
    targetQuery: string,
    relationText: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const member = await this.requirePermission(characterId, "DIPLOMACY", transaction);
    const target = await this.findOrganization(targetQuery, transaction);
    if (target.id === member.organizationId) throw new CommandError("不能与本宗门建立外交。", "SECT_DIPLOMACY_SELF");
    const relation = relationText.toUpperCase() as SectDiplomacy["relation"];
    if (!["ALLIANCE", "FRIENDLY", "NEUTRAL", "HOSTILE"].includes(relation)) {
      throw new CommandError("外交关系仅支持 alliance、friendly、neutral、hostile。", "SECT_DIPLOMACY_INVALID");
    }
    const [left, right] = [member.organizationId, target.id].sort();
    const existing = await SectDiplomacy.findOne({
      where: { leftOrganizationId: left, rightOrganizationId: right },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const row = existing ?? SectDiplomacy.build({
      leftOrganizationId: left,
      rightOrganizationId: right,
    });
    row.relation = relation;
    row.status = ["HOSTILE", "NEUTRAL"].includes(relation) ? "ACTIVE" : "PROPOSED";
    row.initiatedBy = member.organizationId;
    row.requestId = requestId;
    await row.save({ transaction });
    await this.audit(member.organizationId, characterId, "DIPLOMACY_PROPOSE", target.id, `${requestId}:audit`, { relation }, transaction);
    return `外交关系 ${relation} 已${row.status === "ACTIVE" ? "生效" : "提交对方确认"}，编号 ${row.id}。`;
  }

  async respondDiplomacy(
    characterId: string,
    diplomacyId: string,
    accept: boolean,
    transaction: Transaction,
  ): Promise<string> {
    const member = await this.requirePermission(characterId, "DIPLOMACY", transaction);
    const row = await SectDiplomacy.findByPk(diplomacyId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row || row.status !== "PROPOSED" || row.initiatedBy === member.organizationId ||
      ![row.leftOrganizationId, row.rightOrganizationId].includes(member.organizationId)) {
      throw new CommandError("没有可处理的外交提案。", "SECT_DIPLOMACY_NOT_PENDING");
    }
    row.status = accept ? "ACTIVE" : "REJECTED";
    await row.save({ transaction });
    await this.audit(member.organizationId, characterId, accept ? "DIPLOMACY_ACCEPT" : "DIPLOMACY_REJECT", row.id, null, {}, transaction);
    return accept ? "外交提案已生效。" : "外交提案已拒绝。";
  }

  async logs(characterId: string): Promise<string[]> {
    const member = await this.requireMemberRead(characterId);
    const rows = await SectAuditLog.findAll({
      where: { organizationId: member.organizationId },
      order: [["createdAt", "DESC"]],
      limit: 50,
    });
    return rows.length
      ? rows.map(row =>
          `${row.createdAt.toISOString()} / ${row.action} / actor=${row.actorCharacterId ?? "SYSTEM"} / target=${row.targetId ?? "-"}`,
        )
      : ["宗门日志为空。"];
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

  private async advanceTaskEvent(
    organization: Organization,
    member: OrganizationMember,
    type: SectTaskDefinition["objective"]["type"],
    targetId: string,
    amount: number,
    transaction: Transaction,
  ): Promise<void> {
    const progressRows = await SectTaskProgress.findAll({
      where: { organizationId: organization.id, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    for (const progress of progressRows) {
      const task = this.catalog.findSectTask(progress.taskId);
      if (
        !task ||
        task.objective.type !== type ||
        (task.objective.targetId && task.objective.targetId !== targetId)
      ) continue;
      await this.advanceProgress(organization, member, progress, task, amount, transaction);
    }
  }

  private async advanceProgress(
    organization: Organization,
    member: OrganizationMember,
    progress: SectTaskProgress,
    task: SectTaskDefinition,
    amount: number,
    transaction: Transaction,
  ): Promise<void> {
    if (progress.status !== "ACTIVE" || amount < 1) return;
    const accepted = Math.min(amount, task.objective.amount - progress.progress);
    if (accepted < 1) return;
    const contributors = JSON.parse(progress.contributorsData) as Record<string, number>;
    contributors[member.characterId] = (contributors[member.characterId] ?? 0) + accepted;
    progress.progress += accepted;
    progress.contributorsData = JSON.stringify(contributors);
    if (progress.progress >= task.objective.amount) {
      const state = data(organization.facilitiesData);
      state.experience = (BigInt(state.experience) + BigInt(task.reward.experience)).toString();
      for (const [resource, reward] of Object.entries(task.reward.resources ?? {})) {
        state.resources[resource] = (BigInt(state.resources[resource] ?? "0") + BigInt(reward)).toString();
      }
      this.updateLevel(state);
      member.contribution = (BigInt(member.contribution) + BigInt(task.reward.contribution)).toString();
      if (BigInt(task.reward.contribution) > 0n) {
        const player = await this.ledger.getOrCreateWallet(
          "CHARACTER",
          member.characterId,
          "SECT_CONTRIBUTION",
          transaction,
        );
        const system = await this.ledger.getSystemWallet("SECT_CONTRIBUTION", transaction);
        await this.ledger.transfer({
          fromAccountId: system.id,
          toAccountId: player.id,
          currency: "SECT_CONTRIBUTION",
          amount: BigInt(task.reward.contribution),
          reason: "SECT_TASK_REWARD",
          requestId: `sect-task:${progress.id}:reward`,
          metadata: { organizationId: organization.id, taskId: task.id },
        }, transaction);
      }
      organization.facilitiesData = JSON.stringify(state);
      progress.status = "COMPLETED";
      progress.completedAt = new Date();
      progress.rewardData = JSON.stringify(task.reward);
      await this.audit(
        organization.id,
        member.characterId,
        "TASK_COMPLETE",
        task.id,
        `sect-task:${progress.id}:audit`,
        { contributors },
        transaction,
      );
    }
    await Promise.all([
      progress.save({ transaction }),
      member.save({ transaction }),
      organization.save({ transaction }),
    ]);
  }

  private updateLevel(state: SectData): void {
    const experience = BigInt(state.experience);
    for (const definition of this.catalog.sectLevels) {
      if (experience >= BigInt(definition.experienceRequired)) state.level = definition.level;
    }
  }

  private async paySectCost(
    organizationId: string,
    currency: Currency,
    amount: bigint,
    requestId: string,
    reason: string,
    transaction: Transaction,
  ): Promise<void> {
    const sect = await this.ledger.getOrCreateWallet("SECT", organizationId, currency, transaction);
    const system = await this.ledger.getSystemWallet(currency, transaction);
    await this.ledger.transfer({
      fromAccountId: sect.id,
      toAccountId: system.id,
      currency,
      amount,
      reason,
      requestId,
      metadata: { organizationId },
    }, transaction);
  }

  private assertResearchAvailable(state: SectData, research: SectResearchDefinition): void {
    if (state.level < research.levelRequired) throw new CommandError("宗门等级不足。", "SECT_LEVEL_REQUIRED");
    if (state.research.includes(research.id)) throw new CommandError("该研究已经完成。", "SECT_RESEARCH_COMPLETED");
    if (research.prerequisites.some(id => !state.research.includes(id))) {
      throw new CommandError("宗门研究前置未完成。", "SECT_RESEARCH_PREREQUISITE");
    }
  }

  private findFacility(query: string) {
    const normalized = query.toLocaleLowerCase("en-US");
    return this.catalog.sectFacilities.find(item =>
      [item.id, item.name].some(value => value.toLocaleLowerCase("en-US") === normalized),
    );
  }

  private async findOrganization(query: string, transaction?: Transaction): Promise<Organization> {
    const organization = await Organization.findOne({
      where: {
        type: "SECT",
        status: "ACTIVE",
        [Op.or]: [{ id: query }, { name: query }],
      },
      transaction,
    });
    if (!organization) throw new CommandError("宗门不存在。", "SECT_NOT_FOUND");
    return organization;
  }

  private async assertMemberCapacity(organizationId: string, transaction: Transaction): Promise<void> {
    const organization = await Organization.findByPk(organizationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!organization || organization.status !== "ACTIVE") throw new CommandError("宗门不存在。", "SECT_NOT_FOUND");
    const state = data(organization.facilitiesData);
    const limit = this.catalog.sectLevel(state.level)?.memberLimit ?? 50;
    const count = await OrganizationMember.count({
      where: { organizationId, role: ACTIVE_ROLES },
      transaction,
    });
    if (count >= limit) throw new CommandError("宗门成员已满。", "SECT_MEMBER_LIMIT");
  }

  private async requireMemberRead(characterId: string): Promise<OrganizationMember> {
    const member = await OrganizationMember.findOne({
      where: { characterId, role: ACTIVE_ROLES },
    });
    if (!member) throw new CommandError("你尚未加入宗门。", "SECT_MEMBER_REQUIRED");
    return member;
  }

  private async requirePermission(
    characterId: string,
    permission: SectPermission,
    transaction: Transaction,
  ): Promise<OrganizationMember> {
    const member = await this.requireMember(characterId, transaction);
    this.assertPermission(member, permission);
    return member;
  }

  private assertPermission(member: OrganizationMember, permission: SectPermission): void {
    const configured = this.catalog.findSectRole(member.role);
    const fallback: Record<string, SectPermission[]> = {
      OWNER: [
        "RECRUIT", "APPOINT", "ANNOUNCE", "WAREHOUSE_WITHDRAW", "BUILD",
        "RESEARCH", "TASK_MANAGE", "DIPLOMACY", "DISBAND",
      ],
      ELDER: [
        "RECRUIT", "ANNOUNCE", "WAREHOUSE_WITHDRAW", "BUILD", "RESEARCH",
        "TASK_MANAGE", "DIPLOMACY",
      ],
      STEWARD: ["RECRUIT", "ANNOUNCE", "WAREHOUSE_WITHDRAW", "TASK_MANAGE"],
    };
    if (!(configured?.permissions ?? fallback[member.role] ?? []).includes(permission)) {
      throw new CommandError(`宗门职位缺少 ${permission} 权限。`, "SECT_PERMISSION_DENIED");
    }
  }

  private async audit(
    organizationId: string,
    actorCharacterId: string | null,
    action: string,
    targetId: string | null,
    requestId: string | null,
    metadata: Record<string, unknown>,
    transaction: Transaction,
  ): Promise<void> {
    if (requestId && await SectAuditLog.findOne({ where: { requestId }, transaction })) return;
    await SectAuditLog.create({
      organizationId,
      actorCharacterId,
      action,
      targetId,
      requestId,
      data: JSON.stringify(metadata),
      createdAt: new Date(),
    }, { transaction });
  }

  private async requireMember(characterId: string, transaction: Transaction): Promise<OrganizationMember> {
    const member = await OrganizationMember.findOne({
      where: { characterId, role: ACTIVE_ROLES },
      transaction,
    });
    if (!member) throw new CommandError("你尚未加入宗门。", "SECT_MEMBER_REQUIRED");
    const organization = await Organization.findByPk(member.organizationId, { transaction });
    if (!organization || organization.status !== "ACTIVE") {
      throw new CommandError("宗门当前已暂停或解散。", "SECT_NOT_ACTIVE");
    }
    return member;
  }

  private async requireOfficer(characterId: string, transaction: Transaction): Promise<OrganizationMember> {
    const member = await this.requireMember(characterId, transaction);
    if (!["OWNER", "ELDER", "STEWARD"].includes(member.role)) {
      throw new CommandError("该操作需要宗主、长老或执事权限。", "SECT_OFFICER_REQUIRED");
    }
    return member;
  }

  private async lockActiveOrganization(
    organizationId: string,
    transaction: Transaction,
  ): Promise<Organization> {
    const organization = await Organization.findByPk(organizationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!organization || organization.status !== "ACTIVE") {
      throw new CommandError("宗门当前已暂停或解散。", "SECT_NOT_ACTIVE");
    }
    return organization;
  }

  private async lockCharacter(characterId: string, transaction: Transaction): Promise<Character> {
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    return character;
  }
}

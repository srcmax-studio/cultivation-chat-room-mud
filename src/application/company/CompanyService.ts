import { randomUUID } from "node:crypto";
import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { deterministicRoll } from "../../domain/cultivation/CultivationMath.js";
import { CompanyInvestment } from "../../infrastructure/database/models/CompanyInvestment.js";
import {
  CompanyMember,
  type CompanyRole,
} from "../../infrastructure/database/models/CompanyMember.js";
import { CompanyOrder } from "../../infrastructure/database/models/CompanyOrder.js";
import { CompanyRecord } from "../../infrastructure/database/models/CompanyRecord.js";
import type { LedgerService } from "../economy/LedgerService.js";
import type { TargetResolver } from "../social/TargetResolver.js";
import { WalletAccount } from "../../infrastructure/database/models/WalletAccount.js";
export class CompanyService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly ledger: LedgerService,
    private readonly targets: TargetResolver,
  ) {}
  industries(): string[] {
    return this.catalog.companyIndustries.map(
      (i) =>
        `${i.id.padEnd(20)} ${i.name} / 最低资本 ${i.minimumCapital} / 周期 ${i.cycleMinutes}分钟 — ${i.description}`,
    );
  }
  private async membership(
    characterId: string,
    transaction: Transaction,
  ): Promise<CompanyMember> {
    const row = await CompanyMember.findOne({
      where: { characterId },
      transaction,
    });
    if (!row) throw new CommandError("尚未加入公司。", "COMPANY_NOT_FOUND");
    return row;
  }
  async create(
    characterId: string,
    name: string,
    industryQuery: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const industry = this.catalog.findIndustry(industryQuery);
    if (!industry)
      throw new CommandError("公司行业不存在。", "INDUSTRY_NOT_FOUND");
    if (await CompanyMember.findOne({ where: { characterId }, transaction }))
      throw new CommandError("你已经加入公司。", "COMPANY_EXISTS");
    if (name.length < 2 || name.length > 32)
      throw new CommandError("公司名需为 2–32 字。", "INVALID_COMPANY_NAME");
    const company = await CompanyRecord.create(
      {
        name,
        founderId: characterId,
        industryId: industry.id,
        status: "ACTIVE",
      },
      { transaction },
    );
    const player = await this.ledger.getCharacterWallet(
        characterId,
        "MUNDANE",
        transaction,
      ),
      wallet = await this.ledger.getOrCreateWallet(
        "COMPANY",
        company.id,
        "MUNDANE",
        transaction,
      );
    if (!player) throw new CommandError("玩家钱包不存在。", "WALLET_NOT_FOUND");
    const transfer = await this.ledger.transfer(
      {
        fromAccountId: player.id,
        toAccountId: wallet.id,
        currency: "MUNDANE",
        amount: BigInt(industry.minimumCapital),
        reason: "COMPANY_FOUNDING",
        requestId,
        metadata: { companyId: company.id },
      },
      transaction,
    );
    await Promise.all([
      CompanyMember.create(
        { companyId: company.id, characterId, role: "OWNER" },
        { transaction },
      ),
      CompanyInvestment.create(
        {
          companyId: company.id,
          characterId,
          amount: industry.minimumCapital,
          ledgerTransactionId: transfer.transactionId,
        },
        { transaction },
      ),
    ]);
    return `公司「${name}」创建成功，行业：${industry.name}。`;
  }
  async invest(
    characterId: string,
    amountText: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    if (!/^\d+$/u.test(amountText) || BigInt(amountText) < 1n)
      throw new CommandError("投资金额必须为正整数。", "INVALID_AMOUNT");
    const member = await this.membership(characterId, transaction),
      player = await this.ledger.getCharacterWallet(
        characterId,
        "MUNDANE",
        transaction,
      ),
      wallet = await this.ledger.getOrCreateWallet(
        "COMPANY",
        member.companyId,
        "MUNDANE",
        transaction,
      );
    if (!player) throw new CommandError("钱包不存在。", "WALLET_NOT_FOUND");
    const transfer = await this.ledger.transfer(
      {
        fromAccountId: player.id,
        toAccountId: wallet.id,
        currency: "MUNDANE",
        amount: BigInt(amountText),
        reason: "COMPANY_INVESTMENT",
        requestId,
        metadata: { companyId: member.companyId },
      },
      transaction,
    );
    const [, created] = await CompanyInvestment.findOrCreate({
      where: { ledgerTransactionId: transfer.transactionId },
      defaults: {
        companyId: member.companyId,
        characterId,
        amount: amountText,
        ledgerTransactionId: transfer.transactionId,
      },
      transaction,
    });
    return created
      ? `已投资 ${amountText} 世俗货币。`
      : `该投资请求已经处理，金额 ${amountText}。`;
  }
  async startOrder(
    characterId: string,
    amountText: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const member = await this.membership(characterId, transaction);
    if (!["OWNER", "MANAGER"].includes(member.role))
      throw new CommandError("职位权限不足。", "PERMISSION_DENIED");
    if (!/^\d+$/u.test(amountText) || BigInt(amountText) < 1n)
      throw new CommandError("订单金额无效。", "INVALID_AMOUNT");
    const existing = await CompanyOrder.findOne({
      where: { requestId },
      transaction,
    });
    if (existing) {
      if (existing.companyId !== member.companyId)
        throw new CommandError("请求号已被其他公司使用。", "REQUEST_CONFLICT");
      return `订单 ${existing.id} 已存在，将于 ${existing.completesAt.toLocaleTimeString()} 完成。`;
    }
    const company = await CompanyRecord.findByPk(member.companyId, {
        transaction,
      }),
      industry = this.catalog.findIndustry(company!.industryId)!;
    const wallet = await this.ledger.getOrCreateWallet(
        "COMPANY",
        company!.id,
        "MUNDANE",
        transaction,
      ),
      system = await this.ledger.getSystemWallet("MUNDANE", transaction);
    await this.ledger.transfer(
      {
        fromAccountId: wallet.id,
        toAccountId: system.id,
        currency: "MUNDANE",
        amount: BigInt(amountText),
        reason: "COMPANY_ORDER_STAKE",
        requestId,
        metadata: { companyId: company!.id },
      },
      transaction,
    );
    const row = await CompanyOrder.create(
      {
        companyId: company!.id,
        characterId,
        amount: amountText,
        requestId,
        seed: randomUUID(),
        status: "ACTIVE",
        completesAt: new Date(Date.now() + industry.cycleMinutes * 60000),
        resultAmount: null,
        settledAt: null,
      },
      { transaction },
    );
    return `订单 ${row.id} 已开始，将于 ${row.completesAt.toLocaleTimeString()} 完成。`;
  }
  async settleOrder(
    characterId: string,
    orderId: string,
    transaction: Transaction,
  ): Promise<string> {
    const member = await this.membership(characterId, transaction),
      row = await CompanyOrder.findByPk(orderId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
    if (!row || row.companyId !== member.companyId)
      throw new CommandError("订单不存在。", "ORDER_NOT_FOUND");
    if (row.status === "SETTLED")
      return `订单已结算，回款 ${row.resultAmount}。`;
    if (row.completesAt > new Date())
      throw new CommandError("订单尚未完成。", "ORDER_NOT_READY");
    const company = await CompanyRecord.findByPk(row.companyId, {
        transaction,
      }),
      industry = this.catalog.findIndustry(company!.industryId)!;
    const delta = Math.floor(
        (deterministicRoll(row.seed) - 0.5) * 2 * industry.riskBps,
      ),
      result =
        (BigInt(row.amount) *
          BigInt(Math.max(0, industry.baseReturnBps + delta))) /
        10000n;
    const wallet = await this.ledger.getOrCreateWallet(
        "COMPANY",
        row.companyId,
        "MUNDANE",
        transaction,
      ),
      system = await this.ledger.getSystemWallet("MUNDANE", transaction);
    await this.ledger.transfer(
      {
        fromAccountId: system.id,
        toAccountId: wallet.id,
        currency: "MUNDANE",
        amount: result,
        reason: "COMPANY_ORDER_RETURN",
        requestId: `company-order:${row.id}`,
        metadata: { companyId: row.companyId },
      },
      transaction,
    );
    row.status = "SETTLED";
    row.resultAmount = result.toString();
    row.settledAt = new Date();
    await row.save({ transaction });
    return `订单结算完成，回款 ${result}。`;
  }
  async appoint(
    characterId: string,
    targetQuery: string,
    roleInput: string,
    transaction: Transaction,
  ): Promise<string> {
    const self = await this.membership(characterId, transaction);
    if (self.role !== "OWNER")
      throw new CommandError("只有创始人可以任命。", "PERMISSION_DENIED");
    const target = await this.targets.resolve(targetQuery, characterId),
      role = roleInput.toUpperCase() as CompanyRole;
    if (!["MANAGER", "MEMBER"].includes(role))
      throw new CommandError("职位仅支持 manager/member。", "INVALID_ROLE");
    const existing = await CompanyMember.findOne({
      where: { characterId: target.id },
      transaction,
    });
    if (existing && existing.companyId !== self.companyId)
      throw new CommandError("目标已加入其他公司。", "COMPANY_MEMBERSHIP_EXISTS");
    const [member] = await CompanyMember.findOrCreate({
      where: { companyId: self.companyId, characterId: target.id },
      defaults: { companyId: self.companyId, characterId: target.id, role },
      transaction,
    });
    member.role = role;
    await member.save({ transaction });
    return `已任命 ${target.name} 为 ${role}。`;
  }
  async status(
    characterId: string,
    transaction: Transaction,
  ): Promise<string[]> {
    const member = await this.membership(characterId, transaction),
      company = await CompanyRecord.findByPk(member.companyId, { transaction }),
      industry = this.catalog.findIndustry(company!.industryId),
      wallet = await WalletAccount.findOne({
        where: {
          ownerType: "COMPANY",
          ownerId: member.companyId,
          currency: "MUNDANE",
        },
        transaction,
      }),
      orders = await CompanyOrder.findAll({
        where: { companyId: member.companyId, status: "ACTIVE" },
        transaction,
      });
    return [
      `公司：${company!.name} / 行业：${industry?.name} / 职位：${member.role}`,
      `公司资金：${wallet?.balance ?? "账户缺失"}`,
      `进行中订单：${orders.length}`,
    ];
  }
}

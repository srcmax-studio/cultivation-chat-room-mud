import type { Transaction } from "sequelize";
import type {
  CaveDwellingDefinition,
  CaveDwellingLevelDefinition,
  ContentCurrency,
} from "../../content/catalog/ContentTypes.js";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import {
  CaveOperation,
  CharacterCave,
} from "../../infrastructure/database/models/V1Models.js";
import type { Currency } from "../../infrastructure/database/models/WalletAccount.js";
import type { LedgerService } from "../economy/LedgerService.js";

export class CaveService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly ledger: LedgerService,
  ) {}

  list(): string[] {
    return this.catalog.caveDwellings.map(cave => {
      const first = cave.levels[0]!;
      const realm = this.catalog.getRealm(cave.realmRequired)?.name ?? cave.realmRequired;
      return `${cave.id} / ${cave.name} / 需${realm} / 创建 ${first.cost.amount} ${first.cost.currency} / ${cave.description}`;
    });
  }

  async status(characterId: string, transaction?: Transaction): Promise<string[]> {
    const cave = await CharacterCave.findByPk(characterId, { transaction });
    if (!cave) return ["尚未创建洞府。使用 cave list 查看可选洞府。"];
    const definition = this.catalog.findCaveDwelling(cave.definitionId);
    if (!definition) {
      return [
        `洞府内容 ${cave.definitionId} 已停用，持久化记录已安全保留。`,
        "恢复对应内容包后可继续使用。",
      ];
    }
    return this.statusLines(definition, cave.level);
  }

  async cultivationEfficiencyBps(
    characterId: string,
    transaction?: Transaction,
  ): Promise<number> {
    const cave = await CharacterCave.findByPk(characterId, { transaction });
    if (!cave) return 0;
    const definition = this.catalog.findCaveDwelling(cave.definitionId);
    return this.level(definition, cave.level)?.cultivationEfficiencyBps ?? 0;
  }

  async create(
    characterId: string,
    query: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const duplicate = await this.duplicate(characterId, requestId, "CREATE", transaction);
    if (duplicate) return duplicate;
    const definition = this.catalog.findCaveDwelling(query);
    if (!definition) throw new CommandError(`未找到洞府「${query}」。`, "CAVE_NOT_FOUND");
    const existing = await CharacterCave.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (existing) throw new CommandError("每个角色只能拥有一座洞府。", "CAVE_EXISTS");
    await this.assertRealm(characterId, definition, transaction);
    const first = this.level(definition, 1)!;
    const ledgerTransactionId = await this.pay(
      characterId,
      first,
      requestId,
      "CAVE_CREATE",
      transaction,
    );
    await CharacterCave.create(
      { characterId, definitionId: definition.id, level: 1 },
      { transaction },
    );
    await CaveOperation.create(
      {
        characterId,
        requestId,
        action: "CREATE",
        fromLevel: 0,
        toLevel: 1,
        ledgerTransactionId,
      },
      { transaction },
    );
    return `已创建「${definition.name}·${first.name}」，修炼收益 +${first.cultivationEfficiencyBps / 100}%。`;
  }

  async upgrade(
    characterId: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const duplicate = await this.duplicate(characterId, requestId, "UPGRADE", transaction);
    if (duplicate) return duplicate;
    const cave = await CharacterCave.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!cave) throw new CommandError("尚未创建洞府。", "CAVE_NOT_CREATED");
    const definition = this.catalog.findCaveDwelling(cave.definitionId);
    if (!definition) {
      throw new CommandError("洞府内容已停用，已阻止升级。", "CAVE_CONTENT_MISSING");
    }
    const next = this.level(definition, cave.level + 1);
    if (!next) throw new CommandError("洞府已经达到最高等级。", "CAVE_MAX_LEVEL");
    const ledgerTransactionId = await this.pay(
      characterId,
      next,
      requestId,
      "CAVE_UPGRADE",
      transaction,
    );
    const previousLevel = cave.level;
    cave.level = next.level;
    await cave.save({ transaction });
    await CaveOperation.create(
      {
        characterId,
        requestId,
        action: "UPGRADE",
        fromLevel: previousLevel,
        toLevel: next.level,
        ledgerTransactionId,
      },
      { transaction },
    );
    return `洞府已升级为「${definition.name}·${next.name}」，修炼收益 +${next.cultivationEfficiencyBps / 100}%。`;
  }

  private async assertRealm(
    characterId: string,
    definition: CaveDwellingDefinition,
    transaction: Transaction,
  ): Promise<void> {
    const cultivation = await CharacterCultivation.findByPk(characterId, { transaction });
    const current = cultivation && this.catalog.getRealm(cultivation.realmId);
    const required = this.catalog.getRealm(definition.realmRequired);
    if (!current || !required || current.order < required.order) {
      throw new CommandError(
        `境界不足，需要达到${required?.name ?? definition.realmRequired}。`,
        "REALM_TOO_LOW",
      );
    }
  }

  private async pay(
    characterId: string,
    level: CaveDwellingLevelDefinition,
    requestId: string,
    reason: string,
    transaction: Transaction,
  ): Promise<string> {
    const currency = level.cost.currency as ContentCurrency as Currency;
    const [player, system] = await Promise.all([
      this.ledger.getOrCreateWallet("CHARACTER", characterId, currency, transaction),
      this.ledger.getSystemWallet(currency, transaction),
    ]);
    const result = await this.ledger.transfer(
      {
        fromAccountId: player.id,
        toAccountId: system.id,
        currency,
        amount: BigInt(level.cost.amount),
        reason,
        requestId: `${requestId}:cave`,
        metadata: { characterId, level: level.level },
      },
      transaction,
    );
    return result.transactionId;
  }

  private async duplicate(
    characterId: string,
    requestId: string,
    action: "CREATE" | "UPGRADE",
    transaction: Transaction,
  ): Promise<string | undefined> {
    const operation = await CaveOperation.findOne({ where: { requestId }, transaction });
    if (!operation) return undefined;
    if (operation.characterId !== characterId || operation.action !== action) {
      throw new CommandError("requestId 已用于其他洞府操作。", "CAVE_IDEMPOTENCY_CONFLICT");
    }
    const cave = await CharacterCave.findByPk(characterId, { transaction });
    const definition = cave && this.catalog.findCaveDwelling(cave.definitionId);
    return definition && cave
      ? `重复请求已按原结果返回：${this.statusLines(definition, cave.level)[0]}`
      : "重复请求已结算，洞府内容当前不可用。";
  }

  private level(
    definition: CaveDwellingDefinition | undefined,
    level: number,
  ): CaveDwellingLevelDefinition | undefined {
    return definition?.levels.find(candidate => candidate.level === level);
  }

  private statusLines(definition: CaveDwellingDefinition, level: number): string[] {
    const current = this.level(definition, level)!;
    const next = this.level(definition, level + 1);
    return [
      `洞府：${definition.name}·${current.name}（${level}/${definition.levels.length}）`,
      `吐纳与闭关收益：+${current.cultivationEfficiencyBps / 100}%`,
      next
        ? `下级成本：${next.cost.amount} ${next.cost.currency}`
        : "已达到最高等级。",
    ];
  }
}

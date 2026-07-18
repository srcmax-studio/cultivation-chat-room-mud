import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import { QuestInstance } from "../../infrastructure/database/models/QuestInstance.js";
import {
  CharacterProgress,
  MailMessage,
} from "../../infrastructure/database/models/V1Models.js";
import {
  CURRENCIES,
  type Currency,
} from "../../infrastructure/database/models/WalletAccount.js";
import type { LedgerService } from "../economy/LedgerService.js";
import type { InventoryService } from "../inventory/InventoryService.js";

interface MailRewards {
  currencies?: Partial<Record<Currency, string>>;
  items?: Array<{ itemId: string; quantity: number }>;
  cultivation?: string;
}

const CURRENCY_LABELS: Record<Currency, string> = {
  MUNDANE: "世俗货币",
  SPIRIT_STONE: "灵石",
  NETWORK_CREDIT: "灵网积分",
  SECT_CONTRIBUTION: "宗门贡献",
  MERIT: "功德",
  INSPIRATION: "灵感",
};

function parseObject<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export class ProgressionService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly ledger: LedgerService,
    private readonly inventory: InventoryService,
  ) {}

  daoheartEvents(): string[] {
    return this.catalog.daoheartEvents.map(event =>
      `${event.id} / ${event.name} / ${event.choices.map(choice => choice.id).join("、")}`,
    );
  }

  async ensure(characterId: string, transaction?: Transaction): Promise<CharacterProgress> {
    const [progress] = await CharacterProgress.findOrCreate({
      where: { characterId },
      defaults: {
        characterId,
        tutorialStep: 0,
        hunger: 100,
        spiritualPower: 100,
        daoheartData: "{}",
        statusEffectsData: "[]",
        cooldownsData: "{}",
        professionsData: "{}",
        achievementsData: "[]",
        lastRecoveredAt: new Date(),
      },
      transaction,
    });
    return progress;
  }

  async vitals(characterId: string, transaction?: Transaction): Promise<string[]> {
    const progress = await this.recoveredState(characterId, transaction);
    const effects = parseObject<Array<{ id: string; expiresAt?: string }>>(
      progress.statusEffectsData,
      [],
    ).filter(effect => !effect.expiresAt || new Date(effect.expiresAt) > new Date());
    return [
      `饱食：${progress.hunger}/100`,
      `灵力：${progress.spiritualPower}/100`,
      `持续状态：${effects.map(effect => effect.id).join("、") || "无"}`,
      `数据库恢复时间：${progress.lastRecoveredAt.toISOString()}`,
    ];
  }

  async recoveredState(
    characterId: string,
    transaction?: Transaction,
  ): Promise<CharacterProgress> {
    const progress = await this.ensure(characterId, transaction);
    await this.recover(progress, transaction);
    return progress;
  }

  async tutorial(characterId: string, action: string, transaction?: Transaction): Promise<string[]> {
    const progress = await this.ensure(characterId, transaction);
    const steps = [
      "输入 look 观察灵网广场。",
      "输入 chat world <内容> 向群友问候。",
      "输入 quests 查看委托并使用 accept 接取。",
      "输入 practice <功法> 后使用 meditate 进行首次吐纳。",
      "完成任务并使用 submit 领取奖励。",
      "新手引导已完成，可继续探索、生产、结交道友或进入秘境。",
    ];
    if (["next", "下一步", "n"].includes(action)) {
      progress.tutorialStep = Math.min(progress.tutorialStep + 1, steps.length - 1);
      await progress.save({ transaction });
    }
    return [
      `新手引导：${progress.tutorialStep + 1}/${steps.length}`,
      steps[progress.tutorialStep]!,
      progress.tutorialStep < steps.length - 1
        ? "完成当前目标后输入 guide next 继续。"
        : "引导状态已经持久化。",
    ];
  }

  async daoheart(characterId: string): Promise<string[]> {
    const progress = await this.ensure(characterId);
    const tendencies = parseObject<Record<string, number>>(progress.daoheartData, {});
    const lines = Object.entries(tendencies)
      .sort((left, right) => right[1] - left[1])
      .map(([key, value]) => `${key}：${value}`);
    return ["道心由长期选择累积，不会因一次选择定型。", ...(lines.length ? lines : ["尚未形成明显倾向。"])];
  }

  async chooseDaoheart(
    characterId: string,
    eventQuery: string,
    choiceQuery: string,
    transaction: Transaction,
  ): Promise<string> {
    const event = this.catalog.daoheartEvents.find(item =>
      [item.id, item.name].some(value => value.toLocaleLowerCase("en-US") === eventQuery.toLocaleLowerCase("en-US")),
    );
    if (!event) throw new CommandError(`未找到道心事件：${eventQuery}`, "DAOHEART_EVENT_NOT_FOUND");
    const choice = event.choices.find(item =>
      [item.id, item.text].some(value => value.toLocaleLowerCase("en-US") === choiceQuery.toLocaleLowerCase("en-US")),
    );
    if (!choice) throw new CommandError(`未找到道心选项：${choiceQuery}`, "DAOHEART_CHOICE_NOT_FOUND");
    const progress = await this.ensure(characterId, transaction);
    const tendencies = parseObject<Record<string, number>>(progress.daoheartData, {});
    for (const [key, amount] of Object.entries(choice.tendencies)) {
      tendencies[key] = (tendencies[key] ?? 0) + amount;
    }
    progress.daoheartData = JSON.stringify(tendencies);
    await progress.save({ transaction });
    return `${event.name}：你选择了「${choice.text}」，道心轨迹已记录。`;
  }

  async listMail(characterId: string): Promise<string[]> {
    const messages = await MailMessage.findAll({
      where: { characterId },
      order: [["createdAt", "DESC"]],
      limit: 30,
    });
    return messages.length
      ? messages.map(message =>
          `${message.id} [${message.status}] ${message.subject}${message.expiresAt ? ` / 到期 ${message.expiresAt.toLocaleString()}` : ""}`,
        )
      : ["暂无邮件。"];
  }

  async readMail(characterId: string, id: string, transaction: Transaction): Promise<string[]> {
    const message = await MailMessage.findOne({
      where: { id, characterId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!message) throw new CommandError("邮件不存在。", "MAIL_NOT_FOUND");
    if (message.status === "UNREAD") {
      message.status = "READ";
      await message.save({ transaction });
    }
    const rewards = parseObject<MailRewards>(message.rewardsData, {});
    const rewardLines = [
      ...Object.entries(rewards.currencies ?? {}).map(([currency, amount]) =>
        `${CURRENCY_LABELS[currency as Currency] ?? currency} ${amount}`,
      ),
      ...(rewards.items ?? []).map(reward => `${reward.itemId} x${reward.quantity}`),
      ...(rewards.cultivation && /^\d+$/u.test(rewards.cultivation) && BigInt(rewards.cultivation) > 0n
        ? [`修为 ${rewards.cultivation}`]
        : []),
    ];
    return [message.subject, message.body, `附件：${rewardLines.join("、") || "无"}`];
  }

  async claimMail(
    characterId: string,
    id: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const message = await MailMessage.findOne({
      where: { id, characterId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!message) throw new CommandError("邮件不存在。", "MAIL_NOT_FOUND");
    if (message.status === "CLAIMED") return "该邮件附件已经领取。";
    if (message.expiresAt && message.expiresAt <= new Date()) {
      throw new CommandError("邮件已经过期。", "MAIL_EXPIRED");
    }
    const rewards = parseObject<MailRewards>(message.rewardsData, {});
    let index = 0;
    for (const [currencyText, amountText] of Object.entries(rewards.currencies ?? {})) {
      const currency = currencyText as Currency;
      if (!CURRENCIES.includes(currency)) continue;
      const player = await this.ledger.getOrCreateWallet("CHARACTER", characterId, currency, transaction);
      const system = await this.ledger.getSystemWallet(currency, transaction);
      await this.ledger.transfer({
        fromAccountId: system.id,
        toAccountId: player.id,
        currency,
        amount: BigInt(amountText),
        reason: "MAIL_REWARD",
        requestId: `${requestId}:${index++}`,
        metadata: { characterId, mailId: message.id },
      }, transaction);
    }
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    for (const reward of rewards.items ?? []) {
      const item = this.catalog.findItem(reward.itemId);
      if (!item) throw new CommandError(`邮件附件物品不存在：${reward.itemId}`, "MAIL_ITEM_NOT_FOUND");
      this.inventory.add(character, item, reward.quantity);
    }
    const cultivation = await CharacterCultivation.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (cultivation && rewards.cultivation && /^\d+$/u.test(rewards.cultivation)) {
      cultivation.cultivation = (
        BigInt(cultivation.cultivation) + BigInt(rewards.cultivation)
      ).toString();
    }
    await Promise.all([
      character.save({ transaction }),
      cultivation?.save({ transaction }),
    ]);
    message.status = "CLAIMED";
    message.claimRequestId = requestId;
    message.claimedAt = new Date();
    await message.save({ transaction });
    return "邮件附件领取成功。";
  }

  async heal(characterId: string, transaction: Transaction): Promise<string> {
    const progress = await this.ensure(characterId, transaction);
    const effects = parseObject<Array<{ id: string; expiresAt?: string }>>(progress.statusEffectsData, []);
    if (!effects.length) return "当前没有需要治疗的持续状态。";
    progress.statusEffectsData = "[]";
    await progress.save({ transaction });
    return `治疗完成，已清除 ${effects.length} 个持续状态。`;
  }

  async achievements(characterId: string, transaction: Transaction): Promise<string[]> {
    const progress = await this.ensure(characterId, transaction);
    const unlocked = new Set(parseObject<string[]>(progress.achievementsData, []));
    const [cultivation, completedQuests] = await Promise.all([
      CharacterCultivation.findByPk(characterId, { transaction }),
      QuestInstance.count({ where: { characterId, status: "COMPLETED" }, transaction }),
    ]);
    if (progress.tutorialStep >= 5) unlocked.add("spirit_net_initiate");
    if (cultivation && cultivation.realmId !== this.catalog.realms[0]?.id) unlocked.add("first_breakthrough");
    if (completedQuests > 0) unlocked.add("first_commission");
    progress.achievementsData = JSON.stringify([...unlocked].sort());
    await progress.save({ transaction });
    return unlocked.size ? [...unlocked].sort() : ["尚未解锁成就。"];
  }

  private async recover(progress: CharacterProgress, transaction?: Transaction): Promise<void> {
    const now = new Date();
    const periods = Math.floor((now.getTime() - progress.lastRecoveredAt.getTime()) / (5 * 60_000));
    if (periods < 1) return;
    progress.hunger = Math.max(0, progress.hunger - periods);
    progress.spiritualPower = Math.min(100, progress.spiritualPower + periods * 2);
    progress.lastRecoveredAt = new Date(progress.lastRecoveredAt.getTime() + periods * 5 * 60_000);
    await progress.save({ transaction });
  }
}

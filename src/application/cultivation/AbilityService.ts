import type { Transaction } from "sequelize";
import type {
  TechniqueCombatBonuses,
  TechniqueDefinition,
} from "../../content/catalog/ContentTypes.js";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { CharacterTechnique } from "../../infrastructure/database/models/CharacterTechnique.js";
import type { ProgressionService } from "../progression/ProgressionService.js";

interface CooldownState {
  expiresAt: string;
  requestId?: string;
}

interface StatusState {
  id: string;
  techniqueId?: string;
  expiresAt?: string;
  source?: string;
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export class AbilityService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly progression: ProgressionService,
  ) {}

  async list(characterId: string): Promise<string[]> {
    const [learned, progress] = await Promise.all([
      CharacterTechnique.findAll({ where: { characterId } }),
      this.progression.ensure(characterId),
    ]);
    const learnedMap = new Map(learned.map(record => [record.techniqueId, record]));
    const cooldowns = parseJson<Record<string, CooldownState>>(progress.cooldownsData, {});
    const now = Date.now();
    const abilities = this.catalog.techniques.filter(
      technique => technique.kind === "ACTIVE" || technique.kind === "PASSIVE",
    );
    return abilities.map(technique => {
      const record = learnedMap.get(technique.id);
      const kind = technique.kind === "ACTIVE" ? "主动" : "被动";
      const cooldown = cooldowns[technique.id];
      const remaining = cooldown
        ? Math.max(0, Math.ceil((new Date(cooldown.expiresAt).getTime() - now) / 60_000))
        : 0;
      const state = record
        ? `已习得/熟练度 ${record.proficiency}`
        : "未习得（使用 practice 研习）";
      const activation = technique.activation
        ? ` / 灵力 ${technique.activation.spiritualPowerCost} / 持续 ${technique.activation.durationMinutes} 分钟 / 冷却 ${remaining || technique.activation.cooldownMinutes} 分钟${remaining ? "（进行中）" : ""}`
        : " / 习得后常驻生效";
      return `${technique.id} / ${technique.name} [${kind}] / ${state}${activation} / ${this.describeBonuses(technique.combatBonuses)}`;
    });
  }

  async use(
    characterId: string,
    query: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const technique = this.catalog.findTechnique(query);
    if (!technique || technique.kind !== "ACTIVE" || !technique.activation) {
      throw new CommandError(`未找到主动术法「${query}」。`, "ABILITY_NOT_FOUND");
    }
    const learned = await CharacterTechnique.findOne({
      where: { characterId, techniqueId: technique.id },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!learned) throw new CommandError("尚未习得该术法。", "ABILITY_NOT_LEARNED");
    const progress = await this.progression.recoveredState(characterId, transaction);
    await progress.reload({ transaction, lock: transaction.LOCK.UPDATE });
    const cooldowns = parseJson<Record<string, CooldownState>>(progress.cooldownsData, {});
    const cooldown = cooldowns[technique.id];
    if (cooldown?.requestId === requestId) {
      return `重复请求已按原结果返回：「${technique.name}」仍在生效或冷却中。`;
    }
    const now = new Date();
    const cooldownExpiresAt = cooldown && new Date(cooldown.expiresAt);
    if (cooldownExpiresAt && cooldownExpiresAt > now) {
      const seconds = Math.ceil((cooldownExpiresAt.getTime() - now.getTime()) / 1000);
      throw new CommandError(`术法冷却中，剩余 ${seconds} 秒。`, "ABILITY_COOLDOWN");
    }
    if (progress.spiritualPower < technique.activation.spiritualPowerCost) {
      throw new CommandError(
        `灵力不足，需要 ${technique.activation.spiritualPowerCost} 点。`,
        "SPIRITUAL_POWER_LOW",
      );
    }
    const statusId = `technique:${technique.id}`;
    const statuses = parseJson<StatusState[]>(progress.statusEffectsData, []).filter(status =>
      status.id !== statusId &&
      (!status.expiresAt || new Date(status.expiresAt) > now),
    );
    const statusExpiresAt = new Date(
      now.getTime() + technique.activation.durationMinutes * 60_000,
    );
    statuses.push({
      id: statusId,
      techniqueId: technique.id,
      expiresAt: statusExpiresAt.toISOString(),
      source: requestId,
    });
    cooldowns[technique.id] = {
      expiresAt: new Date(
        now.getTime() + technique.activation.cooldownMinutes * 60_000,
      ).toISOString(),
      requestId,
    };
    progress.spiritualPower -= technique.activation.spiritualPowerCost;
    progress.statusEffectsData = JSON.stringify(statuses);
    progress.cooldownsData = JSON.stringify(cooldowns);
    learned.proficiency = Math.min(10_000, learned.proficiency + 1);
    await Promise.all([
      progress.save({ transaction }),
      learned.save({ transaction }),
    ]);
    return `已施展「${technique.name}」，消耗 ${technique.activation.spiritualPowerCost} 点灵力；${this.describeBonuses(technique.combatBonuses)}，持续至 ${statusExpiresAt.toLocaleString()}。`;
  }

  private describeBonuses(bonuses: TechniqueDefinition["combatBonuses"]): string {
    const labels: Record<keyof TechniqueCombatBonuses, string> = {
      attack: "攻击",
      defense: "防御",
      maxHealth: "生命",
      spiritualPower: "术法强度",
      speed: "身法",
      skillPower: "武技威力",
    };
    return (Object.entries(bonuses ?? {}) as Array<
      [keyof TechniqueCombatBonuses, number]
    >)
      .map(([key, value]) => `${labels[key]} +${value}`)
      .join("、");
  }
}

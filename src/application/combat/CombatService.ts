import { randomUUID } from "node:crypto";
import { Op, type Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import {
  CombatEngine,
  type CombatFighter,
  type CombatTactic,
} from "../../domain/combat/CombatEngine.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import {
  CombatInstance,
  type CombatType,
} from "../../infrastructure/database/models/CombatInstance.js";
import { RankedProfile } from "../../infrastructure/database/models/RankedProfile.js";
import { ServerHistory } from "../../infrastructure/database/models/ServerHistory.js";
import type { TargetResolver } from "../social/TargetResolver.js";
const SEASON = "M4-S1";
export class CombatService {
  private readonly engine = new CombatEngine();
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly targets: TargetResolver,
  ) {}
  async profile(
    characterId: string,
    transaction?: Transaction,
  ): Promise<RankedProfile> {
    const [p] = await RankedProfile.findOrCreate({
      where: { characterId },
      defaults: {
        characterId,
        seasonId: SEASON,
        points: 1000,
        wins: 0,
        losses: 0,
        tactic: "BALANCED",
      },
      transaction,
    });
    return p;
  }
  async setTactic(
    characterId: string,
    tacticInput: string,
    transaction: Transaction,
  ): Promise<string> {
    const tactic = tacticInput.toUpperCase();
    if (!["AGGRESSIVE", "BALANCED", "DEFENSIVE"].includes(tactic))
      throw new CommandError(
        "战术仅支持 aggressive/balanced/defensive。",
        "INVALID_TACTIC",
      );
    const p = await this.profile(characterId, transaction);
    p.tactic = tactic;
    await p.save({ transaction });
    return `战术已设置为 ${tactic}。`;
  }
  private async fighter(
    characterId: string,
    transaction: Transaction,
  ): Promise<CombatFighter> {
    const [c, p, s] = await Promise.all([
      Character.findByPk(characterId, { transaction }),
      CharacterProfile.findByPk(characterId, { transaction }),
      CharacterCultivation.findByPk(characterId, { transaction }),
    ]);
    if (!c || !p || !s)
      throw new CommandError("角色战斗数据不完整。", "COMBAT_PROFILE_MISSING");
    const art =
      this.catalog.martialArts.find(
        (a) =>
          !a.techniqueRequired || a.techniqueRequired === s.activeTechniqueId,
      ) ?? this.catalog.martialArts[0]!;
    return {
      id: c.id,
      name: c.name,
      health: 100 + s.body * 10,
      attack: 10 + s.body + c.rank * 2,
      spiritualPower: 10 + s.mind,
      defense: 5 + Math.floor(s.body / 2),
      speed: p.agility,
      skillName: art.name,
      skillPower: art.power,
    };
  }
  async challenge(
    characterId: string,
    targetQuery: string,
    type: CombatType,
    transaction: Transaction,
  ): Promise<string> {
    const target = await this.targets.resolve(targetQuery, characterId);
    const pending = await CombatInstance.findOne({
      where: {
        status: "PENDING",
        [Op.or]: [
          { challengerId: characterId, opponentId: target.id },
          { challengerId: target.id, opponentId: characterId },
        ],
      },
      transaction,
    });
    if (pending)
      throw new CommandError("双方已有待处理挑战。", "CHALLENGE_EXISTS");
    const [left, right] = await Promise.all([
      this.profile(characterId, transaction),
      this.profile(target.id, transaction),
    ]);
    const row = await CombatInstance.create(
      {
        type,
        status: "PENDING",
        challengerId: characterId,
        opponentId: target.id,
        seed: randomUUID(),
        challengerTactic: left.tactic,
        opponentTactic: right.tactic,
        snapshotData: "{}",
        roundLogData: "[]",
        resultData: null,
        resolvedAt: null,
      },
      { transaction },
    );
    return `已向 ${target.name} 发起${type === "RANKED" ? "论道排位" : "友好切磋"}，编号 ${row.id}。`;
  }
  async respond(
    characterId: string,
    accept: boolean,
    id: string | undefined,
    transaction: Transaction,
  ): Promise<string> {
    const where = id ? { id } : { opponentId: characterId, status: "PENDING" };
    const row = await CombatInstance.findOne({
      where,
      order: [["createdAt", "DESC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row || row.opponentId !== characterId || row.status !== "PENDING")
      throw new CommandError("没有可处理的挑战。", "CHALLENGE_NOT_FOUND");
    if (!accept) {
      row.status = "DECLINED";
      row.resolvedAt = new Date();
      await row.save({ transaction });
      return "已拒绝挑战。";
    }
    const [left, right] = await Promise.all([
      this.fighter(row.challengerId, transaction),
      this.fighter(characterId, transaction),
    ]);
    const result = this.engine.resolve(row.seed, left, right, [
      row.challengerTactic as CombatTactic,
      row.opponentTactic as CombatTactic,
    ]);
    row.snapshotData = JSON.stringify({ left, right });
    row.roundLogData = JSON.stringify(result.logs);
    row.resultData = JSON.stringify(result);
    row.status = "COMPLETED";
    row.resolvedAt = new Date();
    await row.save({ transaction });
    if (row.type === "RANKED")
      await this.applyRanked(
        row.challengerId,
        characterId,
        result.winnerId,
        transaction,
      );
    const winner =
      result.winnerId === left.id
        ? left.name
        : result.winnerId === right.id
          ? right.name
          : "平局";
    return `战斗完成，共 ${result.rounds} 回合，结果：${winner}。输入 combat log ${row.id} 查看日志。`;
  }
  private async applyRanked(
    leftId: string,
    rightId: string,
    winner: string | null,
    transaction: Transaction,
  ): Promise<void> {
    const [left, right] = await Promise.all([
      this.profile(leftId, transaction),
      this.profile(rightId, transaction),
    ]);
    if (winner) {
      const win = winner === leftId ? left : right,
        lose = winner === leftId ? right : left;
      win.wins += 1;
      win.points += 25;
      lose.losses += 1;
      lose.points = Math.max(0, lose.points - 20);
    }
    await Promise.all([
      left.save({ transaction }),
      right.save({ transaction }),
    ]);
  }
  async log(characterId: string, id?: string): Promise<string[]> {
    const row = id
      ? await CombatInstance.findByPk(id)
      : await CombatInstance.findOne({
          where: {
            [Op.or]: [
              { challengerId: characterId },
              { opponentId: characterId },
            ],
          },
          order: [["createdAt", "DESC"]],
        });
    if (!row || ![row.challengerId, row.opponentId].includes(characterId))
      throw new CommandError("战斗记录不存在。", "COMBAT_NOT_FOUND");
    return JSON.parse(row.roundLogData) as string[];
  }
  async rank(characterId: string): Promise<string> {
    const p = await this.profile(characterId);
    return `赛季 ${p.seasonId}：${p.points} 分，${p.wins} 胜 ${p.losses} 负，战术 ${p.tactic}。`;
  }
  async expeditionEncounter(
    characterId: string,
    enemyId: string,
    seed: string,
    transaction: Transaction,
  ): Promise<{ won: boolean; combatId: string; logs: string[] }> {
    const enemy = this.catalog.findEnemy(enemyId);
    if (!enemy) throw new CommandError("秘境敌人不存在。", "ENEMY_NOT_FOUND");
    const player = await this.fighter(characterId, transaction);
    const enemyFighter: CombatFighter = {
      id: `enemy:${enemy.id}`,
      name: enemy.name,
      health: enemy.maxHealth,
      attack: enemy.attack,
      spiritualPower: enemy.spiritualPower,
      defense: enemy.defense,
      speed: enemy.speed,
      skillName: enemy.martialArtId
        ? (this.catalog.findMartialArt(enemy.martialArtId)?.name ?? "攻击")
        : "攻击",
      skillPower: enemy.attack,
    };
    const ranked = await this.profile(characterId, transaction);
    const result = this.engine.resolve(seed, player, enemyFighter, [
      ranked.tactic as CombatTactic,
      "BALANCED",
    ]);
    const row = await CombatInstance.create(
      {
        type: "EXPEDITION",
        status: "COMPLETED",
        challengerId: characterId,
        opponentId: null,
        seed,
        challengerTactic: ranked.tactic,
        opponentTactic: "BALANCED",
        snapshotData: JSON.stringify({ player, enemy: enemyFighter }),
        roundLogData: JSON.stringify(result.logs),
        resultData: JSON.stringify(result),
        resolvedAt: new Date(),
      },
      { transaction },
    );
    return {
      won: result.winnerId === characterId,
      combatId: row.id,
      logs: result.logs,
    };
  }
  async recordHistory(
    eventType: string,
    actorCharacterId: string | null,
    referenceId: string,
    summary: string,
    transaction: Transaction,
  ): Promise<void> {
    await ServerHistory.findOrCreate({
      where: { eventType, referenceId },
      defaults: {
        eventType,
        actorCharacterId,
        referenceId,
        summary,
        metadata: null,
      },
      transaction,
    });
  }
}

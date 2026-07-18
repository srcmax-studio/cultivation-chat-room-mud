import { randomUUID } from "node:crypto";
import { Op, type Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  EnemyDefinition,
  MartialArtDefinition,
} from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import {
  CombatEngine,
  type CombatFighter,
  type CombatTactic,
} from "../../domain/combat/CombatEngine.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import { CharacterMartialArt } from "../../infrastructure/database/models/CharacterMartialArt.js";
import { CharacterTechnique } from "../../infrastructure/database/models/CharacterTechnique.js";
import { CharacterProgress } from "../../infrastructure/database/models/V1Models.js";
import {
  CombatInstance,
  type CombatType,
} from "../../infrastructure/database/models/CombatInstance.js";
import { RankedProfile } from "../../infrastructure/database/models/RankedProfile.js";
import { ServerHistory } from "../../infrastructure/database/models/ServerHistory.js";
import type { TargetResolver } from "../social/TargetResolver.js";
import type { EquipmentService } from "../inventory/EquipmentService.js";
import type { SeasonService } from "../season/SeasonService.js";
import type { QuestService } from "../quest/QuestService.js";

interface CombatTechniqueBonuses {
  attack: number;
  defense: number;
  maxHealth: number;
  spiritualPower: number;
  speed: number;
  skillPower: number;
}

const EMPTY_TECHNIQUE_BONUSES: CombatTechniqueBonuses = {
  attack: 0,
  defense: 0,
  maxHealth: 0,
  spiritualPower: 0,
  speed: 0,
  skillPower: 0,
};

export interface CombatLogView {
  combat: {
    id: string;
    type: CombatType;
    status: string;
    title: string;
    rounds: number;
    winnerId: string | null;
    winnerName: string | null;
    participants: Array<{ id: string; name: string }>;
    createdAt: string;
    resolvedAt: string | null;
  };
  entries: Array<{
    id: string;
    round: number;
    categories: Array<"damage" | "healing" | "status" | "resource" | "system">;
    text: string;
  }>;
  recent: Array<{ id: string; type: CombatType; status: string; createdAt: string }>;
}

export interface ExpeditionEncounterSnapshot {
  enemy: EnemyDefinition;
  martialArt?: MartialArtDefinition;
}

export class CombatService {
  private readonly engine = new CombatEngine();
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly targets: TargetResolver,
    private readonly equipment: EquipmentService | undefined,
    private readonly seasons: SeasonService,
    private readonly quests: QuestService,
  ) {}
  async profile(
    characterId: string,
    transaction?: Transaction,
  ): Promise<RankedProfile> {
    return this.seasons.profile(characterId, transaction);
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
    const [c, p, s, equipmentBonuses, learnedTechniques, progress] = await Promise.all([
      Character.findByPk(characterId, { transaction }),
      CharacterProfile.findByPk(characterId, { transaction }),
      CharacterCultivation.findByPk(characterId, { transaction }),
      this.equipment?.bonuses(characterId, transaction),
      CharacterTechnique.findAll({ where: { characterId }, transaction }),
      CharacterProgress.findByPk(characterId, { transaction }),
    ]);
    if (!c || !p || !s)
      throw new CommandError("角色战斗数据不完整。", "COMBAT_PROFILE_MISSING");
    const learnedArt = s.activeMartialArtId
      ? await CharacterMartialArt.findOne({
          where: { characterId, martialArtId: s.activeMartialArtId },
          transaction,
        })
      : null;
    const art = learnedArt
      ? this.catalog.findMartialArt(learnedArt.martialArtId)
      : undefined;
    const bonuses = equipmentBonuses ?? {
      attack: 0,
      defense: 0,
      maxHealth: 0,
      spiritualPower: 0,
      speed: 0,
      cultivationEfficiencyBps: 0,
    };
    const activeTechniqueIds = new Set<string>();
    if (progress) {
      try {
        const statuses = JSON.parse(progress.statusEffectsData) as Array<{
          techniqueId?: string;
          expiresAt?: string;
        }>;
        const now = new Date();
        for (const status of statuses) {
          if (
            status.techniqueId &&
            (!status.expiresAt || new Date(status.expiresAt) > now)
          ) activeTechniqueIds.add(status.techniqueId);
        }
      } catch {
        activeTechniqueIds.clear();
      }
    }
    const techniqueBonuses = { ...EMPTY_TECHNIQUE_BONUSES };
    for (const learned of learnedTechniques) {
      const technique = this.catalog.findTechnique(learned.techniqueId);
      if (
        !technique ||
        (technique.kind !== "PASSIVE" &&
          !(technique.kind === "ACTIVE" && activeTechniqueIds.has(technique.id)))
      ) continue;
      for (const key of Object.keys(techniqueBonuses) as Array<
        keyof CombatTechniqueBonuses
      >) {
        techniqueBonuses[key] += technique.combatBonuses?.[key] ?? 0;
      }
    }
    return {
      id: c.id,
      name: c.name,
      health:
        100 + s.body * 10 + bonuses.maxHealth + techniqueBonuses.maxHealth,
      attack:
        10 + s.body + c.rank * 2 + bonuses.attack + techniqueBonuses.attack,
      spiritualPower:
        10 + s.mind + bonuses.spiritualPower + techniqueBonuses.spiritualPower,
      defense:
        5 + Math.floor(s.body / 2) + bonuses.defense + techniqueBonuses.defense,
      speed: p.agility + bonuses.speed + techniqueBonuses.speed,
      skillName: art?.name ?? "基础拳脚",
      skillPower: art
        ? art.power + Math.floor((learnedArt?.proficiency ?? 0) / 100) + techniqueBonuses.skillPower
        : 4,
      maxEnergy:
        20 + s.mind + bonuses.spiritualPower + techniqueBonuses.spiritualPower,
      skillEnergyCost: art?.energyCost ?? 0,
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
    if (row.type === "RANKED") {
      await this.applyRanked(
        row.challengerId,
        characterId,
        result.winnerId,
        transaction,
      );
      for (const participantId of [row.challengerId, characterId].sort()) {
        await this.quests.recordEvent(
          participantId,
          "COMBAT",
          "ranked",
          1,
          transaction,
        );
      }
    }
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
    await this.seasons.recordRankedMatch(leftId, rightId, winner, transaction);
  }
  async log(characterId: string, id?: string): Promise<string[]> {
    return (await this.logView(characterId, id)).entries.map(entry => entry.text);
  }

  async logView(characterId: string, id?: string): Promise<CombatLogView> {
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
    const expeditionMember =
      row?.type === "EXPEDITION" &&
      (
        (JSON.parse(row.snapshotData) as {
          members?: Array<{ id: string }>;
        }).members ?? []
      ).some((member) => member.id === characterId);
    if (
      !row ||
      (![row.challengerId, row.opponentId].includes(characterId) &&
        !expeditionMember)
    )
      throw new CommandError("战斗记录不存在。", "COMBAT_NOT_FOUND");
    const logs = JSON.parse(row.roundLogData) as string[];
    const snapshot = JSON.parse(row.snapshotData) as {
      left?: CombatFighter;
      right?: CombatFighter;
      party?: CombatFighter;
      enemy?: CombatFighter;
      members?: CombatFighter[];
    };
    const result = row.resultData
      ? JSON.parse(row.resultData) as {
          winnerId?: string | null;
          rounds?: number;
        }
      : {};
    const candidates = [
      snapshot.left,
      snapshot.right,
      ...(snapshot.members ?? []),
      snapshot.party,
      snapshot.enemy,
    ].filter((fighter): fighter is CombatFighter => Boolean(fighter));
    const participants = [...new Map(candidates.map(fighter => [
      fighter.id,
      { id: fighter.id, name: fighter.name },
    ])).values()];
    const winnerId = result.winnerId ?? null;
    const entries = logs.map((text, index) => {
      const round = Number(/^第(\d+)回合/u.exec(text)?.[1] ?? 0);
      const categories: Array<"damage" | "healing" | "status" | "resource" | "system"> = [];
      if (/伤害/u.test(text)) categories.push("damage");
      if (/治疗|恢复.*生命/u.test(text)) categories.push("healing");
      if (/状态|中毒|眩晕|护盾/u.test(text)) categories.push("status");
      if (/灵力|真气|能量/u.test(text)) categories.push("resource");
      if (!categories.length) categories.push("system");
      return { id: `${row.id}:${index}`, round, categories, text };
    });
    const recentRows = await CombatInstance.findAll({
      where: {
        [Op.or]: [
          { challengerId: characterId },
          { opponentId: characterId },
        ],
      },
      order: [["createdAt", "DESC"]],
      limit: 12,
    });
    return {
      combat: {
        id: row.id,
        type: row.type,
        status: row.status,
        title: participants.length
          ? participants.map(participant => participant.name).join(" vs ")
          : `战斗 ${row.id}`,
        rounds: result.rounds ?? Math.max(0, ...entries.map(entry => entry.round)),
        winnerId,
        winnerName: participants.find(participant => participant.id === winnerId)?.name ?? null,
        participants,
        createdAt: row.createdAt.toISOString(),
        resolvedAt: row.resolvedAt?.toISOString() ?? null,
      },
      entries,
      recent: recentRows.map(recent => ({
        id: recent.id,
        type: recent.type,
        status: recent.status,
        createdAt: recent.createdAt.toISOString(),
      })),
    };
  }
  async rank(characterId: string, transaction?: Transaction): Promise<string> {
    const p = await this.profile(characterId, transaction);
    const season = this.catalog.findSeason(p.seasonId);
    if (!season) {
      throw new CommandError("排位资料引用的赛季不存在。", "SEASON_NOT_FOUND");
    }
    return `赛季 ${season.name}（${p.seasonId}）：${p.points} 分，${p.wins} 胜 ${p.losses} 负，战术 ${p.tactic}。`;
  }
  async expeditionEncounter(
    characterId: string,
    enemyId: string,
    seed: string,
    transaction: Transaction,
  ): Promise<{ won: boolean; combatId: string; logs: string[] }> {
    return this.expeditionPartyEncounter(
      [characterId],
      enemyId,
      seed,
      transaction,
    );
  }

  async expeditionPartyEncounter(
    characterIds: readonly string[],
    enemyId: string,
    seed: string,
    transaction: Transaction,
    encounterSnapshot?: ExpeditionEncounterSnapshot,
  ): Promise<{ won: boolean; combatId: string; logs: string[] }> {
    if (!characterIds.length)
      throw new CommandError("秘境小队为空。", "EXPEDITION_PARTY_EMPTY");
    if (encounterSnapshot && encounterSnapshot.enemy.id !== enemyId) {
      throw new CommandError("秘境敌人快照与阶段引用不一致。", "ENEMY_SNAPSHOT_INVALID");
    }
    const enemy = encounterSnapshot?.enemy ?? this.catalog.findEnemy(enemyId);
    if (!enemy) throw new CommandError("秘境敌人不存在。", "ENEMY_NOT_FOUND");
    const enemyMartialArt = encounterSnapshot
      ? encounterSnapshot.martialArt
      : enemy.martialArtId
        ? this.catalog.findMartialArt(enemy.martialArtId)
        : undefined;
    if (
      encounterSnapshot &&
      enemy.martialArtId !== encounterSnapshot.martialArt?.id
    ) {
      throw new CommandError("秘境敌人武技快照不完整。", "ENEMY_SNAPSHOT_INVALID");
    }
    const members = await Promise.all(
      characterIds.map((characterId) => this.fighter(characterId, transaction)),
    );
    const leaderId = characterIds[0]!;
    const party: CombatFighter =
      members.length === 1
        ? members[0]!
        : {
            id: leaderId,
            name: members.map((member) => member.name).join("、"),
            health: members.reduce((total, member) => total + member.health, 0),
            attack: members.reduce((total, member) => total + member.attack, 0),
            spiritualPower: members.reduce(
              (total, member) => total + member.spiritualPower,
              0,
            ),
            defense: Math.floor(
              members.reduce((total, member) => total + member.defense, 0) /
                members.length,
            ),
            speed: Math.max(...members.map((member) => member.speed)),
            skillName: `小队合击·${members.map((member) => member.skillName).join("+")}`,
            skillPower: members.reduce(
              (total, member) => total + member.skillPower,
              0,
            ),
            maxEnergy: members.reduce(
              (total, member) => total + member.maxEnergy,
              0,
            ),
            skillEnergyCost: members.reduce(
              (total, member) => total + member.skillEnergyCost,
              0,
            ),
          };
    const enemyFighter: CombatFighter = {
      id: `enemy:${enemy.id}`,
      name: enemy.name,
      health: enemy.maxHealth,
      attack: enemy.attack,
      spiritualPower: enemy.spiritualPower,
      defense: enemy.defense,
      speed: enemy.speed,
      skillName: enemyMartialArt?.name ?? "攻击",
      skillPower: enemy.attack,
      maxEnergy: Math.max(20, enemy.spiritualPower * 2),
      skillEnergyCost: enemyMartialArt?.energyCost ?? 0,
    };
    const ranked = await this.profile(leaderId, transaction);
    const result = this.engine.resolve(seed, party, enemyFighter, [
      ranked.tactic as CombatTactic,
      "BALANCED",
    ]);
    const row = await CombatInstance.create(
      {
        type: "EXPEDITION",
        status: "COMPLETED",
        challengerId: leaderId,
        opponentId: null,
        seed,
        challengerTactic: ranked.tactic,
        opponentTactic: "BALANCED",
        snapshotData: JSON.stringify({ party, members, enemy: enemyFighter }),
        roundLogData: JSON.stringify(result.logs),
        resultData: JSON.stringify(result),
        resolvedAt: new Date(),
      },
      { transaction },
    );
    const won = result.winnerId === leaderId;
    if (won) {
      for (const characterId of [...new Set(characterIds)].sort()) {
        await this.quests.recordEvent(
          characterId,
          "COMBAT",
          enemy.id,
          1,
          transaction,
        );
      }
    }
    return {
      won,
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

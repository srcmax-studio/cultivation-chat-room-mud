import { createHash } from "node:crypto";
import { Op, type Transaction } from "sequelize";
import { CommandError } from "../../command/CommandError.js";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  SeasonDefinition,
  SeasonRewardDefinition,
} from "../../content/catalog/ContentTypes.js";
import type { Database } from "../../infrastructure/database/Database.js";
import type { DatabaseClock } from "../../infrastructure/database/DatabaseClock.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { RankedProfile } from "../../infrastructure/database/models/RankedProfile.js";
import type { Currency } from "../../infrastructure/database/models/WalletAccount.js";
import type { AdminUser } from "../../infrastructure/database/models/V1Models.js";
import {
  SeasonCompensation,
  SeasonRuntimeState,
  SeasonSettlement,
  SeasonSwitchRecord,
} from "../../infrastructure/database/models/V15Models.js";
import type { AdminService } from "../admin/AdminService.js";
import type { LedgerService } from "../economy/LedgerService.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import type { QuestService } from "../quest/QuestService.js";

const RUNTIME_STATE_ID = "primary";

type SeasonOperation = "SWITCH" | "ROLLBACK" | "SETTLE" | "COMPENSATE";

export interface SeasonStanding {
  characterId: string;
  characterName: string;
  publicId: string;
  points: number;
  wins: number;
  losses: number;
  divisionId: string | null;
  rank: number;
  settled: boolean;
}

export interface SeasonAdminInput {
  operator: AdminUser;
  reason: string;
  requestId: string;
}

export class SeasonService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly database: Database,
    private readonly ledger: LedgerService,
    private readonly inventory: InventoryService,
    private readonly admin: AdminService,
    private readonly clock: DatabaseClock,
    private readonly quests: QuestService,
  ) {}

  async initialize(): Promise<void> {
    await this.database.transaction(async transaction => {
      await this.runtimeState(transaction, true);
    });
  }

  async currentSeason(transaction?: Transaction): Promise<SeasonDefinition> {
    const state = await this.runtimeState(transaction, Boolean(transaction));
    return this.requireSeason(state.currentSeasonId);
  }

  async profile(
    characterId: string,
    transaction?: Transaction,
  ): Promise<RankedProfile> {
    const state = await this.runtimeState(transaction, Boolean(transaction));
    const season = this.requireSeason(state.currentSeasonId);
    const now = await this.databaseNow(transaction);
    const previous = state.previousSeasonId
      ? await RankedProfile.findOne({
          where: { characterId, seasonId: state.previousSeasonId },
          transaction,
        })
      : null;
    const inheritedPoints = this.inheritedPoints(season, previous?.points);
    const [profile] = await RankedProfile.findOrCreate({
      where: { characterId, seasonId: season.id },
      defaults: {
        characterId,
        seasonId: season.id,
        points: inheritedPoints,
        wins: 0,
        losses: 0,
        tactic: previous?.tactic ?? "BALANCED",
        divisionId: this.divisionFor(season, inheritedPoints)?.id ?? null,
        placementMatches: 0,
        lastMatchAt: null,
        lastDecayAt: now,
        inheritedFromSeasonId: previous?.seasonId ?? null,
        settledAt: null,
      },
      transaction,
    });
    if (transaction) {
      await profile.reload({ transaction, lock: transaction.LOCK.UPDATE });
    }
    await this.applyDecay(profile, season, now, transaction);
    return profile;
  }

  async recordRankedMatch(
    leftId: string,
    rightId: string,
    winnerId: string | null,
    transaction: Transaction,
  ): Promise<void> {
    if (winnerId !== null && winnerId !== leftId && winnerId !== rightId) {
      throw new CommandError("论道胜者不在参赛角色中。", "RANKED_WINNER_INVALID");
    }
    const state = await this.runtimeState(transaction, true);
    const season = this.requireSeason(state.currentSeasonId);
    const lastOperation = state.lastSwitchId
      ? await SeasonSwitchRecord.findByPk(state.lastSwitchId, { transaction })
      : null;
    if (
      lastOperation?.action === "SETTLE" &&
      lastOperation.toSeasonId === season.id
    ) {
      throw new CommandError("当前赛季已经结算，不能继续论道。", "SEASON_ALREADY_SETTLED");
    }
    const [left, right] = await Promise.all([
      this.profile(leftId, transaction),
      this.profile(rightId, transaction),
    ]);
    if (left.settledAt || right.settledAt) {
      throw new CommandError("当前赛季已经结算，不能继续论道。", "SEASON_ALREADY_SETTLED");
    }
    const now = await this.databaseNow(transaction);
    const placement = new Map<RankedProfile, boolean>([
      [left, Boolean(season.placement && left.placementMatches < season.placement.matches)],
      [right, Boolean(season.placement && right.placementMatches < season.placement.matches)],
    ]);
    for (const profile of [left, right]) {
      if (placement.get(profile)) {
        profile.placementMatches += 1;
      }
      profile.lastMatchAt = now;
      profile.lastDecayAt = now;
    }
    if (winnerId) {
      const winner = winnerId === leftId ? left : right;
      const loser = winnerId === leftId ? right : left;
      const winnerPlacement = placement.get(winner) ?? false;
      const loserPlacement = placement.get(loser) ?? false;
      winner.wins += 1;
      winner.points += winnerPlacement
        ? season.placement!.winPoints
        : season.winPoints;
      loser.losses += 1;
      loser.points = Math.max(
        0,
        loser.points - (loserPlacement ? season.placement!.lossPoints : season.lossPoints),
      );
    }
    for (const profile of [left, right]) {
      profile.divisionId = this.divisionFor(season, profile.points)?.id ?? null;
    }
    await Promise.all([
      left.save({ transaction }),
      right.save({ transaction }),
    ]);
  }

  async status(characterId: string, transaction?: Transaction): Promise<string[]> {
    const season = await this.currentSeason(transaction);
    const profile = await this.profile(characterId, transaction);
    const division = this.divisionFor(season, profile.points);
    const placement = season.placement
      ? `定级 ${Math.min(profile.placementMatches, season.placement.matches)}/${season.placement.matches}`
      : "无定级阶段";
    const period = season.startsAt && season.endsAt
      ? `${season.startsAt} 至 ${season.endsAt}`
      : "历史兼容赛季未记录固定周期";
    return [
      `当前赛季：${season.name}（${season.id}），${period}。`,
      `${profile.points} 分，${profile.wins} 胜 ${profile.losses} 负，${placement}，段位 ${division?.name ?? "未定"}。`,
      `战术 ${profile.tactic}；${profile.inheritedFromSeasonId ? `继承自 ${profile.inheritedFromSeasonId}` : "本赛季新建资料"}。`,
    ];
  }

  async taskLines(): Promise<string[]> {
    const season = await this.currentSeason();
    const quests = (season.questIds ?? []).map(id => this.catalog.findQuest(id)?.title ?? id);
    const events = (season.worldEventIds ?? []).map(id => this.catalog.findEvent(id)?.name ?? id);
    const bosses = (season.worldBossIds ?? []).map(id => this.catalog.findWorldBoss(id)?.name ?? id);
    return [
      `赛季任务：${quests.length ? quests.join("、") : "无"}`,
      `赛季世界事件：${events.length ? events.join("、") : "无"}`,
      `赛季首领：${bosses.length ? bosses.join("、") : "无"}`,
    ];
  }

  async historyLines(characterId: string): Promise<string[]> {
    const state = await this.runtimeState();
    const settlements = await SeasonSettlement.findAll({
      where: { characterId },
      order: [["settledAt", "DESC"]],
    });
    const bySeason = new Map(settlements.map(row => [row.seasonId, row]));
    return this.catalog.seasons.map(season => {
      const settlement = bySeason.get(season.id);
      const marker = season.id === state.currentSeasonId ? "当前" : "历史";
      if (!settlement) return `[${marker}] ${season.name}（${season.id}）：暂无结算记录。`;
      return `[${marker}] ${season.name}（${season.id}）：第 ${settlement.finalRank} 名，${settlement.finalPoints} 分，奖励档 ${settlement.rewardTierId ?? "无"}。`;
    });
  }

  async leaderboard(seasonQuery?: string, limit = 10): Promise<SeasonStanding[]> {
    const season = seasonQuery
      ? this.catalog.findSeason(seasonQuery)
      : await this.currentSeason();
    if (!season) throw new CommandError("赛季不存在。", "SEASON_NOT_FOUND");
    const settlements = await SeasonSettlement.findAll({
      where: { seasonId: season.id },
      order: [["finalRank", "ASC"]],
      limit,
    });
    const rows = settlements.length
      ? settlements.map(row => ({
          characterId: row.characterId,
          points: row.finalPoints,
          wins: row.finalWins,
          losses: row.finalLosses,
          divisionId: row.divisionId,
          rank: row.finalRank,
          settled: true,
        }))
      : (await RankedProfile.findAll({
          where: { seasonId: season.id },
          order: [["points", "DESC"], ["wins", "DESC"], ["losses", "ASC"], ["createdAt", "ASC"]],
          limit,
        })).map((row, index) => ({
          characterId: row.characterId,
          points: row.points,
          wins: row.wins,
          losses: row.losses,
          divisionId: row.divisionId,
          rank: index + 1,
          settled: Boolean(row.settledAt),
        }));
    const characters = await Character.findAll({
      where: { id: rows.map(row => row.characterId) },
    });
    const names = new Map(characters.map(character => [character.id, character]));
    return rows.map(row => ({
      ...row,
      characterName: names.get(row.characterId)?.name ?? "未知修士",
      publicId: names.get(row.characterId)?.publicId ?? row.characterId,
    }));
  }

  async adminOverview(): Promise<Record<string, unknown>> {
    const state = await this.runtimeState();
    const [switches, settlements, compensations] = await Promise.all([
      SeasonSwitchRecord.findAll({ order: [["createdAt", "DESC"]], limit: 50 }),
      SeasonSettlement.count(),
      SeasonCompensation.count(),
    ]);
    return {
      runtime: state.toJSON(),
      definitions: this.catalog.seasons,
      settlements,
      compensations,
      operations: switches.map(row => row.toJSON()),
    };
  }

  async prometheusLines(): Promise<string[]> {
    const state = await this.runtimeState();
    const [profiles, settlements, compensations] = await Promise.all([
      RankedProfile.count({ where: { seasonId: state.currentSeasonId } }),
      SeasonSettlement.count(),
      SeasonCompensation.count(),
    ]);
    return [
      "# HELP mud_season_info Current season runtime revision.",
      "# TYPE mud_season_info gauge",
      `mud_season_info{season_id="${state.currentSeasonId}",revision="${state.revision}"} 1`,
      "# HELP mud_season_profiles Current-season ranked profiles.",
      "# TYPE mud_season_profiles gauge",
      `mud_season_profiles ${profiles}`,
      "# HELP mud_season_settlements_total Persisted immutable season settlements.",
      "# TYPE mud_season_settlements_total gauge",
      `mud_season_settlements_total ${settlements}`,
      "# HELP mud_season_compensations_total Persisted rollback compensations.",
      "# TYPE mud_season_compensations_total gauge",
      `mud_season_compensations_total ${compensations}`,
    ];
  }

  async switchSeason(
    targetSeasonId: string,
    input: SeasonAdminInput,
  ): Promise<SeasonSwitchRecord> {
    this.validateAdminInput(input);
    const target = this.requireSeason(targetSeasonId);
    return this.database.transaction(async transaction => {
      const existing = await this.existingOperation(input.requestId, "SWITCH", target.id, transaction);
      if (existing) return existing;
      const state = await this.runtimeState(transaction, true);
      if (state.currentSeasonId === target.id) {
        throw new CommandError("目标赛季已经是当前赛季。", "SEASON_ALREADY_CURRENT");
      }
      const from = this.requireSeason(state.currentSeasonId);
      const now = await this.databaseNow(transaction);
      const snapshot = await this.standingSnapshot(from, state, transaction);
      const operation = await SeasonSwitchRecord.create({
        action: "SWITCH",
        fromSeasonId: from.id,
        toSeasonId: target.id,
        status: "COMPLETED",
        operatorAdminId: input.operator.id,
        reason: input.reason.trim(),
        requestId: input.requestId,
        snapshotData: JSON.stringify(snapshot),
        settledCount: 0,
        compensatedCount: 0,
        completedAt: now,
      }, { transaction });
      operation.settledCount = await this.settleProfiles(from, operation.id, now, transaction);
      const expiredQuestCount = await this.quests.closeSeasonPeriods(
        from.id,
        operation.id,
        now,
        transaction,
      );
      const restoredQuestCount = await this.quests.reopenSeasonPeriods(
        target.id,
        now,
        transaction,
      );
      state.previousSeasonId = from.id;
      state.currentSeasonId = target.id;
      state.revision += 1;
      state.switchedAt = now;
      state.lastSwitchId = operation.id;
      await Promise.all([
        operation.save({ transaction }),
        state.save({ transaction }),
        this.audit(input, "SEASON_SWITCH", target.id, {
          fromSeasonId: from.id,
          settledCount: operation.settledCount,
          expiredQuestCount,
          restoredQuestCount,
          revision: state.revision,
        }, transaction),
      ]);
      return operation;
    });
  }

  async settleCurrent(input: SeasonAdminInput): Promise<SeasonSwitchRecord> {
    this.validateAdminInput(input);
    return this.database.transaction(async transaction => {
      const state = await this.runtimeState(transaction, true);
      const season = this.requireSeason(state.currentSeasonId);
      const existing = await this.existingOperation(input.requestId, "SETTLE", season.id, transaction);
      if (existing) return existing;
      const now = await this.databaseNow(transaction);
      const operation = await SeasonSwitchRecord.create({
        action: "SETTLE",
        fromSeasonId: season.id,
        toSeasonId: season.id,
        status: "COMPLETED",
        operatorAdminId: input.operator.id,
        reason: input.reason.trim(),
        requestId: input.requestId,
        snapshotData: JSON.stringify(await this.standingSnapshot(season, state, transaction)),
        settledCount: 0,
        compensatedCount: 0,
        completedAt: now,
      }, { transaction });
      operation.settledCount = await this.settleProfiles(season, operation.id, now, transaction);
      const expiredQuestCount = await this.quests.closeSeasonPeriods(
        season.id,
        operation.id,
        now,
        transaction,
      );
      state.revision += 1;
      state.lastSwitchId = operation.id;
      await Promise.all([
        operation.save({ transaction }),
        state.save({ transaction }),
        this.audit(input, "SEASON_SETTLE", season.id, {
          settledCount: operation.settledCount,
          expiredQuestCount,
          revision: state.revision,
        }, transaction),
      ]);
      return operation;
    });
  }

  async rollback(input: SeasonAdminInput): Promise<SeasonSwitchRecord> {
    this.validateAdminInput(input);
    return this.database.transaction(async transaction => {
      const priorOperation = await SeasonSwitchRecord.findOne({
        where: { requestId: input.requestId },
        transaction,
      });
      if (priorOperation) {
        if (priorOperation.action !== "ROLLBACK") {
          throw new CommandError("requestId 已用于不同的赛季操作。", "IDEMPOTENCY_CONFLICT");
        }
        return priorOperation;
      }
      const state = await this.runtimeState(transaction, true);
      if (!state.previousSeasonId) {
        throw new CommandError("没有可回滚的上一赛季。", "SEASON_ROLLBACK_UNAVAILABLE");
      }
      const from = this.requireSeason(state.currentSeasonId);
      const target = this.requireSeason(state.previousSeasonId);
      const now = await this.databaseNow(transaction);
      const operation = await SeasonSwitchRecord.create({
        action: "ROLLBACK",
        fromSeasonId: from.id,
        toSeasonId: target.id,
        status: "COMPLETED",
        operatorAdminId: input.operator.id,
        reason: input.reason.trim(),
        requestId: input.requestId,
        snapshotData: JSON.stringify(await this.standingSnapshot(from, state, transaction)),
        settledCount: 0,
        compensatedCount: 0,
        completedAt: now,
      }, { transaction });
      operation.compensatedCount = await this.grantCompensations(
        from,
        operation.id,
        now,
        transaction,
      );
      const expiredQuestCount = await this.quests.closeSeasonPeriods(
        from.id,
        operation.id,
        now,
        transaction,
      );
      const restoredQuestCount = await this.quests.reopenSeasonPeriods(
        target.id,
        now,
        transaction,
      );
      await RankedProfile.update(
        { settledAt: null },
        { where: { seasonId: target.id }, transaction },
      );
      state.currentSeasonId = target.id;
      state.previousSeasonId = from.id;
      state.revision += 1;
      state.switchedAt = now;
      state.lastSwitchId = operation.id;
      await Promise.all([
        operation.save({ transaction }),
        state.save({ transaction }),
        this.audit(input, "SEASON_ROLLBACK", target.id, {
          fromSeasonId: from.id,
          compensatedCount: operation.compensatedCount,
          expiredQuestCount,
          restoredQuestCount,
          revision: state.revision,
        }, transaction),
      ]);
      return operation;
    });
  }

  async compensateRollback(
    rollbackId: string,
    input: SeasonAdminInput,
  ): Promise<SeasonSwitchRecord> {
    this.validateAdminInput(input);
    return this.database.transaction(async transaction => {
      const rollback = await SeasonSwitchRecord.findByPk(rollbackId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!rollback || rollback.action !== "ROLLBACK" || !rollback.fromSeasonId) {
        throw new CommandError("赛季回滚记录不存在。", "SEASON_ROLLBACK_NOT_FOUND");
      }
      const existing = await this.existingOperation(
        input.requestId,
        "COMPENSATE",
        rollback.fromSeasonId,
        transaction,
      );
      if (existing) return existing;
      const affected = this.requireSeason(rollback.fromSeasonId);
      const now = await this.databaseNow(transaction);
      const operation = await SeasonSwitchRecord.create({
        action: "COMPENSATE",
        fromSeasonId: rollback.fromSeasonId,
        toSeasonId: rollback.fromSeasonId,
        status: "COMPLETED",
        operatorAdminId: input.operator.id,
        reason: input.reason.trim(),
        requestId: input.requestId,
        snapshotData: JSON.stringify({ rollbackId }),
        settledCount: 0,
        compensatedCount: 0,
        completedAt: now,
      }, { transaction });
      operation.compensatedCount = await this.grantCompensations(
        affected,
        rollback.id,
        now,
        transaction,
      );
      rollback.compensatedCount = await SeasonCompensation.count({
        where: { switchId: rollback.id },
        transaction,
      });
      await Promise.all([
        operation.save({ transaction }),
        rollback.save({ transaction }),
        this.audit(input, "SEASON_COMPENSATE", rollback.id, {
          seasonId: affected.id,
          compensatedCount: operation.compensatedCount,
        }, transaction),
      ]);
      return operation;
    });
  }

  private async settleProfiles(
    season: SeasonDefinition,
    switchId: string,
    now: Date,
    transaction: Transaction,
  ): Promise<number> {
    const profiles = await RankedProfile.findAll({
      where: { seasonId: season.id },
      order: [["points", "DESC"], ["wins", "DESC"], ["losses", "ASC"], ["createdAt", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    let settled = 0;
    for (const [index, profile] of profiles.entries()) {
      const existing = await SeasonSettlement.findOne({
        where: { seasonId: season.id, characterId: profile.characterId },
        transaction,
      });
      if (existing) {
        profile.settledAt = existing.settledAt;
        await profile.save({ transaction });
        continue;
      }
      const placed = !season.placement || profile.placementMatches >= season.placement.matches;
      const tier = placed ? this.rewardTierFor(season, profile.points) : undefined;
      const division = this.divisionFor(season, profile.points);
      const row = await SeasonSettlement.create({
        seasonId: season.id,
        characterId: profile.characterId,
        switchId,
        finalPoints: profile.points,
        finalWins: profile.wins,
        finalLosses: profile.losses,
        placementMatches: profile.placementMatches,
        divisionId: division?.id ?? null,
        finalRank: index + 1,
        rewardTierId: tier?.id ?? null,
        rewardData: JSON.stringify(tier?.rewards ?? {}),
        ledgerTransactionIdsData: "[]",
        settledAt: now,
      }, { transaction });
      const ledgerIds = await this.grantReward(
        profile.characterId,
        tier?.rewards,
        `settlement:${row.id}`,
        transaction,
      );
      row.ledgerTransactionIdsData = JSON.stringify(ledgerIds);
      profile.divisionId = division?.id ?? null;
      profile.settledAt = now;
      await Promise.all([
        row.save({ transaction }),
        profile.save({ transaction }),
      ]);
      settled += 1;
    }
    return settled;
  }

  private async grantCompensations(
    affectedSeason: SeasonDefinition,
    rollbackId: string,
    now: Date,
    transaction: Transaction,
  ): Promise<number> {
    if (!affectedSeason.rollbackCompensation) return 0;
    const profiles = await RankedProfile.findAll({
      where: {
        seasonId: affectedSeason.id,
        [Op.or]: [
          { placementMatches: { [Op.gt]: 0 } },
          { lastMatchAt: { [Op.ne]: null } },
        ],
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    let count = 0;
    for (const profile of profiles) {
      const existing = await SeasonCompensation.findOne({
        where: { switchId: rollbackId, characterId: profile.characterId },
        transaction,
      });
      if (existing) continue;
      const row = await SeasonCompensation.create({
        switchId: rollbackId,
        seasonId: affectedSeason.id,
        characterId: profile.characterId,
        rewardData: JSON.stringify(affectedSeason.rollbackCompensation),
        ledgerTransactionIdsData: "[]",
        requestId: this.requestKey("compensation", rollbackId, profile.characterId),
        grantedAt: now,
      }, { transaction });
      const ledgerIds = await this.grantReward(
        profile.characterId,
        affectedSeason.rollbackCompensation,
        `compensation:${row.id}`,
        transaction,
      );
      row.ledgerTransactionIdsData = JSON.stringify(ledgerIds);
      await row.save({ transaction });
      count += 1;
    }
    return count;
  }

  private async grantReward(
    characterId: string,
    reward: SeasonRewardDefinition | undefined,
    requestScope: string,
    transaction: Transaction,
  ): Promise<string[]> {
    if (!reward) return [];
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("赛季奖励角色不存在。", "CHARACTER_NOT_FOUND");
    const ledgerIds: string[] = [];
    for (const entry of reward.currencies ?? []) {
      const currency = entry.currency as Currency;
      const [player, system] = await Promise.all([
        this.ledger.getOrCreateWallet("CHARACTER", characterId, currency, transaction),
        this.ledger.getSystemWallet(currency, transaction),
      ]);
      const transfer = await this.ledger.transfer({
        fromAccountId: system.id,
        toAccountId: player.id,
        currency,
        amount: BigInt(entry.amount),
        reason: "SEASON_REWARD",
        requestId: this.requestKey(requestScope, currency),
        metadata: { characterId, requestScope },
      }, transaction);
      ledgerIds.push(transfer.transactionId);
    }
    let changedStack = false;
    for (const entry of reward.items ?? []) {
      const item = this.catalog.findItem(entry.itemId);
      if (!item) throw new CommandError("赛季奖励物品不存在。", "SEASON_REWARD_ITEM_NOT_FOUND");
      if (item.unique) {
        for (let index = 0; index < entry.quantity; index += 1) {
          await this.inventory.addUnique(characterId, item, transaction, {
            source: "SEASON_REWARD",
            requestScope,
          });
        }
      } else {
        this.inventory.add(character, item, entry.quantity);
        changedStack = true;
      }
    }
    if (changedStack) await character.save({ transaction });
    return ledgerIds;
  }

  private async applyDecay(
    profile: RankedProfile,
    season: SeasonDefinition,
    now: Date,
    transaction?: Transaction,
  ): Promise<void> {
    const decay = season.decay;
    if (!decay || profile.settledAt) return;
    const activityAt = profile.lastMatchAt ?? profile.createdAt ?? now;
    const eligibleAt = activityAt.getTime() + decay.graceHours * 3_600_000;
    const lastDecayAt = profile.lastDecayAt?.getTime() ?? eligibleAt;
    const baseline = Math.max(lastDecayAt, eligibleAt);
    const intervals = Math.floor(
      (now.getTime() - baseline) / (decay.intervalHours * 3_600_000),
    );
    if (intervals < 1) return;
    profile.points = Math.min(
      profile.points,
      Math.max(
        decay.minimumPoints,
        profile.points - intervals * decay.pointsPerInterval,
      ),
    );
    profile.lastDecayAt = new Date(
      baseline + intervals * decay.intervalHours * 3_600_000,
    );
    profile.divisionId = this.divisionFor(season, profile.points)?.id ?? null;
    await profile.save({ transaction });
  }

  private async runtimeState(
    transaction?: Transaction,
    lock = false,
  ): Promise<SeasonRuntimeState> {
    const configured = this.catalog.currentSeason();
    if (!configured) {
      throw new CommandError("当前没有启用的论道赛季。", "SEASON_NOT_CONFIGURED");
    }
    const now = await this.databaseNow(transaction);
    let state = await SeasonRuntimeState.findByPk(RUNTIME_STATE_ID, {
      transaction,
      ...(transaction && lock ? { lock: transaction.LOCK.UPDATE } : {}),
    });
    if (!state) {
      const previous = await RankedProfile.findOne({
        where: { seasonId: { [Op.ne]: configured.id } },
        order: [["updatedAt", "DESC"], ["seasonId", "ASC"]],
        transaction,
      });
      const previousSeasonId = previous && this.catalog.findSeason(previous.seasonId)
        ? previous.seasonId
        : null;
      [state] = await SeasonRuntimeState.findOrCreate({
        where: { id: RUNTIME_STATE_ID },
        defaults: {
          id: RUNTIME_STATE_ID,
          currentSeasonId: configured.id,
          previousSeasonId,
          revision: 1,
          switchedAt: now,
          lastSwitchId: null,
        },
        transaction,
      });
    }
    if (transaction && lock) {
      await state.reload({ transaction, lock: transaction.LOCK.UPDATE });
    }
    return state;
  }

  private async databaseNow(transaction?: Transaction): Promise<Date> {
    return this.clock.now(transaction);
  }

  private requireSeason(query: string): SeasonDefinition {
    const season = this.catalog.findSeason(query);
    if (!season) throw new CommandError(`赛季不存在：${query}`, "SEASON_NOT_FOUND");
    return season;
  }

  private inheritedPoints(season: SeasonDefinition, previousPoints?: number): number {
    const inheritance = season.inheritance;
    if (!inheritance || previousPoints === undefined) return season.startingPoints;
    const carried = Math.floor(
      Math.max(0, previousPoints - season.startingPoints) * inheritance.carryBps / 10_000,
    );
    return Math.min(
      inheritance.maximumPoints,
      Math.max(inheritance.minimumPoints, season.startingPoints + carried),
    );
  }

  private divisionFor(season: SeasonDefinition, points: number) {
    return [...(season.divisions ?? [])]
      .sort((left, right) => right.minimumPoints - left.minimumPoints)
      .find(division => points >= division.minimumPoints);
  }

  private rewardTierFor(season: SeasonDefinition, points: number) {
    return [...(season.rewardTiers ?? [])]
      .sort((left, right) => right.minimumPoints - left.minimumPoints)
      .find(tier => points >= tier.minimumPoints);
  }

  private async standingSnapshot(
    season: SeasonDefinition,
    state: SeasonRuntimeState,
    transaction: Transaction,
  ): Promise<Record<string, unknown>> {
    const [profiles, profileCount] = await Promise.all([
      RankedProfile.findAll({
        where: { seasonId: season.id },
        order: [["points", "DESC"], ["wins", "DESC"], ["losses", "ASC"], ["createdAt", "ASC"]],
        attributes: ["characterId", "points", "wins", "losses", "divisionId", "placementMatches"],
        limit: 100,
        transaction,
      }),
      RankedProfile.count({ where: { seasonId: season.id }, transaction }),
    ]);
    return {
      runtime: {
        currentSeasonId: state.currentSeasonId,
        previousSeasonId: state.previousSeasonId,
        revision: state.revision,
        switchedAt: state.switchedAt.toISOString(),
      },
      definition: season,
      profileCount,
      standings: profiles.map(profile => profile.toJSON()),
    };
  }

  private async existingOperation(
    requestId: string,
    action: SeasonOperation,
    targetSeasonId: string,
    transaction: Transaction,
  ): Promise<SeasonSwitchRecord | null> {
    const existing = await SeasonSwitchRecord.findOne({ where: { requestId }, transaction });
    if (!existing) return null;
    if (existing.action !== action || existing.toSeasonId !== targetSeasonId) {
      throw new CommandError("requestId 已用于不同的赛季操作。", "IDEMPOTENCY_CONFLICT");
    }
    return existing;
  }

  private validateAdminInput(input: SeasonAdminInput): void {
    if (input.reason.trim().length < 4) {
      throw new CommandError("操作原因至少 4 个字符。", "ADMIN_REASON_REQUIRED");
    }
    if (!input.requestId.trim() || input.requestId.length > 64) {
      throw new CommandError("requestId 必须为 1 到 64 个字符。", "REQUEST_ID_INVALID");
    }
  }

  private audit(
    input: SeasonAdminInput,
    action: string,
    targetId: string,
    metadata: Record<string, unknown>,
    transaction: Transaction,
  ): Promise<void> {
    return this.admin.record({
      operator: input.operator,
      action,
      targetType: "SEASON",
      targetId,
      reason: input.reason.trim(),
      requestId: this.requestKey("audit", input.requestId),
      metadata,
    }, transaction);
  }

  private requestKey(...parts: string[]): string {
    const digest = createHash("sha256").update(parts.join("\u0000")).digest("hex");
    return `season:${digest.slice(0, 56)}`;
  }
}

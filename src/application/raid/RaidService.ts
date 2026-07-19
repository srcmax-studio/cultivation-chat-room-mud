import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  PartyCombatRole,
  TeamRaidDefinition,
} from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import {
  deterministicBps,
  deterministicInteger,
  deterministicSeed,
} from "../../domain/random/DeterministicRandom.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import { ServerHistory } from "../../infrastructure/database/models/ServerHistory.js";
import { MailMessage } from "../../infrastructure/database/models/V1Models.js";
import {
  PartyInstance,
  PartyMemberV13,
  RaidAction,
  RaidParticipant,
  RaidRun,
} from "../../infrastructure/database/models/V13Models.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import type { PartyService } from "../party/PartyService.js";
import type { OrganizationService } from "../organization/OrganizationService.js";
import type { QuestService } from "../quest/QuestService.js";

type RaidCombatAction = "ATTACK" | "DEFEND" | "SUPPORT";

interface RaidState {
  startedByCharacterId: string;
  stageIndex: number;
  round: number;
  stageProgress: number;
  retries: number;
  roundActors: string[];
  clearedStageIds: string[];
}

interface RaidLootAllocation {
  stageId: string;
  itemId: string;
  quantity: number;
  characterId: string;
  proof: string;
}

const ACTIONS: RaidCombatAction[] = ["ATTACK", "DEFEND", "SUPPORT"];
const aligned: Record<PartyCombatRole, RaidCombatAction | null> = {
  VANGUARD: "DEFEND",
  STRIKER: "ATTACK",
  SUPPORT: "SUPPORT",
  FLEX: null,
};

export class RaidService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
    private readonly parties: PartyService,
    private readonly organizations: OrganizationService | undefined,
    private readonly quests: QuestService,
  ) {}

  list(): string[] {
    return this.catalog.teamRaids.map(raid =>
      `${raid.id} / ${raid.name} / ${raid.minPlayers}-${raid.maxPlayers} 人 / ` +
      `${raid.stages.length} 阶段 / 入口 ${raid.entryRoomId}`,
    );
  }

  async start(
    characterId: string,
    query: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const replay = await RaidRun.findOne({ where: { requestId }, transaction });
    if (replay) {
      const requested = this.catalog.findTeamRaid(query)?.id ?? query;
      const state = JSON.parse(replay.stateData) as Partial<RaidState>;
      if (replay.definitionId !== requested || state.startedByCharacterId !== characterId) {
        throw new CommandError("requestId 已用于不同的团队秘境。", "IDEMPOTENCY_CONFLICT");
      }
      return `团队秘境已经开始，实例 ${replay.id}。`;
    }
    const raid = this.catalog.findTeamRaid(query);
    if (!raid) throw new CommandError("团队秘境不存在。", "TEAM_RAID_NOT_FOUND");
    const membership = await this.parties.activeMembership(characterId, transaction);
    if (!membership) throw new CommandError("请先建立队伍。", "PARTY_NOT_FOUND");
    const party = await PartyInstance.findByPk(membership.partyId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!party || party.leaderCharacterId !== characterId) {
      throw new CommandError("只有队长可以开启团队秘境。", "PARTY_LEADER_REQUIRED");
    }
    if (party.status === "IN_RAID") throw new CommandError("队伍已有进行中的团队秘境。", "TEAM_RAID_ACTIVE");
    const members = await PartyMemberV13.findAll({
      where: { partyId: party.id, status: "ACTIVE" },
      order: [["joinedAt", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (members.length < raid.minPlayers || members.length > raid.maxPlayers) {
      throw new CommandError(`该秘境需要 ${raid.minPlayers}-${raid.maxPlayers} 人。`, "TEAM_RAID_PARTY_SIZE");
    }
    if (members.some(member => !member.ready)) {
      throw new CommandError("所有队员必须先准备。", "TEAM_RAID_NOT_READY");
    }
    for (const requiredRole of raid.requiredRoles ?? []) {
      if (!members.some(member => member.role === requiredRole)) {
        throw new CommandError(`队伍缺少定位 ${requiredRole}。`, "TEAM_RAID_ROLE_REQUIRED");
      }
    }
    await this.assertEligibility(members.map(member => member.characterId), raid, transaction);
    const startedAt = new Date();
    const run = await RaidRun.create({
      partyId: party.id,
      definitionId: raid.id,
      requestId,
      seed: deterministicSeed("team-raid", party.id, raid.id, requestId),
      status: "ACTIVE",
      snapshotData: JSON.stringify(raid),
      stateData: JSON.stringify({
        startedByCharacterId: characterId,
        stageIndex: 0,
        round: 1,
        stageProgress: 0,
        retries: 0,
        roundActors: [],
        clearedStageIds: [],
      } satisfies RaidState),
      lootData: null,
      startedAt,
      deadlineAt: new Date(startedAt.getTime() + raid.durationMinutes * 60_000),
      settledAt: null,
    }, { transaction });
    await RaidParticipant.bulkCreate(members.map(member => ({
      raidRunId: run.id,
      characterId: member.characterId,
      role: member.role,
      status: "ACTIVE",
      contribution: "0",
      rewardData: null,
    })), { transaction });
    party.status = "IN_RAID";
    party.targetRaidId = raid.id;
    await party.save({ transaction });
    return `团队秘境「${raid.name}」已开始，实例 ${run.id}，第一阶段「${raid.stages[0]!.name}」。`;
  }

  async status(characterId: string): Promise<string[]> {
    const participant = await RaidParticipant.findOne({
      where: { characterId },
      order: [["createdAt", "DESC"]],
    });
    if (!participant) return ["没有团队秘境记录。"];
    const run = await RaidRun.findByPk(participant.raidRunId);
    if (!run) return ["团队秘境记录已缺失。"];
    const raid = JSON.parse(run.snapshotData) as TeamRaidDefinition;
    const state = JSON.parse(run.stateData) as RaidState;
    const stage = raid.stages[state.stageIndex];
    const participants = await RaidParticipant.findAll({ where: { raidRunId: run.id } });
    return [
      `${raid.name} / ${run.status} / 实例 ${run.id}`,
      stage
        ? `阶段 ${state.stageIndex + 1}/${raid.stages.length}「${stage.name}」 / 回合 ${state.round}/${stage.maxRounds} / 推进 ${state.stageProgress}/${stage.targetContribution}`
        : `全部 ${raid.stages.length} 个阶段已经完成，等待撤离。`,
      ...participants.map(member =>
        `${member.characterId} / ${member.role} / 贡献 ${member.contribution} / ${member.status}`,
      ),
    ];
  }

  async act(
    characterId: string,
    actionText: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const action = actionText.toUpperCase() as RaidCombatAction;
    if (!ACTIONS.includes(action)) throw new CommandError("团队行动仅支持 attack、defend、support。", "RAID_ACTION_INVALID");
    const replay = await RaidAction.findOne({ where: { requestId }, transaction });
    if (replay) {
      if (replay.characterId !== characterId || replay.action !== action) {
        throw new CommandError("requestId 已用于不同的团队行动。", "IDEMPOTENCY_CONFLICT");
      }
      return (JSON.parse(replay.data) as { message: string }).message;
    }
    const candidate = await RaidParticipant.findOne({
      where: { characterId, status: "ACTIVE" },
      order: [["createdAt", "DESC"]],
      transaction,
    });
    if (!candidate) throw new CommandError("没有可行动的团队秘境。", "TEAM_RAID_NOT_ACTIVE");
    const run = await RaidRun.findByPk(candidate.raidRunId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!run || run.status !== "ACTIVE") throw new CommandError("团队秘境当前不可行动。", "TEAM_RAID_NOT_ACTIVE");
    const participant = await RaidParticipant.findByPk(candidate.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!participant || participant.status !== "ACTIVE" || participant.raidRunId !== run.id) {
      throw new CommandError("没有可行动的团队秘境。", "TEAM_RAID_NOT_ACTIVE");
    }
    const raid = JSON.parse(run.snapshotData) as TeamRaidDefinition;
    const state = JSON.parse(run.stateData) as RaidState;
    const stage = raid.stages[state.stageIndex];
    if (!stage) throw new CommandError("全部阶段已经完成，请撤离。", "TEAM_RAID_CLEARED");
    if (run.deadlineAt <= new Date()) {
      const message = "团队秘境超过时限，全队失利。";
      await this.markWiped(run, transaction, message);
      await Promise.all([
        run.save({ transaction }),
        RaidAction.create({
          raidRunId: run.id,
          characterId,
          stageId: stage.id,
          round: state.round,
          attempt: state.retries,
          action,
          requestId,
          contribution: 0,
          proof: deterministicSeed("raid-timeout", run.seed, stage.id, String(state.round), characterId, action),
          data: JSON.stringify({ message }),
          createdAt: new Date(),
        }, { transaction }),
      ]);
      return message;
    }
    const actedStageId = stage.id;
    const actedRound = state.round;
    const acted = await RaidAction.findOne({
      where: {
        raidRunId: run.id,
        characterId,
        stageId: stage.id,
        round: state.round,
        attempt: state.retries,
      },
      transaction,
    });
    if (acted) throw new CommandError("本回合已经行动。", "TEAM_RAID_ALREADY_ACTED");
    const base = deterministicInteger(
      run.seed,
      `${stage.id}:${state.round}:${characterId}:${action}`,
      8,
      16,
    );
    const contribution = base + (aligned[participant.role] === action ? 6 : 0);
    const proof = deterministicSeed(
      "raid-action",
      run.seed,
      stage.id,
      String(state.round),
      characterId,
      action,
      String(contribution),
    );
    state.stageProgress += contribution;
    state.roundActors.push(characterId);
    participant.contribution = (BigInt(participant.contribution) + BigInt(contribution)).toString();
    let message = `${action} 行动贡献 ${contribution}，阶段推进 ${state.stageProgress}/${stage.targetContribution}。`;
    const participants = await RaidParticipant.findAll({
      where: { raidRunId: run.id, status: "ACTIVE" },
      transaction,
    });
    let clearedNow = false;
    if (state.roundActors.length >= participants.length) {
      if (state.stageProgress >= stage.targetContribution) {
        state.clearedStageIds.push(stage.id);
        state.stageIndex += 1;
        state.round = 1;
        state.stageProgress = 0;
        state.roundActors = [];
        const next = raid.stages[state.stageIndex];
        if (next) message += ` 阶段完成，进入「${next.name}」。`;
        else {
          run.status = "CLEARED";
          clearedNow = true;
          message += " 全部阶段完成，可以撤离并分配战利品。";
        }
      } else if (state.round >= stage.maxRounds) {
        message += " 阶段未在限定回合内完成，全队失利。";
        await this.markWiped(run, transaction, message);
      } else {
        state.round += 1;
        state.roundActors = [];
        message += ` 进入第 ${state.round} 回合。`;
      }
    }
    run.stateData = JSON.stringify(state);
    await Promise.all([
      run.save({ transaction }),
      participant.save({ transaction }),
      RaidAction.create({
        raidRunId: run.id,
        characterId,
        stageId: actedStageId,
        round: actedRound,
        attempt: state.retries,
        action,
        requestId,
        contribution,
        proof,
        data: JSON.stringify({ message }),
        createdAt: new Date(),
      }, { transaction }),
    ]);
    if (clearedNow) {
      for (const member of [...participants].sort((left, right) =>
        left.characterId.localeCompare(right.characterId, "en-US"),
      )) {
        await this.quests.recordEvent(
          member.characterId,
          "EVENT",
          raid.id,
          raid.stages.length,
          transaction,
        );
      }
    }
    return message;
  }

  async retry(
    characterId: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const replay = await RaidAction.findOne({ where: { requestId }, transaction });
    if (replay) {
      if (replay.characterId !== characterId || replay.action !== "RETRY") {
        throw new CommandError("requestId 已用于不同的团队操作。", "IDEMPOTENCY_CONFLICT");
      }
      return (JSON.parse(replay.data) as { message: string }).message;
    }
    const { party, run } = await this.leaderRun(characterId, transaction);
    if (run.status !== "WIPED") throw new CommandError("当前团队秘境不需要重试。", "TEAM_RAID_NOT_WIPED");
    const raid = JSON.parse(run.snapshotData) as TeamRaidDefinition;
    const state = JSON.parse(run.stateData) as RaidState;
    if (state.retries >= 2) throw new CommandError("该团队秘境已用尽重试次数。", "TEAM_RAID_RETRIES_EXHAUSTED");
    state.retries += 1;
    state.round = 1;
    state.stageProgress = 0;
    state.roundActors = [];
    run.status = "ACTIVE";
    run.deadlineAt = new Date(Date.now() + raid.durationMinutes * 60_000);
    await RaidParticipant.update({ status: "ACTIVE" }, { where: { raidRunId: run.id }, transaction });
    party.status = "IN_RAID";
    const message = `团队已从第 ${state.stageIndex + 1} 阶段重试（${state.retries}/2）。`;
    run.stateData = JSON.stringify(state);
    await Promise.all([
      run.save({ transaction }),
      party.save({ transaction }),
      RaidAction.create({
        raidRunId: run.id,
        characterId,
        stageId: raid.stages[state.stageIndex]?.id ?? "cleared",
        round: 0,
        attempt: state.retries,
        action: "RETRY",
        requestId,
        contribution: 0,
        proof: deterministicSeed("raid-retry", run.seed, String(state.retries), requestId),
        data: JSON.stringify({ message }),
        createdAt: new Date(),
      }, { transaction }),
    ]);
    return message;
  }

  async extract(
    characterId: string,
    requestId: string,
    transaction: Transaction,
  ): Promise<string> {
    const replay = await RaidAction.findOne({ where: { requestId }, transaction });
    if (replay) {
      if (replay.characterId !== characterId || replay.action !== "EXTRACT") {
        throw new CommandError("requestId 已用于不同的团队操作。", "IDEMPOTENCY_CONFLICT");
      }
      return (JSON.parse(replay.data) as { message: string }).message;
    }
    const { party, run } = await this.leaderRun(characterId, transaction);
    if (!["ACTIVE", "WIPED", "CLEARED"].includes(run.status)) {
      return run.lootData ?? "团队秘境已经撤离。";
    }
    const raid = JSON.parse(run.snapshotData) as TeamRaidDefinition;
    const state = JSON.parse(run.stateData) as RaidState;
    const participants = await RaidParticipant.findAll({
      where: { raidRunId: run.id },
      order: [["characterId", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const characters = await Character.findAll({
      where: { id: participants.map(member => member.characterId) },
      order: [["id", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const characterMap = new Map(characters.map(character => [character.id, character]));
    const allocations: RaidLootAllocation[] = [];
    for (const stageId of state.clearedStageIds) {
      const stage = raid.stages.find(candidate => candidate.id === stageId)!;
      for (const [index, reward] of stage.rewards.entries()) {
        if (deterministicBps(run.seed, `loot:${stage.id}:${reward.itemId}:${index}`) >= reward.chanceBps) continue;
        const ownerIndex = deterministicInteger(
          run.seed,
          `owner:${stage.id}:${reward.itemId}:${index}`,
          0,
          participants.length - 1,
        );
        const owner = participants[ownerIndex]!;
        const item = this.catalog.findItem(reward.itemId)!;
        const character = characterMap.get(owner.characterId)!;
        if (item.unique) {
          for (let quantity = 0; quantity < reward.quantity; quantity += 1) {
            await this.inventory.addUnique(owner.characterId, item, transaction, {
              source: "TEAM_RAID",
              raidRunId: run.id,
              seed: run.seed,
            });
          }
        } else {
          this.inventory.add(character, item, reward.quantity);
        }
        allocations.push({
          stageId: stage.id,
          itemId: item.id,
          quantity: reward.quantity,
          characterId: owner.characterId,
          proof: deterministicSeed(
            "raid-loot",
            run.seed,
            stage.id,
            item.id,
            String(index),
            owner.characterId,
            String(reward.quantity),
          ),
        });
      }
    }
    await Promise.all(characters.map(character => character.save({ transaction })));
    for (const participant of participants) {
      const rewards = allocations.filter(item => item.characterId === participant.characterId);
      participant.status = "EXTRACTED";
      participant.rewardData = JSON.stringify({ contribution: participant.contribution, rewards });
      const member = await PartyMemberV13.findOne({
        where: { partyId: party.id, characterId: participant.characterId, status: "ACTIVE" },
        transaction,
      });
      if (member) {
        member.ready = false;
        member.contribution = (BigInt(member.contribution) + BigInt(participant.contribution)).toString();
        await member.save({ transaction });
      }
      await MailMessage.create({
        characterId: participant.characterId,
        subject: `${raid.name}撤离记录`,
        body: `团队贡献 ${participant.contribution}，战利品分配证明已写入团队秘境重放。`,
        rewardsData: JSON.stringify({ currencies: {}, items: [] }),
        status: "UNREAD",
        claimRequestId: null,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60_000),
        claimedAt: null,
      }, { transaction });
      await this.organizations?.recordTaskEvent(
        participant.characterId,
        "RAID",
        raid.id,
        1,
        transaction,
      );
    }
    const message = `团队撤离完成：清除 ${state.clearedStageIds.length}/${raid.stages.length} 阶段，分配 ${allocations.length} 笔战利品。`;
    run.status = "EXTRACTED";
    run.lootData = JSON.stringify({ message, allocations });
    run.settledAt = new Date();
    party.status = "OPEN";
    await Promise.all([
      run.save({ transaction }),
      party.save({ transaction }),
      ...participants.map(participant => participant.save({ transaction })),
      RaidAction.create({
        raidRunId: run.id,
        characterId,
        stageId: "extract",
        round: 0,
        attempt: state.retries,
        action: "EXTRACT",
        requestId,
        contribution: 0,
        proof: deterministicSeed("raid-extract", run.seed, requestId, String(allocations.length)),
        data: JSON.stringify({ message }),
        createdAt: new Date(),
      }, { transaction }),
      ServerHistory.findOrCreate({
        where: { eventType: "TEAM_RAID", referenceId: run.id },
        defaults: {
          eventType: "TEAM_RAID",
          actorCharacterId: characterId,
          referenceId: run.id,
          summary: message,
          metadata: JSON.stringify({ raidId: raid.id, allocations }),
        },
        transaction,
      }),
    ]);
    return message;
  }

  async replay(characterId: string): Promise<string[]> {
    const participant = await RaidParticipant.findOne({
      where: { characterId },
      order: [["createdAt", "DESC"]],
    });
    if (!participant) return ["没有团队秘境重放记录。"];
    const actions = await RaidAction.findAll({
      where: { raidRunId: participant.raidRunId },
      order: [["createdAt", "ASC"]],
    });
    return actions.map(action =>
      `${action.stageId} / 尝试 ${action.attempt} / 回合 ${action.round} / ${action.characterId} / ${action.action} / ` +
      `贡献 ${action.contribution} / proof=${action.proof}`,
    );
  }

  private async leaderRun(characterId: string, transaction: Transaction) {
    const membership = await this.parties.activeMembership(characterId, transaction);
    if (!membership) throw new CommandError("当前没有队伍。", "PARTY_NOT_FOUND");
    const party = await PartyInstance.findByPk(membership.partyId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!party || party.leaderCharacterId !== characterId) {
      throw new CommandError("只有队长可以执行该操作。", "PARTY_LEADER_REQUIRED");
    }
    const run = await RaidRun.findOne({
      where: { partyId: party.id },
      order: [["createdAt", "DESC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!run) throw new CommandError("没有团队秘境记录。", "TEAM_RAID_NOT_FOUND");
    return { party, run };
  }

  private async markWiped(run: RaidRun, transaction: Transaction, message: string): Promise<void> {
    run.status = "WIPED";
    await RaidParticipant.update(
      { status: "WIPED", rewardData: JSON.stringify({ message }) },
      { where: { raidRunId: run.id, status: "ACTIVE" }, transaction },
    );
  }

  private async assertEligibility(
    characterIds: string[],
    raid: TeamRaidDefinition,
    transaction: Transaction,
  ): Promise<void> {
    const [profiles, cultivation] = await Promise.all([
      CharacterProfile.findAll({ where: { characterId: characterIds }, transaction }),
      CharacterCultivation.findAll({ where: { characterId: characterIds }, transaction }),
    ]);
    const requiredOrder = this.catalog.getRealm(raid.realmRequired)?.order ?? Number.MAX_SAFE_INTEGER;
    if (
      profiles.length !== characterIds.length ||
      profiles.some(profile => profile.roomId !== raid.entryRoomId) ||
      cultivation.length !== characterIds.length ||
      cultivation.some(state => (this.catalog.getRealm(state.realmId)?.order ?? -1) < requiredOrder)
    ) {
      throw new CommandError(
        `全队必须位于 ${raid.entryRoomId} 且达到 ${raid.realmRequired}。`,
        "TEAM_RAID_ELIGIBILITY",
      );
    }
  }
}

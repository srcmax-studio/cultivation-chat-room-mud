import type { CommandRegistry } from "../../command/CommandRegistry.js";
import { CommandError } from "../../command/CommandError.js";
import type { MultiplayerWorldService } from "../multiplayer/MultiplayerWorldService.js";
import type { PartyService } from "../party/PartyService.js";
import { info, success } from "../presentation/CommandResult.js";
import type { RaidService } from "../raid/RaidService.js";

export interface V13CommandDependencies {
  parties: PartyService;
  raids: RaidService;
  multiplayerWorld: MultiplayerWorldService;
}

const aliases: Record<string, string> = {
  列表: "list",
  状态: "status",
  创建: "create",
  邀请: "invite",
  申请: "apply",
  接受: "accept",
  拒绝: "decline",
  批准: "approve",
  转让: "transfer",
  定位: "role",
  准备: "ready",
  匹配: "match",
  退出: "leave",
  开始: "start",
  行动: "act",
  重试: "retry",
  撤离: "extract",
  重放: "replay",
  结算: "settle",
};

const action = (value: string | undefined, fallback: string) =>
  aliases[value ?? ""] ?? value?.toLocaleLowerCase("en-US") ?? fallback;

export function registerV13Commands(
  registry: CommandRegistry,
  dependencies: V13CommandDependencies,
): void {
  registry.register({
    name: "party",
    aliases: ["队伍", "组队", "pt"],
    description: "管理邀请、申请、定位、准备和自动匹配的战斗队伍。",
    usage: "party <status|create|invite|apply|accept|decline|approve|reject|transfer|role|ready|match|leave> ...",
    mutates: args => action(args[0], "status") !== "status",
    async handler(context) {
      const operation = action(context.args[0], "status");
      if (operation === "status") return info(...await dependencies.parties.status(context.session.characterId));
      if (operation === "create") return success(await dependencies.parties.create(
        context.session.characterId,
        context.args[1],
        context.transaction!,
      ));
      if (operation === "invite") {
        if (!context.args[1]) throw new CommandError("请指定玩家。", "PARTY_TARGET_REQUIRED");
        return success(await dependencies.parties.invite(
          context.session.characterId,
          context.args[1],
          context.transaction!,
        ));
      }
      if (operation === "apply") {
        if (!context.args[1]) throw new CommandError("请指定队伍编号。", "PARTY_ID_REQUIRED");
        return success(await dependencies.parties.apply(
          context.session.characterId,
          context.args[1],
          context.transaction!,
        ));
      }
      if (["accept", "decline"].includes(operation)) {
        return success(await dependencies.parties.respondInvite(
          context.session.characterId,
          operation === "accept",
          context.transaction!,
        ));
      }
      if (["approve", "reject"].includes(operation)) {
        if (!context.args[1]) throw new CommandError("请指定申请玩家。", "PARTY_TARGET_REQUIRED");
        return success(await dependencies.parties.reviewApplication(
          context.session.characterId,
          context.args[1],
          operation === "approve",
          context.transaction!,
        ));
      }
      if (operation === "transfer") {
        if (!context.args[1]) throw new CommandError("请指定新队长。", "PARTY_TARGET_REQUIRED");
        return success(await dependencies.parties.transfer(
          context.session.characterId,
          context.args[1],
          context.transaction!,
        ));
      }
      if (operation === "role") {
        if (!context.args[1]) throw new CommandError("请指定战斗定位。", "PARTY_ROLE_REQUIRED");
        return success(await dependencies.parties.setRole(
          context.session.characterId,
          context.args[1],
          context.args[2],
          context.transaction!,
        ));
      }
      if (operation === "ready") {
        return success(await dependencies.parties.setReady(
          context.session.characterId,
          !["off", "false", "取消"].includes(context.args[1]?.toLocaleLowerCase("en-US") ?? "on"),
          context.transaction!,
        ));
      }
      if (operation === "match") {
        if (!context.args[1]) throw new CommandError("请指定团队秘境。", "TEAM_RAID_REQUIRED");
        return success(await dependencies.parties.match(
          context.session.characterId,
          context.args[1],
          context.transaction!,
        ));
      }
      if (operation === "leave") return success(await dependencies.parties.leave(
        context.session.characterId,
        context.transaction!,
      ));
      throw new CommandError("队伍操作无效。", "PARTY_ACTION_INVALID");
    },
  });

  registry.register({
    name: "raid",
    aliases: ["团本", "团队秘境", "rd"],
    description: "推进可重试、可撤离并保存分配证明的团队秘境。",
    usage: "raid <list|start|status|act|retry|extract|replay> ...",
    mutates: args => !["list", "status", "replay"].includes(action(args[0], "status")),
    async handler(context) {
      const operation = action(context.args[0], "status");
      if (operation === "list") return info(...dependencies.raids.list());
      if (operation === "status") return info(...await dependencies.raids.status(context.session.characterId));
      if (operation === "replay") return info(...await dependencies.raids.replay(context.session.characterId));
      if (operation === "start") {
        if (!context.args[1]) throw new CommandError("请指定团队秘境。", "TEAM_RAID_REQUIRED");
        return success(await dependencies.raids.start(
          context.session.characterId,
          context.args[1],
          context.requestId,
          context.transaction!,
        ));
      }
      if (operation === "act") {
        if (!context.args[1]) throw new CommandError("请指定 attack、defend 或 support。", "RAID_ACTION_REQUIRED");
        return success(await dependencies.raids.act(
          context.session.characterId,
          context.args[1],
          context.requestId,
          context.transaction!,
        ));
      }
      if (operation === "retry") return success(await dependencies.raids.retry(
        context.session.characterId,
        context.requestId,
        context.transaction!,
      ));
      if (operation === "extract") return success(await dependencies.raids.extract(
        context.session.characterId,
        context.requestId,
        context.transaction!,
      ));
      throw new CommandError("团队秘境操作无效。", "TEAM_RAID_ACTION_INVALID");
    },
  });

  registry.register({
    name: "worldplay",
    aliases: ["多人事件", "世界协作", "mp"],
    description: "参与世界首领和区域公共事件并查看反挂机贡献证明。",
    usage: "worldplay <list|start|status|act|settle|replay> ...",
    mutates: args => !["list", "status", "replay"].includes(action(args[0], "list")),
    async handler(context) {
      const operation = action(context.args[0], "list");
      if (operation === "list") return info(...await dependencies.multiplayerWorld.list());
      if (operation === "status") {
        if (!context.args[1]) throw new CommandError("请指定实例编号。", "MULTIPLAYER_INSTANCE_REQUIRED");
        return info(...await dependencies.multiplayerWorld.status(context.args[1]));
      }
      if (operation === "replay") {
        if (!context.args[1]) throw new CommandError("请指定实例编号。", "MULTIPLAYER_INSTANCE_REQUIRED");
        return info(...await dependencies.multiplayerWorld.replay(context.args[1]));
      }
      if (operation === "start") {
        if (!context.args[1]) throw new CommandError("请指定世界首领或多人事件。", "MULTIPLAYER_DEFINITION_REQUIRED");
        return success(await dependencies.multiplayerWorld.start(
          context.args[1],
          context.requestId,
          context.transaction!,
        ));
      }
      if (operation === "act") {
        if (!context.args[1] || !context.args[2]) {
          throw new CommandError("用法：worldplay act <实例> <行动>", "MULTIPLAYER_ACTION_USAGE");
        }
        return success(await dependencies.multiplayerWorld.contribute(
          context.session.characterId,
          context.args[1],
          context.args[2],
          context.requestId,
          context.transaction!,
        ));
      }
      if (operation === "settle") {
        if (!context.args[1]) throw new CommandError("请指定实例编号。", "MULTIPLAYER_INSTANCE_REQUIRED");
        return success(await dependencies.multiplayerWorld.settle(
          context.args[1],
          false,
          context.transaction!,
        ));
      }
      throw new CommandError("多人世界操作无效。", "MULTIPLAYER_ACTION_INVALID");
    },
  });
}

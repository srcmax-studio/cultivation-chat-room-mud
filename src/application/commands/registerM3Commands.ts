import type { CommandRegistry } from "../../command/CommandRegistry.js";
import {
  failure,
  info,
  success,
} from "../presentation/CommandResult.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import type { ChatService } from "../social/ChatService.js";
import type { ModerationService } from "../social/ModerationService.js";
import type { PlayerTransferService } from "../social/PlayerTransferService.js";
import type { SocialService } from "../social/SocialService.js";
import type { TargetResolver } from "../social/TargetResolver.js";
import type { GroupResourceService } from "../social/GroupResourceService.js";
export interface M3CommandDependencies {
  chat: ChatService;
  social: SocialService;
  transfer: PlayerTransferService;
  moderation: ModerationService;
  targets: TargetResolver;
  groupResources: GroupResourceService;
}
const actionAliases: Record<string, string> = {
  添加: "add",
  接受: "accept",
  删除: "remove",
  列表: "list",
  屏蔽: "add",
  取消: "remove",
  发起: "propose",
  拒绝: "reject",
  状态: "status",
  创建: "create",
  邀请: "invite",
  成员: "members",
  公告: "announce",
  任命: "appoint",
  退出: "leave",
  世界: "world",
  城市: "city",
  附近: "nearby",
  群组: "group",
  仓库: "storage",
  存入: "deposit",
  取出: "withdraw",
  群任务: "tasks",
  开启任务: "task-start",
  领取贡献: "task-claim",
  禁言: "mute",
  封禁: "ban",
  解除禁言: "unmute",
  解除封禁: "unban",
};
function action(value: string | undefined, fallback = ""): string {
  return (
    actionAliases[value ?? ""] ?? value?.toLocaleLowerCase("en-US") ?? fallback
  );
}
export function registerM3Commands(
  registry: CommandRegistry,
  d: M3CommandDependencies,
): void {
  registry.register({
    name: "say",
    aliases: ["说话", "附近说", "sa"],
    description: "向同地点玩家发言。",
    usage: "say <内容>",
    mutates: true,
    async handler(c) {
      if (!c.args.length) return failure("用法：say <内容>");
      return success(
        await d.chat.send(
          c.session.characterId,
          "nearby",
          c.args.join(" "),
          c.transaction!,
        ),
      );
    },
  });
  registry.register({
    name: "chat",
    aliases: ["聊天", "频道", "ch"],
    description: "向世界、城市、附近或群组频道发言。",
    usage: "chat <world|city|nearby|group> <内容>",
    mutates: true,
    async handler(c) {
      const channel = action(c.args.shift());
      const body = c.args.join(" ");
      if (channel === "group")
        return success(
          await d.chat.group(c.session.characterId, body, c.transaction!),
        );
      if (!["world", "city", "nearby"].includes(channel))
        return failure("用法：chat <world|city|nearby|group> <内容>");
      return success(
        await d.chat.send(
          c.session.characterId,
          channel as "world" | "city" | "nearby",
          body,
          c.transaction!,
        ),
      );
    },
  });
  registry.register({
    name: "tell",
    aliases: ["私聊", "密语", "te"],
    description: "按编号或精确昵称私聊玩家。",
    usage: "tell <玩家> <内容>",
    mutates: true,
    async handler(c) {
      const target = c.args.shift();
      if (!target || !c.args.length) return failure("用法：tell <玩家> <内容>");
      return success(
        await d.chat.tell(
          c.session.characterId,
          target,
          c.args.join(" "),
          c.transaction!,
        ),
      );
    },
  });
  registry.register({
    name: "reply",
    aliases: ["回复", "回话", "re"],
    description: "回复最近私聊对象。",
    usage: "reply <内容>",
    mutates: true,
    async handler(c) {
      if (!c.args.length) return failure("用法：reply <内容>");
      return success(
        await d.chat.reply(
          c.session.characterId,
          c.args.join(" "),
          c.transaction!,
        ),
      );
    },
  });
  registry.register({
    name: "messages",
    aliases: ["消息", "记录", "ms"],
    description: "查看最近聊天记录。",
    usage: "messages [数量]",
    mutates: false,
    async handler(c) {
      return info(
        ...(await d.chat.history(
          c.session.characterId,
          Number(c.args[0] ?? 20),
        )),
      );
    },
  });
  registry.register({
    name: "who",
    aliases: ["在线", "谁在", "w"],
    description: "查看在线玩家。",
    usage: "who",
    mutates: false,
    async handler() {
      return info(...(await d.chat.who()));
    },
  });
  registry.register({
    name: "profile",
    aliases: ["档案", "角色资料", "pf"],
    description: "查看玩家公开资料。",
    usage: "profile [玩家]",
    mutates: false,
    async handler(c) {
      const target = c.args[0]
        ? await d.targets.resolve(c.args[0])
        : await Character.findByPk(c.session.characterId);
      if (!target) return failure("角色不存在。");
      const cultivation = await CharacterCultivation.findByPk(target.id);
      return info(
        `${target.name}（${target.publicId}）`,
        `境界：${cultivation?.realmId ?? "未知"} / 修为：${cultivation?.cultivation ?? 0}`,
        `论道星级：${target.rank}`,
      );
    },
  });
  registry.register({
    name: "transfer",
    aliases: ["转账", "转给", "tr"],
    description: "向玩家转账。",
    usage: "transfer <玩家> <金额> [mundane|spirit]",
    mutates: true,
    async handler(c) {
      const [target, amount, currency] = c.args;
      if (!target || !amount)
        return failure("用法：transfer <玩家> <金额> [mundane|spirit]");
      return success(
        await d.transfer.transfer(
          c.session.characterId,
          target,
          amount,
          currency === "spirit" ? "SPIRIT_STONE" : "MUNDANE",
          c.requestId,
          c.transaction!,
        ),
      );
    },
  });
  registry.register({
    name: "friend",
    aliases: ["好友", "道友", "fr"],
    description: "管理好友请求。",
    usage: "friend <add|accept|remove|list> [玩家]",
    mutates: (args) => action(args[0], "list") !== "list",
    async handler(c) {
      const result = await d.social.friend(
        c.session.characterId,
        action(c.args[0], "list"),
        c.args[1],
        c.transaction!,
      );
      return Array.isArray(result) ? info(...result) : success(result);
    },
  });
  registry.register({
    name: "block",
    aliases: ["屏蔽", "黑名单", "bl"],
    description: "管理黑名单。",
    usage: "block <add|remove|list> [玩家]",
    mutates: (args) => action(args[0], "list") !== "list",
    async handler(c) {
      const result = await d.social.block(
        c.session.characterId,
        action(c.args[0], "list"),
        c.args[1],
        c.transaction!,
      );
      return Array.isArray(result) ? info(...result) : success(result);
    },
  });
  registry.register({
    name: "contract",
    aliases: ["结契", "契约", "ct"],
    description: "发起、处理或取消结契。",
    usage: "contract <propose|accept|reject|cancel|status> [玩家或编号]",
    mutates: (args) => action(args[0], "status") !== "status",
    async handler(c) {
      const result = await d.social.contract(
        c.session.characterId,
        action(c.args[0], "status"),
        c.args[1],
        c.transaction!,
      );
      return Array.isArray(result) ? info(...result) : success(result);
    },
  });
  registry.register({
    name: "group",
    aliases: ["群组", "群", "gr"],
    description: "创建和管理玩家群组。",
    usage: "group <create|invite|accept|members|announce|appoint|leave|storage|deposit|withdraw|tasks|task-start|task-claim> ...",
    mutates: (args) => !["status", "members", "storage", "tasks"].includes(
      action(args[0], "status"),
    ),
    async handler(c) {
      const operation = action(c.args[0], "status");
      if (operation === "storage") {
        return info(...await d.groupResources.storage(c.session.characterId));
      }
      if (operation === "deposit" || operation === "withdraw") {
        const quantity = Number(c.args[2] ?? "1");
        if (!c.args[1] || !Number.isSafeInteger(quantity) || quantity < 1) {
          return failure("用法：group deposit|withdraw <物品> [数量]");
        }
        return success(await d.groupResources.transferItem(
          c.session.characterId,
          operation,
          c.args[1],
          quantity,
          c.transaction!,
        ));
      }
      if (operation === "tasks") {
        return info(...await d.groupResources.taskList(c.session.characterId));
      }
      if (operation === "task-start" || operation === "task-claim") {
        if (!c.args[1]) return failure("请指定群任务。");
        return success(operation === "task-start"
          ? await d.groupResources.startTask(c.session.characterId, c.args[1], c.transaction!)
          : await d.groupResources.claimTask(c.session.characterId, c.args[1], c.requestId, c.transaction!));
      }
      const result = await d.social.group(
        c.session.characterId,
        operation,
        c.args.slice(1),
        c.transaction!,
      );
      return Array.isArray(result) ? info(...result) : success(result);
    },
  });
  registry.register({
    name: "report",
    aliases: ["举报", "报告", "rp"],
    description: "举报玩家并持久化证据入口。",
    usage: "report <玩家> <原因>",
    mutates: true,
    async handler(c) {
      const target = c.args.shift();
      if (!target || !c.args.length)
        return failure("用法：report <玩家> <原因>");
      return success(
        await d.moderation.report(
          c.session.characterId,
          target,
          c.args.join(" "),
          c.transaction!,
        ),
      );
    },
  });
  registry.register({
    name: "appeal",
    aliases: ["申诉", "申辩", "ap"],
    description: "提交禁言或封禁申诉。",
    usage: "appeal <理由>",
    mutates: true,
    allowedDuringRetreat: true,
    async handler(c) {
      return success(
        await d.moderation.appeal(
          c.session.accountId,
          c.args.join(" "),
          c.transaction!,
        ),
      );
    },
  });
  registry.register({
    name: "moderate",
    aliases: ["管理", "处置", "mod"],
    description: "执行禁言或封禁管理操作。",
    usage: "moderate <mute|ban|unmute|unban> <玩家> [分钟] <原因>",
    mutates: true,
    minimumRole: "MODERATOR",
    async handler(c) {
      const [kindInput, target, ...rest] = c.args;
      const kind = action(kindInput);
      if (!["mute", "ban", "unmute", "unban"].includes(kind) || !target)
        return failure(
          "用法：moderate <mute|ban|unmute|unban> <玩家> [分钟] <原因>",
        );
      const timed = kind === "mute" || kind === "ban";
      const minutes = timed ? Number(rest.shift() ?? 60) : 0;
      return success(
        await d.moderation.moderate(
          c.session.accountId,
          target,
          kind.toUpperCase() as "MUTE" | "BAN" | "UNMUTE" | "UNBAN",
          minutes,
          rest.join(" "),
          c.requestId,
          c.transaction!,
        ),
      );
    },
  });
}

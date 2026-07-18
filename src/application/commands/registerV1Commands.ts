import type { CommandRegistry } from "../../command/CommandRegistry.js";
import { CommandError } from "../../command/CommandError.js";
import type { ProgressionService } from "../progression/ProgressionService.js";
import type { CraftingService } from "../crafting/CraftingService.js";
import type { EventService } from "../events/EventService.js";
import type { OrganizationService } from "../organization/OrganizationService.js";
import type { TradeService } from "../economy/TradeService.js";
import type { TribulationService } from "../cultivation/TribulationService.js";
import type { DiscordBindingService } from "../integrations/DiscordBindingService.js";
import type { AbilityService } from "../cultivation/AbilityService.js";
import type { CaveService } from "../cultivation/CaveService.js";
import { info, success } from "../presentation/CommandResult.js";
import type { PlayerSessionService } from "../auth/PlayerSessionService.js";
import type { GatheringService } from "../gathering/GatheringService.js";
import type { ProfessionService } from "../profession/ProfessionService.js";
import type { ProductionOrderService } from "../crafting/ProductionOrderService.js";
import type { ContentCurrency } from "../../content/catalog/ContentTypes.js";

export interface V1CommandDependencies {
  progression: ProgressionService;
  crafting: CraftingService;
  events: EventService;
  organizations: OrganizationService;
  trade: TradeService;
  tribulation: TribulationService;
  discordBindings: DiscordBindingService;
  abilities: AbilityService;
  caves: CaveService;
  playerSessions: PlayerSessionService;
  gathering: GatheringService;
  professions: ProfessionService;
  productionOrders: ProductionOrderService;
  timeZone: string;
}

const aliases: Record<string, string> = {
  下一步: "next",
  列表: "list",
  查看: "read",
  领取: "claim",
  选择: "choose",
  开始: "start",
  结算: "settle",
  贡献: "contribute",
  发起: "offer",
  接受: "accept",
  拒绝: "decline",
  出售: "sell",
  购买: "buy",
  取消: "cancel",
  创建: "create",
  邀请: "invite",
  任命: "appoint",
  升级: "upgrade",
  存入: "deposit",
  取出: "withdraw",
  状态: "status",
  收徒: "propose",
  结束: "end",
  准备: "prepare",
  推进: "advance",
  绑定码: "code",
  施展: "use",
  撤销: "revoke",
  全部: "all",
  目录: "directory",
  申请: "apply",
  审核: "applications",
  批准: "approve",
  退出: "leave",
  解散: "disband",
  公告: "announce",
  建设: "build",
  队列: "queue",
  研究: "research",
  任务: "task",
  外交: "diplomacy",
  日志: "logs",
  提交: "submit",
};

function action(value: string | undefined, fallback: string): string {
  return aliases[value ?? ""] ?? value?.toLocaleLowerCase("en-US") ?? fallback;
}

function quantity(value: string | undefined): number {
  if (!value || !/^\d+$/u.test(value)) throw new CommandError("数量必须是正整数。", "INVALID_QUANTITY");
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) throw new CommandError("数量必须是正整数。", "INVALID_QUANTITY");
  return parsed;
}

function amount(value: string | undefined): bigint {
  if (!value || !/^\d+$/u.test(value) || BigInt(value) < 1n) {
    throw new CommandError("金额必须是正整数。", "INVALID_AMOUNT");
  }
  return BigInt(value);
}

function currency(value: string | undefined): ContentCurrency {
  const aliases: Record<string, ContentCurrency> = {
    mundane: "MUNDANE", "世俗": "MUNDANE", "世俗货币": "MUNDANE",
    spirit: "SPIRIT_STONE", "灵石": "SPIRIT_STONE",
    credit: "NETWORK_CREDIT", "灵网积分": "NETWORK_CREDIT",
    sect: "SECT_CONTRIBUTION", "宗门贡献": "SECT_CONTRIBUTION",
    merit: "MERIT", "功德": "MERIT",
    inspiration: "INSPIRATION", "灵感": "INSPIRATION",
  };
  const resolved = aliases[value?.toLocaleLowerCase("en-US") ?? ""];
  if (!resolved) throw new CommandError("货币仅支持 mundane、spirit、credit、sect、merit、inspiration。", "CURRENCY_INVALID");
  return resolved;
}

export function registerV1Commands(registry: CommandRegistry, d: V1CommandDependencies): void {
  registry.register({
    name: "sessions",
    aliases: ["会话", "设备", "ses"],
    description: "查看或撤销已登录的浏览器设备会话。",
    usage: "sessions <list|revoke|all> [会话ID]",
    mutates: args => action(args[0], "list") !== "list",
    async handler(context) {
      const operation = action(context.args[0], "list");
      if (operation === "list") {
        const sessions = await d.playerSessions.list(context.session.accountId);
        const lines = sessions.length
          ? sessions.map(session =>
              `${session.id}${session.id === context.session.browserSessionId ? " [当前]" : ""} | ${session.deviceName} | ${session.remoteAddress} | 有效至 ${session.expiresAt.toLocaleString()}`,
            )
          : ["当前没有有效的浏览器会话。"];
        return {
          type: "info",
          title: "浏览器会话",
          lines,
          view: "sessions",
          data: {
            sessions: sessions.map(session => ({
              ...session,
              current: session.id === context.session.browserSessionId,
              expiresAt: session.expiresAt.toISOString(),
              lastUsedAt: session.lastUsedAt.toISOString(),
              createdAt: session.createdAt.toISOString(),
            })),
          },
        };
      }
      if (operation === "revoke") {
        const sessionId = context.args[1];
        if (!sessionId) throw new CommandError("请指定要撤销的会话 ID。", "SESSION_ID_REQUIRED");
        const revoked = await d.playerSessions.revoke(
          context.session.accountId,
          sessionId,
          "USER_REVOKED",
          context.transaction,
        );
        if (!revoked) throw new CommandError("会话不存在或已经撤销。", "SESSION_NOT_FOUND");
        return success("浏览器会话已撤销。");
      }
      if (operation === "all") {
        const count = await d.playerSessions.revokeAll(
          context.session.accountId,
          "USER_REVOKED_ALL",
          context.session.browserSessionId,
          context.transaction,
        );
        return success(`已撤销 ${count} 个其他浏览器会话。`);
      }
      throw new CommandError("会话操作仅支持 list、revoke 或 all。", "SESSION_ACTION_INVALID");
    },
  });

  registry.register({
    name: "discord",
    aliases: ["Discord绑定", "绑定", "dc"],
    description: "生成一次性 Discord 绑定码或查看绑定状态。",
    usage: "discord <code|status>",
    mutates: args => action(args[0], "status") === "code",
    async handler(context) {
      const operation = action(context.args[0], "status");
      if (operation === "status") {
        const binding = await d.discordBindings.accountBinding(context.session.accountId);
        return info(binding
          ? `已绑定 Discord 用户 ${binding.discordUserId}。`
          : "尚未绑定 Discord。游戏不会要求或使用玩家恢复密钥进行绑定。");
      }
      if (operation === "code") {
        const generated = await d.discordBindings.createCode(
          context.session.accountId,
          context.session.characterId,
          context.transaction!,
        );
        return success(
          `一次性绑定码：${generated.code}`,
          `有效期至 ${generated.expiresAt.toLocaleString()}，仅在 Discord /绑定 命令中使用。`,
        );
      }
      throw new CommandError("Discord 操作仅支持 code 或 status。", "DISCORD_ACTION_INVALID");
    },
  });

  registry.register({
    name: "tribulation",
    aliases: ["渡劫", "天劫", "tb"],
    description: "准备、推进或查看固定种子的持久化渡劫阶段。",
    usage: "tribulation <list|prepare|status|advance> [渡劫]",
    mutates: args => ["prepare", "advance"].includes(action(args[0], "status")),
    async handler(context) {
      const operation = action(context.args[0], "status");
      if (operation === "list") return info(...d.tribulation.list());
      if (operation === "status") return info(await d.tribulation.status(context.session.characterId));
      if (operation === "prepare") {
        if (!context.args[1]) throw new CommandError("请指定渡劫定义。", "TRIBULATION_REQUIRED");
        return success(await d.tribulation.prepare(context.session.characterId, context.args[1], context.transaction!));
      }
      if (operation === "advance") return success(await d.tribulation.advance(context.session.characterId, context.transaction!));
      throw new CommandError("渡劫操作无效。", "TRIBULATION_ACTION_INVALID");
    },
  });

  registry.register({
    name: "guide",
    aliases: ["引导", "新手", "gui"],
    description: "查看或推进持久化新手引导。",
    usage: "guide [next]",
    mutates: args => action(args[0], "status") === "next",
    async handler(context) {
      return info(...await d.progression.tutorial(
        context.session.characterId,
        action(context.args[0], "status"),
        context.transaction,
      ));
    },
  });

  registry.register({
    name: "vitals",
    aliases: ["生息", "资源", "vt"],
    description: "按数据库时间恢复并查看饱食、灵力与持续状态。",
    usage: "vitals",
    mutates: true,
    async handler(context) {
      return info(...await d.progression.vitals(context.session.characterId, context.transaction));
    },
  });

  registry.register({
    name: "ability",
    aliases: ["术法", "神通", "abi"],
    description: "查看已载入的主动与被动能力，或施展已习得的主动术法。",
    usage: "ability <list|use> [术法]",
    mutates: args => action(args[0], "list") === "use",
    async handler(context) {
      const operation = action(context.args[0], "list");
      if (operation === "list") {
        return info(...await d.abilities.list(context.session.characterId));
      }
      if (operation === "use") {
        const query = context.args.slice(1).join(" ").trim();
        if (!query) throw new CommandError("请指定要施展的术法。", "ABILITY_REQUIRED");
        return success(await d.abilities.use(
          context.session.characterId,
          query,
          context.requestId,
          context.transaction!,
        ));
      }
      throw new CommandError("术法操作仅支持 list 或 use。", "ABILITY_ACTION_INVALID");
    },
  });

  registry.register({
    name: "cave",
    aliases: ["洞府", "静室", "cav"],
    description: "查看、创建或升级账本结算的持久化洞府。",
    usage: "cave <list|status|create|upgrade> [洞府]",
    mutates: args => ["create", "upgrade"].includes(action(args[0], "status")),
    async handler(context) {
      const operation = action(context.args[0], "status");
      if (operation === "list") return info(...d.caves.list());
      if (operation === "status") {
        return info(...await d.caves.status(context.session.characterId));
      }
      if (operation === "create") {
        const query = context.args.slice(1).join(" ").trim();
        if (!query) throw new CommandError("请指定洞府。", "CAVE_REQUIRED");
        return success(await d.caves.create(
          context.session.characterId,
          query,
          context.requestId,
          context.transaction!,
        ));
      }
      if (operation === "upgrade") {
        return success(await d.caves.upgrade(
          context.session.characterId,
          context.requestId,
          context.transaction!,
        ));
      }
      throw new CommandError("洞府操作无效。", "CAVE_ACTION_INVALID");
    },
  });

  registry.register({
    name: "time",
    aliases: ["时间", "时辰", "ti"],
    description: "查看服务器时区、日期和昼夜状态。",
    usage: "time",
    mutates: false,
    async handler() {
      const now = new Date();
      const hour = Number(new Intl.DateTimeFormat("en-US", {
        timeZone: d.timeZone,
        hour: "2-digit",
        hourCycle: "h23",
      }).format(now));
      return info(
        `服务器时间：${now.toLocaleString("zh-CN", { timeZone: d.timeZone })}`,
        `时区：${d.timeZone} / ${hour >= 6 && hour < 18 ? "白昼" : "夜晚"}`,
      );
    },
  });

  registry.register({
    name: "daoheart",
    aliases: ["道心", "心性", "dh"],
    description: "查看长期道心倾向或处理道心事件。",
    usage: "daoheart [events|choose <事件> <选项>]",
    mutates: args => action(args[0], "status") === "choose",
    async handler(context) {
      const operation = action(context.args[0], "status");
      if (operation === "events") {
        return info(...d.progression.daoheartEvents());
      }
      if (operation === "choose") {
        const [, event, choice] = context.args;
        if (!event || !choice) throw new CommandError("用法：daoheart choose <事件> <选项>", "DAOHEART_USAGE");
        return success(await d.progression.chooseDaoheart(
          context.session.characterId,
          event,
          choice,
          context.transaction!,
        ));
      }
      return info(...await d.progression.daoheart(context.session.characterId));
    },
  });

  registry.register({
    name: "mail",
    aliases: ["邮件", "信箱", "ml"],
    description: "查看邮件并幂等领取附件。",
    usage: "mail <list|read|claim> [邮件编号]",
    mutates: args => ["read", "claim"].includes(action(args[0], "list")),
    async handler(context) {
      const operation = action(context.args[0], "list");
      if (operation === "list") return info(...await d.progression.listMail(context.session.characterId));
      const id = context.args[1];
      if (!id) throw new CommandError("请指定邮件编号。", "MAIL_ID_REQUIRED");
      if (operation === "read") return info(...await d.progression.readMail(context.session.characterId, id, context.transaction!));
      if (operation === "claim") return success(await d.progression.claimMail(
        context.session.characterId,
        id,
        context.requestId,
        context.transaction!,
      ));
      throw new CommandError("邮件操作仅支持 list、read、claim。", "MAIL_ACTION_INVALID");
    },
  });

  registry.register({
    name: "heal",
    aliases: ["治疗", "疗伤", "hl"],
    description: "治疗经脉损伤、走火入魔等持续状态。",
    usage: "heal",
    mutates: true,
    async handler(context) {
      return success(await d.progression.heal(context.session.characterId, context.transaction!));
    },
  });

  registry.register({
    name: "achievements",
    aliases: ["成就", "功业", "ach"],
    description: "刷新并查看持久化成就。",
    usage: "achievements",
    mutates: true,
    async handler(context) {
      return info(...await d.progression.achievements(context.session.characterId, context.transaction!));
    },
  });

  registry.register({
    name: "recipes",
    aliases: ["配方", "方录", "rc"],
    description: "查看内容包提供的生产配方。",
    usage: "recipes",
    mutates: false,
    async handler() {
      return info(...d.crafting.recipes());
    },
  });

  registry.register({
    name: "professions",
    aliases: ["职业", "技艺", "prof"],
    description: "查看四条生活职业线的等级和熟练度。",
    usage: "professions",
    mutates: false,
    async handler(context) {
      return info(...await d.professions.status(context.session.characterId));
    },
  });

  registry.register({
    name: "gather",
    aliases: ["采集", "采掘", "gath"],
    description: "开始、查看或结算可恢复的固定种子采集任务。",
    usage: "gather <list|start|status|settle> [区域] [节点]",
    mutates: args => ["start", "settle"].includes(action(args[0], "list")),
    async handler(context) {
      const operation = action(context.args[0], "list");
      if (operation === "list") return info(...d.gathering.list());
      if (operation === "status") return info(await d.gathering.status(context.session.characterId));
      if (operation === "start") {
        const zone = context.args[1];
        const node = context.args[2];
        if (!zone || !node) {
          throw new CommandError("用法：gather start <区域> <节点>", "GATHERING_USAGE");
        }
        return success(await d.gathering.start(
          context.session.characterId,
          zone,
          node,
          context.requestId,
          context.transaction!,
        ));
      }
      if (operation === "settle") {
        return success(await d.gathering.settle(
          context.session.characterId,
          context.transaction!,
        ));
      }
      throw new CommandError("采集操作无效。", "GATHERING_ACTION_INVALID");
    },
  });

  registry.register({
    name: "orders",
    aliases: ["产单", "订单", "ord"],
    description: "查看或幂等领取账本结算的生产委托。",
    usage: "orders <list|claim> [委托]",
    mutates: args => action(args[0], "list") === "claim",
    async handler(context) {
      const operation = action(context.args[0], "list");
      if (operation === "list") return info(...d.productionOrders.list());
      if (operation === "claim") {
        const query = context.args.slice(1).join(" ").trim();
        if (!query) throw new CommandError("请指定生产委托。", "PRODUCTION_ORDER_REQUIRED");
        return success(await d.productionOrders.claim(
          context.session.characterId,
          query,
          context.requestId,
          context.transaction!,
        ));
      }
      throw new CommandError("生产委托操作无效。", "PRODUCTION_ORDER_ACTION_INVALID");
    },
  });

  registry.register({
    name: "craft",
    aliases: ["制造", "生产", "cr"],
    description: "开始、查看或结算固定种子的生产任务。",
    usage: "craft <start|status|settle> [配方]",
    mutates: args => ["start", "settle"].includes(action(args[0], "status")),
    async handler(context) {
      const operation = action(context.args[0], "status");
      if (operation === "status") return info(await d.crafting.status(context.session.characterId));
      if (operation === "start") {
        const recipe = context.args[1];
        if (!recipe) throw new CommandError("请指定配方。", "RECIPE_REQUIRED");
        return success(await d.crafting.start(context.session.characterId, recipe, context.requestId, context.transaction!));
      }
      if (operation === "settle") return success(await d.crafting.settle(context.session.characterId, context.transaction!));
      throw new CommandError("生产操作仅支持 start、status、settle。", "CRAFT_ACTION_INVALID");
    },
  });

  registry.register({
    name: "events",
    aliases: ["事件", "奇遇", "ev"],
    description: "查看、触发和参与持久化动态或世界事件。",
    usage: "events <list|start|choose|contribute> ...",
    mutates: args => action(args[0], "list") !== "list",
    async handler(context) {
      const operation = action(context.args[0], "list");
      if (operation === "list") return info(...await d.events.list(context.session.characterId));
      if (operation === "start") {
        if (!context.args[1]) throw new CommandError("请指定动态事件。", "EVENT_REQUIRED");
        return success(await d.events.startDynamic(context.session.characterId, context.args[1], context.transaction!));
      }
      if (operation === "choose") {
        if (!context.args[1] || !context.args[2]) throw new CommandError("用法：events choose <实例> <选项>", "EVENT_CHOICE_USAGE");
        return success(await d.events.choose(
          context.session.characterId,
          context.args[1],
          context.args[2],
          context.requestId,
          context.transaction!,
        ));
      }
      if (operation === "contribute") {
        if (!context.args[1]) throw new CommandError("请指定世界事件实例。", "WORLD_EVENT_REQUIRED");
        return success(await d.events.contribute(context.session.characterId, context.args[1], context.transaction!));
      }
      throw new CommandError("事件操作无效。", "EVENT_ACTION_INVALID");
    },
  });

  registry.register({
    name: "trade",
    aliases: ["交易", "易物", "td"],
    description: "使用托管完成玩家物品与货币交易。",
    usage: "trade <list|offer|accept|decline> ...",
    mutates: args => action(args[0], "list") !== "list",
    async handler(context) {
      const operation = action(context.args[0], "list");
      if (operation === "list") return info(...await d.trade.list(context.session.characterId));
      if (operation === "offer") {
        const [, target, item, quantityText, priceText] = context.args;
        if (!target || !item) throw new CommandError("用法：trade offer <玩家> <物品> <数量> <价格>", "TRADE_USAGE");
        return success(await d.trade.offer(
          context.session.characterId,
          target,
          item,
          quantity(quantityText),
          amount(priceText),
          context.requestId,
          context.transaction!,
        ));
      }
      const id = context.args[1];
      if (!id) throw new CommandError("请指定交易编号。", "TRADE_ID_REQUIRED");
      if (operation === "accept") return success(await d.trade.accept(context.session.characterId, id, context.requestId, context.transaction!));
      if (operation === "decline") return success(await d.trade.decline(context.session.characterId, id, context.transaction!));
      throw new CommandError("交易操作无效。", "TRADE_ACTION_INVALID");
    },
  });

  registry.register({
    name: "auction",
    aliases: ["拍卖", "市场", "au"],
    description: "使用含税费和托管的拍卖市场。",
    usage: "auction <list|sell|buy|cancel> ...",
    mutates: args => action(args[0], "list") !== "list",
    async handler(context) {
      const operation = action(context.args[0], "list");
      if (operation === "list") return info(...await d.trade.auctionList());
      if (operation === "sell") {
        const [, item, quantityText, priceText] = context.args;
        if (!item) throw new CommandError("用法：auction sell <物品> <数量> <价格>", "AUCTION_USAGE");
        return success(await d.trade.auctionSell(
          context.session.characterId,
          item,
          quantity(quantityText),
          amount(priceText),
          context.requestId,
          context.transaction!,
        ));
      }
      const id = context.args[1];
      if (!id) throw new CommandError("请指定拍卖编号。", "AUCTION_ID_REQUIRED");
      if (operation === "buy") return success(await d.trade.auctionBuy(context.session.characterId, id, context.requestId, context.transaction!));
      if (operation === "cancel") return success(await d.trade.auctionCancel(context.session.characterId, id, context.transaction!));
      throw new CommandError("拍卖操作无效。", "AUCTION_ACTION_INVALID");
    },
  });

  registry.register({
    name: "sect",
    aliases: ["宗门", "门派", "se"],
    description: "管理宗门成员、职位、成长、队列、任务、研究、外交和审计。",
    usage: "sect <status|directory|create|apply|applications|approve|decline|invite|accept|appoint|leave|disband|announce|contribute|upgrade|build|queue|research|task|diplomacy|deposit|withdraw|logs> ...",
    mutates: args => !["status", "directory", "applications", "logs"].includes(action(args[0], "status")),
    async handler(context) {
      const operation = action(context.args[0], "status");
      if (operation === "status") return info(...await d.organizations.status(context.session.characterId));
      if (operation === "directory") return info(...await d.organizations.directory());
      if (operation === "create") {
        if (!context.args[1]) throw new CommandError("请指定宗门名称。", "SECT_NAME_REQUIRED");
        return success(await d.organizations.create(context.session.characterId, context.args[1], context.requestId, context.transaction!));
      }
      if (operation === "apply") {
        if (!context.args[1]) throw new CommandError("请指定宗门编号或名称。", "SECT_ID_REQUIRED");
        return success(await d.organizations.apply(
          context.session.characterId,
          context.args[1],
          context.args.slice(2).join(" "),
          context.transaction!,
        ));
      }
      if (operation === "applications") {
        return info(...await d.organizations.applications(context.session.characterId, context.transaction!));
      }
      if (["approve", "decline", "reject"].includes(operation)) {
        if (!context.args[1]) throw new CommandError("请指定入门申请编号。", "SECT_APPLICATION_REQUIRED");
        return success(await d.organizations.reviewApplication(
          context.session.characterId,
          context.args[1],
          operation === "approve",
          context.transaction!,
        ));
      }
      if (operation === "invite") {
        if (!context.args[1]) throw new CommandError("请指定玩家。", "SECT_TARGET_REQUIRED");
        return success(await d.organizations.invite(context.session.characterId, context.args[1], context.transaction!));
      }
      if (operation === "accept") {
        if (!context.args[1]) throw new CommandError("请指定宗门编号。", "SECT_ID_REQUIRED");
        return success(await d.organizations.accept(context.session.characterId, context.args[1], context.transaction!));
      }
      if (operation === "appoint") {
        if (!context.args[1] || !context.args[2]) throw new CommandError("用法：sect appoint <玩家> <elder|steward|member>", "SECT_APPOINT_USAGE");
        return success(await d.organizations.appoint(context.session.characterId, context.args[1], context.args[2], context.transaction!));
      }
      if (operation === "leave") return success(await d.organizations.leave(
        context.session.characterId,
        context.transaction!,
      ));
      if (operation === "disband") {
        if (!context.args[1]) throw new CommandError("请精确输入宗门编号确认解散。", "SECT_ID_REQUIRED");
        return success(await d.organizations.disband(
          context.session.characterId,
          context.args[1],
          context.requestId,
          context.transaction!,
        ));
      }
      if (operation === "announce") {
        const text = context.args.slice(1).join(" ").trim();
        if (!text) throw new CommandError("请填写宗门公告。", "SECT_ANNOUNCEMENT_REQUIRED");
        return success(await d.organizations.announce(context.session.characterId, text, context.transaction!));
      }
      if (operation === "contribute") {
        return success(await d.organizations.contribute(
          context.session.characterId,
          currency(context.args[1]),
          amount(context.args[2]),
          context.requestId,
          context.transaction!,
        ));
      }
      if (operation === "upgrade") {
        if (!context.args[1]) throw new CommandError("请指定设施。", "FACILITY_REQUIRED");
        return success(await d.organizations.upgrade(context.session.characterId, context.args[1], context.requestId, context.transaction!));
      }
      if (operation === "build") {
        if (!context.args[1]) throw new CommandError("请指定设施。", "FACILITY_REQUIRED");
        return success(await d.organizations.startFacilityBuild(
          context.session.characterId,
          context.args[1],
          context.requestId,
          context.transaction!,
        ));
      }
      if (operation === "queue") {
        const queueAction = action(context.args[1], "status");
        if (["status", "list"].includes(queueAction)) {
          return info(...await d.organizations.queueStatus(context.session.characterId));
        }
        if (queueAction === "settle") {
          if (!context.args[2]) throw new CommandError("请指定队列任务编号。", "SECT_QUEUE_REQUIRED");
          return success(await d.organizations.settleQueue(
            context.session.characterId,
            context.args[2],
            context.transaction!,
          ));
        }
        throw new CommandError("队列操作仅支持 status 或 settle。", "SECT_QUEUE_ACTION_INVALID");
      }
      if (operation === "research") {
        const researchAction = action(context.args[1], "list");
        if (researchAction === "list") return info(...await d.organizations.researchList(context.session.characterId));
        if (researchAction === "start") {
          if (!context.args[2]) throw new CommandError("请指定研究。", "SECT_RESEARCH_REQUIRED");
          return success(await d.organizations.startResearch(
            context.session.characterId,
            context.args[2],
            context.requestId,
            context.transaction!,
          ));
        }
        throw new CommandError("研究操作仅支持 list 或 start。", "SECT_RESEARCH_ACTION_INVALID");
      }
      if (operation === "task") {
        const taskAction = action(context.args[1], "list");
        if (taskAction === "list") return info(...await d.organizations.taskList(context.session.characterId));
        if (taskAction === "start") {
          if (!context.args[2]) throw new CommandError("请指定宗门任务。", "SECT_TASK_REQUIRED");
          return success(await d.organizations.startTask(
            context.session.characterId,
            context.args[2],
            context.requestId,
            context.transaction!,
          ));
        }
        if (taskAction === "submit") {
          if (!context.args[2]) throw new CommandError("请指定宗门任务和数量。", "SECT_TASK_REQUIRED");
          return success(await d.organizations.contributeTaskItem(
            context.session.characterId,
            context.args[2],
            quantity(context.args[3] ?? "1"),
            context.transaction!,
          ));
        }
        throw new CommandError("宗门任务操作仅支持 list、start 或 submit。", "SECT_TASK_ACTION_INVALID");
      }
      if (operation === "diplomacy") {
        const diplomacyAction = action(context.args[1], "list");
        if (diplomacyAction === "list") return info(...await d.organizations.diplomacyList(context.session.characterId));
        if (diplomacyAction === "propose") {
          if (!context.args[2] || !context.args[3]) throw new CommandError("用法：sect diplomacy propose <宗门> <关系>", "SECT_DIPLOMACY_USAGE");
          return success(await d.organizations.proposeDiplomacy(
            context.session.characterId,
            context.args[2],
            context.args[3],
            context.requestId,
            context.transaction!,
          ));
        }
        if (["accept", "decline", "reject"].includes(diplomacyAction)) {
          if (!context.args[2]) throw new CommandError("请指定外交提案编号。", "SECT_DIPLOMACY_REQUIRED");
          return success(await d.organizations.respondDiplomacy(
            context.session.characterId,
            context.args[2],
            diplomacyAction === "accept",
            context.transaction!,
          ));
        }
        throw new CommandError("外交操作无效。", "SECT_DIPLOMACY_ACTION_INVALID");
      }
      if (operation === "deposit" || operation === "withdraw") {
        if (!context.args[1]) throw new CommandError("请指定物品和数量。", "WAREHOUSE_USAGE");
        return success(await d.organizations.warehouse(
          context.session.characterId,
          operation,
          context.args[1],
          quantity(context.args[2] ?? "1"),
          context.transaction!,
        ));
      }
      if (operation === "logs") return info(...await d.organizations.logs(context.session.characterId));
      throw new CommandError("宗门操作无效。", "SECT_ACTION_INVALID");
    },
  });

  registry.register({
    name: "mentor",
    aliases: ["师徒", "传道", "mt"],
    description: "建立、接受、结束或查看师徒关系。",
    usage: "mentor <propose|accept|end|list> [玩家或关系编号]",
    mutates: args => action(args[0], "list") !== "list",
    async handler(context) {
      const lines = await d.organizations.mentor(
        context.session.characterId,
        action(context.args[0], "list"),
        context.args[1],
        context.requestId,
        context.transaction!,
      );
      return info(...lines);
    },
  });
}

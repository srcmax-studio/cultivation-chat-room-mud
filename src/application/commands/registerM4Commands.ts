import type { CommandRegistry } from "../../command/CommandRegistry.js";
import {
  failure,
  info,
  success,
} from "../presentation/CommandResult.js";
import type { CombatService } from "../combat/CombatService.js";
import type { CompanyService } from "../company/CompanyService.js";
import type { ExpeditionService } from "../expedition/ExpeditionService.js";
import type { LeaderboardService } from "../ranking/LeaderboardService.js";
import type { SeasonService } from "../season/SeasonService.js";
export interface M4CommandDependencies {
  combat: CombatService;
  company: CompanyService;
  expedition: ExpeditionService;
  leaderboard: LeaderboardService;
  season: SeasonService;
}
const aliases: Record<string, string> = {
  接受: "accept",
  拒绝: "decline",
  日志: "log",
  战术: "tactic",
  列表: "list",
  进入: "enter",
  加入: "join",
  状态: "status",
  探索: "explore",
  撤离: "extract",
  行业: "industries",
  创建: "create",
  投资: "invest",
  订单: "order",
  结算: "settle",
  任命: "appoint",
  赛况: "status",
  任务: "tasks",
  历史: "history",
  榜单: "leaderboard",
};
const a = (v: string | undefined, d = "") =>
  aliases[v ?? ""] ?? v?.toLocaleLowerCase("en-US") ?? d;
export function registerM4Commands(
  r: CommandRegistry,
  d: M4CommandDependencies,
): void {
  r.register({
    name: "challenge",
    aliases: ["切磋", "挑战", "du"],
    description: "发起友好切磋或论道排位。",
    usage: "challenge <玩家> [friendly|ranked]",
    mutates: true,
    async handler(c) {
      const [target, type] = c.args;
      if (!target) return failure("用法：challenge <玩家> [friendly|ranked]");
      return success(
        await d.combat.challenge(
          c.session.characterId,
          target,
          type === "ranked" ? "RANKED" : "FRIENDLY_DUEL",
          c.transaction!,
        ),
      );
    },
  });
  r.register({
    name: "duel",
    aliases: ["应战", "对决", "dv"],
    description: "接受或拒绝挑战。",
    usage: "duel <accept|decline> [编号]",
    mutates: true,
    async handler(c) {
      const action = a(c.args[0]);
      if (!["accept", "decline"].includes(action))
        return failure("用法：duel <accept|decline> [编号]");
      return success(
        await d.combat.respond(
          c.session.characterId,
          action === "accept",
          c.args[1],
          c.transaction!,
        ),
      );
    },
  });
  r.register({
    name: "combat",
    aliases: ["战斗", "战况", "cb"],
    description: "设置战术或查看战斗日志。",
    usage: "combat <tactic|log> ...",
    mutates: (args) => a(args[0]) === "tactic",
    async handler(c) {
      const action = a(c.args[0]);
      if (action === "tactic")
        return success(
          await d.combat.setTactic(
            c.session.characterId,
            c.args[1] ?? "",
            c.transaction!,
          ),
        );
      if (action === "log") {
        const combat = await d.combat.logView(c.session.characterId, c.args[1]);
        return {
          type: "info",
          title: combat.combat.title,
          lines: combat.entries.map(entry => entry.text),
          view: "combat-log",
          data: combat,
        };
      }
      return failure("用法：combat <tactic|log> ...");
    },
  });
  r.register({
    name: "rank",
    aliases: ["论道", "排位", "rk"],
    description: "查看论道赛季积分。",
    usage: "rank",
    mutates: true,
    async handler(c) {
      return info(await d.combat.rank(c.session.characterId, c.transaction!));
    },
  });
  r.register({
    name: "season",
    aliases: ["赛季", "赛年", "ssn"],
    description: "查看当前赛季规则、任务、历史和指定赛季榜单。",
    usage: "season <status|tasks|history|leaderboard> [赛季]",
    mutates: (args) => a(args[0], "status") === "status",
    async handler(c) {
      const action = a(c.args[0], "status");
      if (action === "status") return info(...(await d.season.status(c.session.characterId, c.transaction)));
      if (action === "tasks") return info(...(await d.season.taskLines()));
      if (action === "history") return info(...(await d.season.historyLines(c.session.characterId)));
      if (action === "leaderboard") {
        const rows = await d.season.leaderboard(c.args[1]);
        return info(...(rows.length
          ? rows.map(row => `${row.rank}. ${row.characterName}(${row.publicId}) — ${row.points}分 ${row.wins}胜`)
          : ["暂无论道排行记录。"]));
      }
      return failure("用法：season <status|tasks|history|leaderboard> [赛季]");
    },
  });
  r.register({
    name: "leaderboard",
    aliases: ["排行榜", "榜单", "lb"],
    description: "查看境界、论道、任务或秘境榜。",
    usage: "leaderboard <realm|rank|quest|expedition>",
    mutates: false,
    async handler(c) {
      return info(...(await d.leaderboard.list(c.args[0] ?? "rank", c.args[1])));
    },
  });
  r.register({
    name: "history",
    aliases: ["历史", "大事记", "his"],
    description: "查看服务器永久历史。",
    usage: "history",
    mutates: false,
    async handler() {
      return info(...(await d.leaderboard.history()));
    },
  });
  r.register({
    name: "expedition",
    aliases: ["秘境", "探索秘境", "ex"],
    description: "进入、探索和撤离持久化秘境。",
    usage: "expedition <list|enter|join|status|explore|extract> [秘境或实例]",
    mutates: (args) => ["enter", "join", "explore", "extract"].includes(
      a(args[0], "status"),
    ),
    async handler(c) {
      const action = a(c.args[0], "status");
      if (action === "list") return info(...(await d.expedition.list()));
      if (action === "enter")
        return success(
          await d.expedition.enter(
            c.session.characterId,
            c.args[1] ?? "",
            c.transaction!,
          ),
        );
      if (action === "join")
        return success(
          await d.expedition.join(
            c.session.characterId,
            c.args[1] ?? "",
            c.transaction!,
          ),
        );
      if (action === "status")
        return info(await d.expedition.status(c.session.characterId));
      if (action === "explore")
        return info(
          await d.expedition.explore(c.session.characterId, c.transaction!),
        );
      if (action === "extract")
        return success(
          await d.expedition.extract(c.session.characterId, c.transaction!),
        );
      return failure(
        "用法：expedition <list|enter|join|status|explore|extract> [秘境或实例]",
      );
    },
  });
  r.register({
    name: "company",
    aliases: ["公司", "灵业", "coi"],
    description: "创建、投资和经营事务化公司。",
    usage: "company <industries|create|status|invest|order|settle|appoint> ...",
    mutates: (args) => ["create", "invest", "order", "settle", "appoint"].includes(
      a(args[0], "status"),
    ),
    async handler(c) {
      const action = a(c.args[0], "status");
      if (action === "industries") return info(...d.company.industries());
      if (action === "create")
        return success(
          await d.company.create(
            c.session.characterId,
            c.args[1] ?? "",
            c.args[2] ?? "",
            c.requestId,
            c.transaction!,
          ),
        );
      if (action === "status")
        return info(
          ...(await d.company.status(c.session.characterId, c.transaction!)),
        );
      if (action === "invest")
        return success(
          await d.company.invest(
            c.session.characterId,
            c.args[1] ?? "",
            c.requestId,
            c.transaction!,
          ),
        );
      if (action === "order")
        return success(
          await d.company.startOrder(
            c.session.characterId,
            c.args[1] ?? "",
            c.requestId,
            c.transaction!,
          ),
        );
      if (action === "settle")
        return success(
          await d.company.settleOrder(
            c.session.characterId,
            c.args[1] ?? "",
            c.transaction!,
          ),
        );
      if (action === "appoint")
        return success(
          await d.company.appoint(
            c.session.characterId,
            c.args[1] ?? "",
            c.args[2] ?? "",
            c.transaction!,
          ),
        );
      return failure(
        "用法：company <industries|create|status|invest|order|settle|appoint> ...",
      );
    },
  });
}

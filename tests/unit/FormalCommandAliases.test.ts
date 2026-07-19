import { describe, expect, it } from "vitest";
import type { CoreCommandDependencies } from "../../src/application/commands/registerCoreCommands.js";
import {
  registerM2Commands,
  type M2CommandDependencies,
} from "../../src/application/commands/registerM2Commands.js";
import type { M3CommandDependencies } from "../../src/application/commands/registerM3Commands.js";
import type { M4CommandDependencies } from "../../src/application/commands/registerM4Commands.js";
import type { V1CommandDependencies } from "../../src/application/commands/registerV1Commands.js";
import type { V13CommandDependencies } from "../../src/application/commands/registerV13Commands.js";
import { CommandRegistry } from "../../src/command/CommandRegistry.js";
import { UNAUTHENTICATED_COMMAND_ALIASES } from "../../src/session/UnauthenticatedCommandAliases.js";
import { registerAllCommands } from "../../src/application/commands/registerAllCommands.js";

describe("正式命令别名规范", () => {
  it("每条正式命令同时提供中文别名和不超过四字符的短指令", () => {
    const registry = new CommandRegistry();
    registerAllCommands(registry, {
      core: {} as CoreCommandDependencies,
      m2: {} as M2CommandDependencies,
      m3: {} as M3CommandDependencies,
      m4: {} as M4CommandDependencies,
      v1: {} as V1CommandDependencies,
      v13: {} as V13CommandDependencies,
    });

    for (const command of registry.list()) {
      const aliases = command.aliases ?? [];
      const chineseAlias = aliases.find((alias) =>
        /\p{Script=Han}/u.test(alias),
      );
      const shortAlias = aliases.find((alias) => /^[a-z?]{1,4}$/u.test(alias));
      expect(chineseAlias, `${command.name} 缺少中文别名`).toBeTruthy();
      expect(shortAlias, `${command.name} 缺少短指令`).toBeTruthy();
      expect(registry.get(chineseAlias!)).toBe(command);
      expect(registry.get(shortAlias!)).toBe(command);
      expect(command.description.trim(), `${command.name} 缺少描述`).not.toBe("");
      expect(command.usage.trim(), `${command.name} 缺少用法`).not.toBe("");
    }
  });

  it("登录前命令也提供中文别名和短指令", () => {
    for (const [command, aliases] of Object.entries(
      UNAUTHENTICATED_COMMAND_ALIASES,
    )) {
      expect(
        aliases.some((alias) => /\p{Script=Han}/u.test(alias)),
        `${command} 缺少中文别名`,
      ).toBe(true);
      expect(
        aliases.some((alias) => /^[a-z]{1,2}$/u.test(alias)),
        `${command} 缺少短指令`,
      ).toBe(true);
    }
  });

  it("复合命令的查询子操作不开启写事务", () => {
    const registry = new CommandRegistry();
    registerAllCommands(registry, {
      core: {} as CoreCommandDependencies,
      m2: {} as M2CommandDependencies,
      m3: {} as M3CommandDependencies,
      m4: {} as M4CommandDependencies,
      v1: {} as V1CommandDependencies,
      v13: {} as V13CommandDependencies,
    });
    const mutates = (name: string, args: string[]) => {
      const policy = registry.get(name)!.mutates;
      return typeof policy === "function" ? policy(args) : policy;
    };

    expect(mutates("academy", ["courses"])).toBe(false);
    expect(mutates("academy", ["study"])).toBe(true);
    expect(mutates("equipment", ["status"])).toBe(false);
    expect(mutates("friend", ["list"])).toBe(false);
    expect(mutates("group", ["members"])).toBe(false);
    expect(mutates("combat", ["log"])).toBe(false);
    expect(mutates("season", ["status"])).toBe(true);
    expect(mutates("season", ["history"])).toBe(false);
    expect(mutates("expedition", ["status"])).toBe(false);
    expect(mutates("company", ["status"])).toBe(false);
    expect(mutates("party", ["status"])).toBe(false);
    expect(mutates("party", ["ready"])).toBe(true);
    expect(mutates("raid", ["replay"])).toBe(false);
    expect(mutates("worldplay", ["list"])).toBe(false);
  });

  it("正式任务命令同时输出进行中步骤与结构化视图", async () => {
    const registry = new CommandRegistry();
    const quests = [{
      id: "guided_quest",
      title: "有指引的任务",
      category: "LONG",
      description: "验证正式命令渲染。",
      status: "ACTIVE",
      steps: [{
        id: "guided_step",
        text: "执行 expedition explore。",
        current: 1,
        required: 3,
        complete: false,
      }],
      rewards: {},
      period: {
        kind: "DAILY" as const,
        periodKey: "D:2026-07-19",
        label: "2026/07/19 日常",
        startsAt: "2026-07-18T16:00:00.000Z",
        endsAt: "2026-07-19T16:00:00.000Z",
        refreshAt: "2026-07-19T16:00:00.000Z",
        timezone: "Asia/Shanghai",
        availability: "OPEN" as const,
      },
      history: { completedPeriods: 2 },
    }];
    const questList = {
      serverNow: "2026-07-19T00:00:00.000Z",
      timeZone: "Asia/Shanghai",
      quests,
    };
    registerM2Commands(registry, {
      quests: { view: async () => questList },
    } as unknown as M2CommandDependencies);

    const context = {
      requestId: "quest-lines",
      session: { characterId: "character" } as never,
      args: [],
    };
    const definitions = ["quests", "任务", "qs"].map(name => registry.get(name)!);
    const results = await Promise.all(definitions.map(definition => definition.handler(context)));
    const [result, chineseResult, shortResult] = results;

    expect(definitions[1]).toBe(definitions[0]);
    expect(definitions[2]).toBe(definitions[0]);
    expect(definitions[0]!.mutates).toBe(false);
    expect(definitions[0]!.description).toBe("查看当前任务周期、进度和历史摘要。");
    expect(definitions[0]!.usage).toBe("quests");
    expect(chineseResult).toEqual(result);
    expect(shortResult).toEqual(result);
    expect(result!.lines.join("\n")).toContain(
      "[ ] 执行 expedition explore。（1/3）",
    );
    expect(result!.lines.join("\n")).toContain(
      "本期 D:2026-07-19",
    );
    expect(result!.lines.join("\n")).toContain(
      "2026/07/20 00:00:00（Asia/Shanghai）",
    );
    expect(result!.lines.join("\n")).toContain("累计完成 2 期");
    expect(result!.view).toBe("quests");
    expect(result!.data).toEqual(questList);
  });
});

import { describe, expect, it } from "vitest";
import {
  registerCoreCommands,
  type CoreCommandDependencies,
} from "../../src/application/commands/registerCoreCommands.js";
import {
  registerM2Commands,
  type M2CommandDependencies,
} from "../../src/application/commands/registerM2Commands.js";
import {
  registerM3Commands,
  type M3CommandDependencies,
} from "../../src/application/commands/registerM3Commands.js";
import {
  registerM4Commands,
  type M4CommandDependencies,
} from "../../src/application/commands/registerM4Commands.js";
import { CommandRegistry } from "../../src/command/CommandRegistry.js";
import { UNAUTHENTICATED_COMMAND_ALIASES } from "../../src/session/UnauthenticatedCommandAliases.js";

describe("正式命令别名规范", () => {
  it("每条正式命令同时提供中文别名和不超过四字符的短指令", () => {
    const registry = new CommandRegistry();
    registerCoreCommands(registry, {} as CoreCommandDependencies);
    registerM2Commands(registry, {} as M2CommandDependencies);
    registerM3Commands(registry, {} as M3CommandDependencies);
    registerM4Commands(registry, {} as M4CommandDependencies);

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
});

import type { CommandRegistry } from "../../command/CommandRegistry.js";
import {
  registerCoreCommands,
  type CoreCommandDependencies,
} from "./registerCoreCommands.js";
import {
  registerM2Commands,
  type M2CommandDependencies,
} from "./registerM2Commands.js";
import {
  registerM3Commands,
  type M3CommandDependencies,
} from "./registerM3Commands.js";
import {
  registerM4Commands,
  type M4CommandDependencies,
} from "./registerM4Commands.js";
import {
  registerV1Commands,
  type V1CommandDependencies,
} from "./registerV1Commands.js";
import {
  registerV13Commands,
  type V13CommandDependencies,
} from "./registerV13Commands.js";

export interface AllCommandDependencies {
  core: CoreCommandDependencies;
  m2: M2CommandDependencies;
  m3: M3CommandDependencies;
  m4: M4CommandDependencies;
  v1: V1CommandDependencies;
  v13: V13CommandDependencies;
}

/** 正式入口的唯一命令装配点，确保帮助、测试和运行时使用同一份命令集合。 */
export function registerAllCommands(
  registry: CommandRegistry,
  dependencies: AllCommandDependencies,
): void {
  registerCoreCommands(registry, dependencies.core);
  registerM2Commands(registry, dependencies.m2);
  registerM3Commands(registry, dependencies.m3);
  registerM4Commands(registry, dependencies.m4);
  registerV1Commands(registry, dependencies.v1);
  registerV13Commands(registry, dependencies.v13);
}

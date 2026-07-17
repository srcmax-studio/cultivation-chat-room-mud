import type { Command } from "./commands/Command.js";
import type { CommandMap } from "./commands/CommandMap.js";

/**
 * @deprecated 旧平台入口已停用。正式进程必须从 Main.ts 启动 Application，
 * 并通过 AccessGateway 注册接入适配器。
 */
export class Service {
  constructor() {
    throw new Error("旧 Service 入口已停用，请使用 bootstrap/Application。");
  }

  static getInstance(): Service {
    throw new Error("旧 Service 入口已停用，请使用 bootstrap/Application。");
  }

  getCommandMap(): CommandMap {
    throw new Error("旧命令表已停用，请使用 CommandRegistry。");
  }

  getCommand(_commandName: string): Command | undefined {
    throw new Error("旧命令表已停用，请使用 CommandRegistry。");
  }
}

import type { CommandResult } from "../presentation/CommandResult.js";

export type AccessChannel = "websocket" | "telnet" | "discord" | "admin-web";

/**
 * Application 层只依赖此端口，不感知 WebSocket、Discord 或浏览器对象。
 * 每种接入适配器自行决定如何呈现文本和结构化命令结果。
 */
export interface ClientConnection {
  readonly id: string;
  readonly channel: AccessChannel;
  readonly remoteIp: string;
  readonly remoteAddress: string;
  sendText(message: string): void;
  sendResult(result: CommandResult): void;
  close(message?: string): void;
}

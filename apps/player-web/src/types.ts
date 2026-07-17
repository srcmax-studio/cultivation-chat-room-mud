import type { CommandResultPayload, ServerMessage } from "@cultivation-mud/access-protocol";

export type ConnectionState = "connecting" | "connected" | "reconnecting" | "offline";

export interface FeedEntry {
  id: number;
  kind: "text" | "result" | "event" | "error";
  channel: "all" | "world" | "nearby" | "group" | "private" | "system";
  text: string;
  command?: string;
  result?: CommandResultPayload;
  occurredAt: Date;
}

export interface GameSocketState {
  connection: ConnectionState;
  authenticated: boolean;
  entries: FeedEntry[];
  latest: ReadonlyMap<string, CommandResultPayload>;
  recoverySecret: string | null;
  serverHello: Extract<ServerMessage, { type: "hello" }> | null;
  send(command: string): void;
  reconnect(): void;
  clearRecoverySecret(): void;
  logout(): void;
}

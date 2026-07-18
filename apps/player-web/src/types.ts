import type {
  AuthIdentityPayload,
  CommandResultPayload,
  ServerMessage,
} from "@cultivation-mud/access-protocol";

export type ConnectionState = "connecting" | "connected" | "reconnecting" | "offline";
export type FeedChannel = "all" | "world" | "city" | "nearby" | "group" | "private" | "combat" | "expedition" | "system";

export interface FeedEntry {
  id: string;
  kind: "text" | "result" | "event" | "error" | "progress";
  channel: FeedChannel;
  text: string;
  command?: string;
  requestId?: string;
  result?: CommandResultPayload;
  occurredAt: Date;
}

export interface NetworkState {
  latencyMs: number | null;
  reconnectAttempt: number;
  lastMessageAt: Date | null;
}

export interface GameSocketState {
  connection: ConnectionState;
  authenticated: boolean;
  identity: AuthIdentityPayload | null;
  entries: FeedEntry[];
  latest: ReadonlyMap<string, CommandResultPayload>;
  recoverySecret: string | null;
  serverHello: Extract<ServerMessage, { type: "hello" }> | null;
  network: NetworkState;
  pendingCount: number;
  authError: string | null;
  authenticate(mode: "login" | "register", account: string, value: string): void;
  send(command: string): string | null;
  reconnect(): void;
  clearRecoverySecret(): void;
  logout(): void;
}

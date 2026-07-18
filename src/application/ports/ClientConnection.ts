import type { CommandResult } from "../presentation/CommandResult.js";

export type AccessChannel = "websocket" | "telnet" | "discord" | "admin-web";

export interface AccessIdentity {
  accountId: string;
  characterId: string;
  characterName: string;
  publicId: string;
  role: string;
}

export interface AccessSessionCredential {
  sessionId: string;
  sessionToken: string;
  expiresAt: string;
}

export type AccessControlMessage =
  | { type: "auth_required"; fallback: string }
  | {
      type: "auth_succeeded";
      requestId: string;
      identity: AccessIdentity;
      session: AccessSessionCredential;
      fallback: string;
    }
  | { type: "auth_failed"; requestId?: string; code: string; fallback: string }
  | {
      type: "registration_succeeded";
      requestId: string;
      identity: AccessIdentity;
      fallback: string;
    }
  | {
      type: "recovery_secret";
      requestId: string;
      recoverySecret: string;
      fallback: string;
    }
  | {
      type: "session_resumed";
      requestId: string;
      identity: AccessIdentity;
      session: AccessSessionCredential;
      fallback: string;
    }
  | { type: "session_revoked"; sessionId?: string; reason: string; fallback: string }
  | { type: "rate_limited"; requestId?: string; retryAfterMs: number; fallback: string }
  | { type: "server_draining"; retryAfterMs?: number; fallback: string };

export interface AccessEvent {
  eventId: string;
  eventType: string;
  channel:
    | "world"
    | "city"
    | "nearby"
    | "group"
    | "private"
    | "combat"
    | "expedition"
    | "system";
  occurredAt: string;
  requestId?: string;
  payload?: unknown;
  fallback: string;
}

/**
 * Application 层只依赖此端口，不感知 WebSocket、Discord 或浏览器对象。
 * 每种接入适配器自行决定如何呈现文本和结构化命令结果。
 */
export interface ClientConnection {
  readonly id: string;
  readonly channel: AccessChannel;
  readonly remoteIp: string;
  readonly remoteAddress: string;
  readonly protocolVersion?: number;
  readonly clientName?: string;
  sendText(message: string): void;
  sendResult(result: CommandResult, requestId?: string): void;
  sendAccessMessage?(message: AccessControlMessage): void;
  sendEvent?(event: AccessEvent): void;
  close(message?: string): void;
}

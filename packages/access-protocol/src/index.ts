export const ACCESS_PROTOCOL_VERSION = 2 as const;
export const ACCESS_PROTOCOL_MIN_VERSION = 1 as const;
export const ACCESS_PROTOCOL_MAX_VERSION = 2 as const;
export const SUPPORTED_ACCESS_PROTOCOL_VERSIONS = [1, 2] as const;

export type AccessProtocolVersion = (typeof SUPPORTED_ACCESS_PROTOCOL_VERSIONS)[number];

export interface HelloClientMessage {
  type: "hello";
  protocolVersion: AccessProtocolVersion;
  client?: string;
}

export interface CommandClientMessageV1 {
  type: "command";
  command: string;
  protocolVersion?: 1;
}

export interface CommandClientMessageV2 {
  type: "command";
  protocolVersion: 2;
  requestId: string;
  command: string;
}

export interface ResumeClientMessage {
  type: "resume";
  protocolVersion: 2;
  requestId: string;
  sessionToken: string;
  deviceName?: string;
}

export interface PingClientMessage {
  type: "ping";
  timestamp?: number;
  protocolVersion?: AccessProtocolVersion;
}

export type ClientMessage =
  | HelloClientMessage
  | CommandClientMessageV1
  | CommandClientMessageV2
  | ResumeClientMessage
  | PingClientMessage;

export interface HelloServerMessage {
  type: "hello";
  protocolVersion: AccessProtocolVersion;
  minimumVersion: typeof ACCESS_PROTOCOL_MIN_VERSION;
  maximumVersion: typeof ACCESS_PROTOCOL_MAX_VERSION;
  heartbeatIntervalMs: number;
  serverVersion: string;
}

export interface TextServerMessage {
  type: "text";
  protocolVersion: AccessProtocolVersion;
  text: string;
}

export interface CommandResultPayload {
  type: "success" | "error" | "info" | "scene";
  title?: string;
  lines: string[];
  prompt?: string;
  disconnect?: boolean;
  view?: string;
  data?: unknown;
}

export interface CommandResultServerMessageV1 {
  type: "command_result";
  protocolVersion: 1;
  result: CommandResultPayload;
}

export interface CommandStartedServerMessage {
  type: "command_started";
  protocolVersion: 2;
  requestId: string;
  startedAt: string;
}

export interface CommandResultServerMessageV2 {
  type: "command_result";
  protocolVersion: 2;
  requestId: string;
  completedAt: string;
  result: CommandResultPayload;
}

export interface CommandProgressServerMessage {
  type: "command_progress";
  protocolVersion: 2;
  requestId: string;
  progress: number;
  fallback: string;
  payload?: unknown;
}

export type CommandResultServerMessage =
  | CommandResultServerMessageV1
  | CommandResultServerMessageV2;

export interface ProtocolErrorServerMessage {
  type: "protocol_error";
  protocolVersion: AccessProtocolVersion;
  code: string;
  message: string;
  requestId?: string;
  retryAfterMs?: number;
}

export interface PongServerMessage {
  type: "pong";
  protocolVersion: AccessProtocolVersion;
  timestamp?: number;
}

export type AccessEventChannel =
  | "world"
  | "city"
  | "nearby"
  | "group"
  | "private"
  | "combat"
  | "expedition"
  | "system";

export interface EventServerMessageV1 {
  type: "event";
  protocolVersion: 1;
  event: "chat" | "world" | "combat" | "expedition" | "system";
  text: string;
  occurredAt: string;
}

export interface EventServerMessageV2 {
  type: "event";
  protocolVersion: 2;
  eventId: string;
  eventType: string;
  channel: AccessEventChannel;
  occurredAt: string;
  requestId?: string;
  payload?: unknown;
  fallback: string;
}

export type EventServerMessage = EventServerMessageV1 | EventServerMessageV2;

export interface AuthIdentityPayload {
  accountId: string;
  characterId: string;
  characterName: string;
  publicId: string;
  role: string;
}

export interface SessionCredentialPayload {
  sessionId: string;
  sessionToken: string;
  expiresAt: string;
}

export interface AuthRequiredServerMessage {
  type: "auth_required";
  protocolVersion: 2;
  fallback: string;
}

export interface AuthSucceededServerMessage {
  type: "auth_succeeded";
  protocolVersion: 2;
  requestId: string;
  identity: AuthIdentityPayload;
  session: SessionCredentialPayload;
  fallback: string;
}

export interface AuthFailedServerMessage {
  type: "auth_failed";
  protocolVersion: 2;
  requestId?: string;
  code: string;
  fallback: string;
}

export interface RegistrationSucceededServerMessage {
  type: "registration_succeeded";
  protocolVersion: 2;
  requestId: string;
  identity: AuthIdentityPayload;
  fallback: string;
}

export interface RecoverySecretServerMessage {
  type: "recovery_secret";
  protocolVersion: 2;
  requestId: string;
  recoverySecret: string;
  fallback: string;
}

export interface SessionResumedServerMessage {
  type: "session_resumed";
  protocolVersion: 2;
  requestId: string;
  identity: AuthIdentityPayload;
  session: SessionCredentialPayload;
  fallback: string;
}

export interface SessionRevokedServerMessage {
  type: "session_revoked";
  protocolVersion: 2;
  sessionId?: string;
  reason: string;
  fallback: string;
}

export interface RateLimitedServerMessage {
  type: "rate_limited";
  protocolVersion: 2;
  requestId?: string;
  retryAfterMs: number;
  fallback: string;
}

export interface ServerDrainingServerMessage {
  type: "server_draining";
  protocolVersion: 2;
  retryAfterMs?: number;
  fallback: string;
}

export type AccessControlServerMessage =
  | AuthRequiredServerMessage
  | AuthSucceededServerMessage
  | AuthFailedServerMessage
  | RegistrationSucceededServerMessage
  | RecoverySecretServerMessage
  | SessionResumedServerMessage
  | SessionRevokedServerMessage
  | RateLimitedServerMessage
  | ServerDrainingServerMessage;

export type ServerMessage =
  | HelloServerMessage
  | TextServerMessage
  | CommandStartedServerMessage
  | CommandResultServerMessage
  | CommandProgressServerMessage
  | ProtocolErrorServerMessage
  | PongServerMessage
  | EventServerMessage
  | AccessControlServerMessage;

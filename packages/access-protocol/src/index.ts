export const ACCESS_PROTOCOL_VERSION = 1 as const;
export const ACCESS_PROTOCOL_MIN_VERSION = 1 as const;
export const ACCESS_PROTOCOL_MAX_VERSION = 1 as const;
export const SUPPORTED_ACCESS_PROTOCOL_VERSIONS = [1] as const;

export interface HelloClientMessage {
  type: "hello";
  protocolVersion: number;
  client?: string;
}

export interface CommandClientMessage {
  type: "command";
  command: string;
  protocolVersion?: number;
}

export interface PingClientMessage {
  type: "ping";
  timestamp?: number;
  protocolVersion?: number;
}

export type ClientMessage =
  | HelloClientMessage
  | CommandClientMessage
  | PingClientMessage;

export interface HelloServerMessage {
  type: "hello";
  protocolVersion: typeof ACCESS_PROTOCOL_VERSION;
  minimumVersion: typeof ACCESS_PROTOCOL_MIN_VERSION;
  maximumVersion: typeof ACCESS_PROTOCOL_MAX_VERSION;
  heartbeatIntervalMs: number;
  serverVersion: string;
}

export interface TextServerMessage {
  type: "text";
  protocolVersion: typeof ACCESS_PROTOCOL_VERSION;
  text: string;
}

export interface CommandResultPayload {
  type: "success" | "error" | "info" | "scene";
  title?: string;
  lines: string[];
  prompt?: string;
  disconnect?: boolean;
}

export interface CommandResultServerMessage {
  type: "command_result";
  protocolVersion: typeof ACCESS_PROTOCOL_VERSION;
  result: CommandResultPayload;
}

export interface ProtocolErrorServerMessage {
  type: "protocol_error";
  protocolVersion: typeof ACCESS_PROTOCOL_VERSION;
  code: string;
  message: string;
  retryAfterMs?: number;
}

export interface PongServerMessage {
  type: "pong";
  protocolVersion: typeof ACCESS_PROTOCOL_VERSION;
  timestamp?: number;
}

export interface EventServerMessage {
  type: "event";
  protocolVersion: typeof ACCESS_PROTOCOL_VERSION;
  event: "chat" | "world" | "combat" | "expedition" | "system";
  text: string;
  occurredAt: string;
}

export type ServerMessage =
  | HelloServerMessage
  | TextServerMessage
  | CommandResultServerMessage
  | ProtocolErrorServerMessage
  | PongServerMessage
  | EventServerMessage;

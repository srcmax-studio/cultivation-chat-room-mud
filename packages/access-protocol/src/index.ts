export const ACCESS_PROTOCOL_VERSION = 1 as const;

export interface CommandClientMessage {
  type: "command";
  command: string;
}

export interface PingClientMessage {
  type: "ping";
  timestamp?: number;
}

export type ClientMessage = CommandClientMessage | PingClientMessage;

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
}

export interface PongServerMessage {
  type: "pong";
  protocolVersion: typeof ACCESS_PROTOCOL_VERSION;
  timestamp?: number;
}

export type ServerMessage =
  | TextServerMessage
  | CommandResultServerMessage
  | ProtocolErrorServerMessage
  | PongServerMessage;

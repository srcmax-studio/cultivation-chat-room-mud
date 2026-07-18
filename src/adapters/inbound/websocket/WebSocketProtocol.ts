import { Buffer } from "node:buffer";
import {
  ACCESS_PROTOCOL_MAX_VERSION,
  ACCESS_PROTOCOL_MIN_VERSION,
  type AccessProtocolVersion,
  type ClientMessage,
} from "../../../../packages/access-protocol/src/index.js";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9:_-]{8,64}$/u;
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/u;

export class WebSocketProtocolError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function protocolVersion(value: unknown): AccessProtocolVersion | undefined {
  if (value === undefined) return undefined;
  if (
    !Number.isInteger(value) ||
    Number(value) < ACCESS_PROTOCOL_MIN_VERSION ||
    Number(value) > ACCESS_PROTOCOL_MAX_VERSION
  ) {
    throw new WebSocketProtocolError(
      "UNSUPPORTED_PROTOCOL_VERSION",
      `协议版本不受支持，服务端支持 ${ACCESS_PROTOCOL_MIN_VERSION}-${ACCESS_PROTOCOL_MAX_VERSION}。`,
    );
  }
  return Number(value) as AccessProtocolVersion;
}

function requestId(value: unknown): string {
  if (typeof value !== "string" || !REQUEST_ID_PATTERN.test(value)) {
    throw new WebSocketProtocolError(
      "INVALID_REQUEST_ID",
      "protocolVersion=2 的请求必须提供 8-64 位 requestId。",
    );
  }
  return value;
}

export function parseClientMessage(
  payload: string,
  maxCommandBytes: number,
): ClientMessage {
  let value: unknown;
  try {
    value = JSON.parse(payload);
  } catch {
    throw new WebSocketProtocolError("INVALID_JSON", "消息必须是有效的 JSON。");
  }
  if (!value || typeof value !== "object" || !("type" in value)) {
    throw new WebSocketProtocolError("INVALID_MESSAGE", "消息缺少 type 字段。");
  }
  const message = value as Record<string, unknown>;

  if (message.type === "hello") {
    const version = protocolVersion(message.protocolVersion);
    if (version === undefined) {
      throw new WebSocketProtocolError(
        "INVALID_MESSAGE",
        "hello.protocolVersion 必须是整数。",
      );
    }
    if (message.client !== undefined && typeof message.client !== "string") {
      throw new WebSocketProtocolError(
        "INVALID_MESSAGE",
        "hello.client 必须是字符串。",
      );
    }
    return {
      type: "hello",
      protocolVersion: version,
      ...(message.client === undefined ? {} : { client: message.client.slice(0, 128) }),
    };
  }

  const version = protocolVersion(message.protocolVersion);
  if (message.type === "ping") {
    if (message.timestamp !== undefined && typeof message.timestamp !== "number") {
      throw new WebSocketProtocolError("INVALID_MESSAGE", "ping.timestamp 必须是数字。");
    }
    return {
      type: "ping",
      ...(version === undefined ? {} : { protocolVersion: version }),
      ...(message.timestamp === undefined ? {} : { timestamp: message.timestamp }),
    };
  }

  if (message.type === "resume") {
    if (version !== 2) {
      throw new WebSocketProtocolError(
        "INVALID_MESSAGE",
        "resume 仅受 Access Protocol v2 支持。",
      );
    }
    if (
      typeof message.sessionToken !== "string" ||
      !SESSION_TOKEN_PATTERN.test(message.sessionToken)
    ) {
      throw new WebSocketProtocolError("INVALID_SESSION_TOKEN", "浏览器会话令牌格式无效。");
    }
    if (message.deviceName !== undefined && typeof message.deviceName !== "string") {
      throw new WebSocketProtocolError("INVALID_MESSAGE", "resume.deviceName 必须是字符串。");
    }
    return {
      type: "resume",
      protocolVersion: 2,
      requestId: requestId(message.requestId),
      sessionToken: message.sessionToken,
      ...(message.deviceName === undefined
        ? {}
        : { deviceName: message.deviceName.slice(0, 128) }),
    };
  }

  if (message.type !== "command" || typeof message.command !== "string") {
    throw new WebSocketProtocolError(
      "UNSUPPORTED_MESSAGE",
      "仅支持 hello、command、resume 和 ping 消息。",
    );
  }
  const command = message.command.trim();
  if (!command) {
    throw new WebSocketProtocolError("EMPTY_COMMAND", "command 不能为空。");
  }
  if (Buffer.byteLength(command, "utf8") > maxCommandBytes) {
    throw new WebSocketProtocolError("COMMAND_TOO_LARGE", "命令超过长度限制。");
  }
  if (version === 2) {
    return {
      type: "command",
      protocolVersion: 2,
      requestId: requestId(message.requestId),
      command,
    };
  }
  return {
    type: "command",
    command,
    ...(version === undefined ? {} : { protocolVersion: 1 }),
  };
}

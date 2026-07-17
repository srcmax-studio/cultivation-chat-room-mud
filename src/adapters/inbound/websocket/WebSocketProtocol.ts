import { Buffer } from "node:buffer";
import {
  ACCESS_PROTOCOL_MAX_VERSION,
  ACCESS_PROTOCOL_MIN_VERSION,
  type ClientMessage,
} from "../../../../packages/access-protocol/src/index.js";

export class WebSocketProtocolError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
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
    if (!Number.isInteger(message.protocolVersion)) {
      throw new WebSocketProtocolError(
        "INVALID_MESSAGE",
        "hello.protocolVersion 必须是整数。",
      );
    }
    const version = Number(message.protocolVersion);
    if (
      version < ACCESS_PROTOCOL_MIN_VERSION ||
      version > ACCESS_PROTOCOL_MAX_VERSION
    ) {
      throw new WebSocketProtocolError(
        "UNSUPPORTED_PROTOCOL_VERSION",
        `协议版本 ${version} 不受支持，服务端支持 ${ACCESS_PROTOCOL_MIN_VERSION}-${ACCESS_PROTOCOL_MAX_VERSION}。`,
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
      ...(message.client === undefined ? {} : { client: message.client }),
    };
  }
  if (
    message.protocolVersion !== undefined &&
    (!Number.isInteger(message.protocolVersion) ||
      Number(message.protocolVersion) < ACCESS_PROTOCOL_MIN_VERSION ||
      Number(message.protocolVersion) > ACCESS_PROTOCOL_MAX_VERSION)
  ) {
    throw new WebSocketProtocolError(
      "UNSUPPORTED_PROTOCOL_VERSION",
      "消息使用了不受支持的协议版本。",
    );
  }
  if (message.type === "ping") {
    if (message.timestamp !== undefined && typeof message.timestamp !== "number") {
      throw new WebSocketProtocolError("INVALID_MESSAGE", "ping.timestamp 必须是数字。");
    }
    return {
      type: "ping",
      ...(message.protocolVersion === undefined
        ? {}
        : { protocolVersion: Number(message.protocolVersion) }),
      ...(message.timestamp === undefined ? {} : { timestamp: message.timestamp }),
    };
  }
  if (message.type !== "command" || typeof message.command !== "string") {
    throw new WebSocketProtocolError(
      "UNSUPPORTED_MESSAGE",
      "仅支持 command 和 ping 消息。",
    );
  }
  const command = message.command.trim();
  if (!command) {
    throw new WebSocketProtocolError("EMPTY_COMMAND", "command 不能为空。");
  }
  if (Buffer.byteLength(command, "utf8") > maxCommandBytes) {
    throw new WebSocketProtocolError("COMMAND_TOO_LARGE", "命令超过长度限制。");
  }
  return {
    type: "command",
    command,
    ...(message.protocolVersion === undefined
      ? {}
      : { protocolVersion: Number(message.protocolVersion) }),
  };
}

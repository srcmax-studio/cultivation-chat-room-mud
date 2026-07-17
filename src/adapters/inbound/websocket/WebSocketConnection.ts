import { randomUUID } from "node:crypto";
import WebSocket from "ws";
import {
  ACCESS_PROTOCOL_MAX_VERSION,
  ACCESS_PROTOCOL_MIN_VERSION,
  ACCESS_PROTOCOL_VERSION,
  type ServerMessage,
} from "../../../../packages/access-protocol/src/index.js";
import type { ClientConnection } from "../../../application/ports/ClientConnection.js";
import type { CommandResult } from "../../../application/presentation/CommandResult.js";

export class WebSocketConnection implements ClientConnection {
  readonly id = randomUUID();
  readonly channel = "websocket" as const;

  constructor(
    private readonly socket: WebSocket,
    readonly remoteIp: string,
    readonly remoteAddress: string,
    private readonly maxPendingOutputBytes: number,
  ) {}

  sendHello(heartbeatIntervalMs: number): void {
    this.sendFrame({
      type: "hello",
      protocolVersion: ACCESS_PROTOCOL_VERSION,
      minimumVersion: ACCESS_PROTOCOL_MIN_VERSION,
      maximumVersion: ACCESS_PROTOCOL_MAX_VERSION,
      heartbeatIntervalMs,
      serverVersion: process.env.APP_VERSION ?? "1.0.0",
    });
  }

  sendText(text: string): void {
    this.sendFrame({
      type: "text",
      protocolVersion: ACCESS_PROTOCOL_VERSION,
      text,
    });
  }

  sendResult(result: CommandResult): void {
    this.sendFrame({
      type: "command_result",
      protocolVersion: ACCESS_PROTOCOL_VERSION,
      result,
    });
  }

  sendProtocolError(code: string, message: string): void {
    this.sendFrame({
      type: "protocol_error",
      protocolVersion: ACCESS_PROTOCOL_VERSION,
      code,
      message,
    });
  }

  sendPong(timestamp?: number): void {
    this.sendFrame({
      type: "pong",
      protocolVersion: ACCESS_PROTOCOL_VERSION,
      ...(timestamp === undefined ? {} : { timestamp }),
    });
  }

  close(message?: string): void {
    if (message) this.sendText(message);
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.close(1000, "connection_closed");
    }
  }

  destroy(): void {
    this.socket.terminate();
  }

  private sendFrame(frame: ServerMessage): void {
    if (this.socket.readyState !== WebSocket.OPEN) return;
    const payload = JSON.stringify(frame);
    const pendingBytes = this.socket.bufferedAmount + Buffer.byteLength(payload);
    if (pendingBytes > this.maxPendingOutputBytes) {
      this.socket.close(1013, "slow_consumer");
      return;
    }
    this.socket.send(payload);
  }
}

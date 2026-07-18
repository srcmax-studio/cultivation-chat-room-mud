import { randomUUID } from "node:crypto";
import WebSocket from "ws";
import {
  ACCESS_PROTOCOL_MAX_VERSION,
  ACCESS_PROTOCOL_MIN_VERSION,
  type AccessProtocolVersion,
  type ServerMessage,
} from "../../../../packages/access-protocol/src/index.js";
import type {
  AccessControlMessage,
  AccessEvent,
  ClientConnection,
} from "../../../application/ports/ClientConnection.js";
import type { CommandResult } from "../../../application/presentation/CommandResult.js";

export class WebSocketConnection implements ClientConnection {
  readonly id = randomUUID();
  readonly channel = "websocket" as const;
  private selectedProtocolVersion: AccessProtocolVersion = 1;
  private selectedClientName = "websocket-client";

  constructor(
    private readonly socket: WebSocket,
    readonly remoteIp: string,
    readonly remoteAddress: string,
    private readonly maxPendingOutputBytes: number,
  ) {}

  get protocolVersion(): AccessProtocolVersion {
    return this.selectedProtocolVersion;
  }

  get clientName(): string {
    return this.selectedClientName;
  }

  negotiate(version: AccessProtocolVersion, clientName?: string): void {
    this.selectedProtocolVersion = version;
    if (clientName?.trim()) this.selectedClientName = clientName.trim().slice(0, 128);
  }

  sendHello(heartbeatIntervalMs: number): void {
    this.sendFrame({
      type: "hello",
      protocolVersion: this.selectedProtocolVersion,
      minimumVersion: ACCESS_PROTOCOL_MIN_VERSION,
      maximumVersion: ACCESS_PROTOCOL_MAX_VERSION,
      heartbeatIntervalMs,
      serverVersion: process.env.APP_VERSION ?? "1.4.0",
    });
  }

  sendText(text: string): void {
    this.sendFrame({
      type: "text",
      protocolVersion: this.selectedProtocolVersion,
      text,
    });
  }

  sendResult(result: CommandResult, requestId?: string): void {
    if (this.selectedProtocolVersion === 2) {
      if (!requestId) throw new Error("Access Protocol v2 command result is missing requestId");
      this.sendFrame({
        type: "command_result",
        protocolVersion: 2,
        requestId,
        completedAt: new Date().toISOString(),
        result,
      });
      return;
    }
    this.sendFrame({
      type: "command_result",
      protocolVersion: 1,
      result,
    });
  }

  sendCommandStarted(requestId: string): void {
    if (this.selectedProtocolVersion !== 2) return;
    this.sendFrame({
      type: "command_started",
      protocolVersion: 2,
      requestId,
      startedAt: new Date().toISOString(),
    });
  }

  sendAccessMessage(message: AccessControlMessage): void {
    if (this.selectedProtocolVersion !== 2) {
      this.sendText(message.fallback);
      return;
    }
    this.sendFrame({ ...message, protocolVersion: 2 } as ServerMessage);
  }

  sendEvent(event: AccessEvent): void {
    if (this.selectedProtocolVersion === 2) {
      this.sendFrame({
        type: "event",
        protocolVersion: 2,
        ...event,
      });
      return;
    }
    this.sendFrame({
      type: "event",
      protocolVersion: 1,
      event:
        event.channel === "combat" || event.channel === "expedition"
          ? event.channel
          : event.eventType === "chat"
            ? "chat"
            : "system",
      text: event.fallback,
      occurredAt: event.occurredAt,
    });
  }

  sendProtocolError(
    code: string,
    message: string,
    requestId?: string,
    retryAfterMs?: number,
  ): void {
    this.sendFrame({
      type: "protocol_error",
      protocolVersion: this.selectedProtocolVersion,
      code,
      message,
      ...(requestId ? { requestId } : {}),
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    });
  }

  sendRateLimited(requestId: string | undefined, retryAfterMs: number): void {
    if (this.selectedProtocolVersion === 2) {
      this.sendAccessMessage({
        type: "rate_limited",
        ...(requestId ? { requestId } : {}),
        retryAfterMs,
        fallback: "命令发送过于频繁，请稍后再试。",
      });
      return;
    }
    this.sendProtocolError(
      "RATE_LIMITED",
      "命令发送过于频繁，请稍后再试。",
      undefined,
      retryAfterMs,
    );
  }

  sendPong(timestamp?: number): void {
    this.sendFrame({
      type: "pong",
      protocolVersion: this.selectedProtocolVersion,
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

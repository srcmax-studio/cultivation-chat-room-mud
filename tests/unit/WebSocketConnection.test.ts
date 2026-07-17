import { describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { WebSocketConnection } from "../../src/adapters/inbound/websocket/WebSocketConnection.js";

describe("WebSocketConnection", () => {
  it("待发送字节超过阈值时以 1013 断开慢消费者", () => {
    const socket = {
      readyState: WebSocket.OPEN,
      bufferedAmount: 100,
      send: vi.fn(),
      close: vi.fn(),
    };
    const connection = new WebSocketConnection(
      socket as unknown as WebSocket,
      "127.0.0.1",
      "local",
      110,
    );

    connection.sendText("payload larger than remaining capacity");
    expect(socket.send).not.toHaveBeenCalled();
    expect(socket.close).toHaveBeenCalledWith(1013, "slow_consumer");
  });
});

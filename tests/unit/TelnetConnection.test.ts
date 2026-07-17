import { EventEmitter } from "node:events";
import type { Socket } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { TelnetConnection } from "../../src/adapters/inbound/telnet/TelnetConnection.js";

class FakeSocket extends EventEmitter {
  writable = true;
  writableLength = 0;
  readonly writes: string[] = [];
  readonly writeResults: boolean[] = [];
  end = vi.fn();
  destroy = vi.fn();

  write(payload: string): boolean {
    this.writes.push(payload);
    return this.writeResults.shift() ?? true;
  }
}

describe("TelnetConnection", () => {
  it("在 socket 背压期间排队并在 drain 后按序发送", () => {
    const socket = new FakeSocket();
    socket.writeResults.push(false, true);
    const connection = new TelnetConnection(socket as unknown as Socket, "127.0.0.1", "local", false, 1024);

    connection.sendText("first");
    connection.sendText("second");
    expect(socket.writes).toEqual(["first\r\n"]);
    socket.emit("drain");
    expect(socket.writes).toEqual(["first\r\n", "second\r\n"]);
  });

  it("待发送字节超限时断开慢消费者", () => {
    const socket = new FakeSocket();
    socket.writableLength = 95;
    const connection = new TelnetConnection(socket as unknown as Socket, "127.0.0.1", "local", false, 100);

    connection.sendText("overflow");
    expect(socket.destroy).toHaveBeenCalledOnce();
    expect((socket.destroy.mock.calls[0]?.[0] as Error).message).toBe("slow_consumer");
  });
});

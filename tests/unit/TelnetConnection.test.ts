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
  it("在 ANSI 关闭时使用标准 CRLF 输出标题、正文和提示", () => {
    const socket = new FakeSocket();
    const connection = new TelnetConnection(socket as unknown as Socket, "127.0.0.1", "local", false, 1024);

    connection.sendResult({
      type: "info",
      title: "任务追踪",
      lines: ["guided_quest [ACTIVE] 有指引的任务", "  周期：每日"],
      prompt: "输入 qs history 查看历史。",
    });

    expect(socket.writes).toEqual([
      "【任务追踪】\r\nguided_quest [ACTIVE] 有指引的任务\r\n  周期：每日\r\n输入 qs history 查看历史。\r\n",
    ]);
  });

  it("在 ANSI 开启时只保留框架生成的颜色包裹", () => {
    const socket = new FakeSocket();
    const connection = new TelnetConnection(socket as unknown as Socket, "127.0.0.1", "local", true, 1024);

    connection.sendResult({
      type: "info",
      title: "任务追踪",
      lines: ["guided_quest [ACTIVE] 有指引的任务"],
      prompt: "输入 qs history 查看历史。",
    });

    expect(socket.writes).toEqual([
      "\u001b[36m【任务追踪】\r\nguided_quest [ACTIVE] 有指引的任务\r\n输入 qs history 查看历史。\r\n\u001b[0m",
    ]);
  });

  it("替换结果字段中的 ESC、C0、DEL 和裸换行", () => {
    const socket = new FakeSocket();
    const connection = new TelnetConnection(socket as unknown as Socket, "127.0.0.1", "local", false, 1024);

    connection.sendResult({
      type: "info",
      title: "任务\u001b[2J\r\n伪标题",
      lines: ["安全\u0000\t\u007f\r\n伪造正文"],
      prompt: "提示\r伪造提示\n\u001b[31m",
    });

    expect(socket.writes).toEqual([
      "【任务\ufffd[2J\ufffd伪标题】\r\n安全\ufffd伪造正文\r\n提示\ufffd伪造提示\ufffd[31m\r\n",
    ]);
    expect(socket.writes[0]!.replaceAll("\r\n", "")).not.toMatch(/\p{Cc}/u);
  });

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

  it("单个输出 payload 超过上限时不写入并立即断开", () => {
    const socket = new FakeSocket();
    const connection = new TelnetConnection(socket as unknown as Socket, "127.0.0.1", "local", false, 32);

    connection.sendResult({
      type: "info",
      lines: ["这是一个超过三十二字节上限的单次输出。"],
    });

    expect(socket.writes).toEqual([]);
    expect(socket.destroy).toHaveBeenCalledOnce();
    expect((socket.destroy.mock.calls[0]?.[0] as Error).message).toBe("slow_consumer");
  });
});

import { describe, expect, it } from "vitest";
import { ConnectionAdmission } from "../../src/adapters/inbound/shared/ConnectionAdmission.js";
import {
  parseClientMessage,
  WebSocketProtocolError,
} from "../../src/adapters/inbound/websocket/WebSocketProtocol.js";

describe("WebSocket 接入协议", () => {
  it("解析结构化命令和 ping", () => {
    expect(parseClientMessage('{"type":"command","command":"  状态  "}', 64)).toEqual({
      type: "command",
      command: "状态",
    });
    expect(parseClientMessage('{"type":"ping","timestamp":42}', 64)).toEqual({
      type: "ping",
      timestamp: 42,
    });
    expect(
      parseClientMessage(
        '{"type":"hello","protocolVersion":1,"client":"test"}',
        64,
      ),
    ).toEqual({ type: "hello", protocolVersion: 1, client: "test" });
  });

  it("拒绝无效 JSON、未知消息和超长命令", () => {
    expect(() => parseClientMessage("not-json", 64)).toThrowError(
      WebSocketProtocolError,
    );
    expect(() => parseClientMessage('{"type":"unknown"}', 64)).toThrow(
      "仅支持 command 和 ping 消息",
    );
    expect(() =>
      parseClientMessage('{"type":"hello","protocolVersion":99}', 64),
    ).toThrowError(/不受支持/u);
    expect(() =>
      parseClientMessage(
        JSON.stringify({ type: "command", command: "长".repeat(30) }),
        64,
      ),
    ).toThrow("命令超过长度限制");
  });

  it("限制全局和单 IP 连接数并可安全释放", () => {
    const admission = new ConnectionAdmission(3, 2);
    expect(admission.acquire("a")).toEqual({ accepted: true });
    expect(admission.acquire("a")).toEqual({ accepted: true });
    expect(admission.acquire("a")).toEqual({
      accepted: false,
      reason: "IP_LIMIT",
    });
    expect(admission.acquire("b")).toEqual({ accepted: true });
    expect(admission.acquire("c")).toEqual({
      accepted: false,
      reason: "GLOBAL_LIMIT",
    });
    admission.release("a");
    expect(admission.count()).toBe(2);
    expect(admission.acquire("c")).toEqual({ accepted: true });
  });
});

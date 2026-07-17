import { describe, expect, it } from "vitest";
import {
  TelnetInputDecoder,
  TelnetInputError,
} from "../../src/adapters/inbound/telnet/TelnetInputDecoder.js";

describe("TelnetInputDecoder", () => {
  it("处理 UTF-8 拆包、CR、LF、CRLF、粘包和多行输入", () => {
    const decoder = new TelnetInputDecoder(128);
    const encoded = Buffer.from("状态\r\n背包\n地图\r修炼\n", "utf8");
    const split = Buffer.from("状态", "utf8").length - 1;
    expect(decoder.push(encoded.subarray(0, split))).toEqual([]);
    expect(decoder.push(encoded.subarray(split))).toEqual([
      "状态",
      "背包",
      "地图",
      "修炼",
    ]);
  });

  it("过滤常见 IAC 协商和子协商但保留普通文本", () => {
    const decoder = new TelnetInputDecoder(128);
    const input = Buffer.concat([
      Buffer.from([255, 253, 1, 255, 251, 3]),
      Buffer.from("帮助", "utf8"),
      Buffer.from([255, 250, 31, 0, 80, 0, 24, 255, 240]),
      Buffer.from("\r\n", "utf8"),
    ]);
    expect(decoder.push(input)).toEqual(["帮助"]);
  });

  it("拒绝超长行", () => {
    const decoder = new TelnetInputDecoder(4);
    expect(() => decoder.push(Buffer.from("12345"))).toThrowError(
      TelnetInputError,
    );
  });
});

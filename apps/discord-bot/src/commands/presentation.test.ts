import { describe, expect, it } from "vitest";
import { splitDiscordMessage } from "./presentation.js";

describe("Discord 消息呈现", () => {
  it("转义 mention 并在平台限制内按边界分片", () => {
    const chunks = splitDiscordMessage(`@everyone <@123> <#456>\n${"长内容 ".repeat(700)}`);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every(chunk => chunk.length <= 1_900)).toBe(true);
    expect(chunks.join("\n")).not.toContain("@");
    expect(chunks.join("\n")).not.toContain("<#");
  });
});

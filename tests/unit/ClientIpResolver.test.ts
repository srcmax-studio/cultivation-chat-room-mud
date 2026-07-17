import { describe, expect, it } from "vitest";
import { ClientIpResolver } from "../../src/adapters/inbound/shared/ClientIpResolver.js";

describe("ClientIpResolver", () => {
  it("默认忽略不可信 peer 提供的转发头", () => {
    const resolver = new ClientIpResolver([]);
    expect(resolver.resolve("203.0.113.10", "198.51.100.20")).toBe("203.0.113.10");
    expect(resolver.resolve(undefined, "198.51.100.20")).toBe("unknown");
  });

  it("从可信代理链右侧选取首个真实客户端", () => {
    const resolver = new ClientIpResolver(["10.0.0.0/8", "::1"]);
    expect(resolver.resolve("10.0.0.5", "198.51.100.8, 10.0.0.4")).toBe("198.51.100.8");
    expect(resolver.resolve("::ffff:10.0.0.5", "203.0.113.9")).toBe("203.0.113.9");
    expect(resolver.resolve("::1", ["2001:db8::8", "::1"])).toBe("2001:db8::8");
  });

  it("拒绝畸形配置并在转发链异常时退回 peer", () => {
    expect(() => new ClientIpResolver(["not-an-ip"])).toThrow(/可信代理地址无效/u);
    expect(() => new ClientIpResolver(["10.0.0.0/33"])).toThrow(/可信代理网段无效/u);
    const resolver = new ClientIpResolver(["10.0.0.1"]);
    expect(resolver.resolve("10.0.0.1", "spoofed, 203.0.113.2")).toBe("10.0.0.1");
  });
});

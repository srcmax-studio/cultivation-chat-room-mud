import { describe, expect, it } from "vitest";
import { AuthenticationThrottle } from "../../src/session/AuthenticationThrottle.js";

describe("AuthenticationThrottle", () => {
  const config = {
    authenticationAttemptsPerWindow: 2,
    authenticationWindowMs: 1_000,
    registrationsPerIpPerDay: 1,
  };

  it("同时限制 IP、账号和每日注册次数", () => {
    const throttle = new AuthenticationThrottle(config);
    expect(throttle.tryAuthentication("ip-a", "User", 100)).toBe(true);
    expect(throttle.tryAuthentication("ip-a", "other", 200)).toBe(true);
    expect(throttle.tryAuthentication("ip-a", "third", 300)).toBe(false);
    expect(throttle.tryAuthentication("ip-b", "user", 300)).toBe(true);
    expect(throttle.tryAuthentication("ip-c", "USER", 400)).toBe(false);
    expect(throttle.tryAuthentication("ip-a", "third", 1_201)).toBe(true);

    expect(throttle.tryRegistration("ip-a", 100)).toBe(true);
    expect(throttle.tryRegistration("ip-a", 200)).toBe(false);
    expect(throttle.tryRegistration("ip-a", 24 * 60 * 60 * 1000 + 101)).toBe(
      true,
    );
  });
});

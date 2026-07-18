import { afterEach, describe, expect, it, vi } from "vitest";
import { AppLogger } from "../../src/infrastructure/logging/AppLogger.js";

describe("AppLogger", () => {
  afterEach(() => vi.restoreAllMocks());

  it("按字段名和常见凭据格式脱敏", () => {
    const output = vi.spyOn(console, "log").mockImplementation(() => undefined);
    new AppLogger({ service: "test" }).info("request", {
      password: "plain-password",
      authorization: "Bearer abc.def.ghi",
      note: "恢复密钥：very-secret-value",
      requestId: "request-123",
    });
    const record = JSON.parse(String(output.mock.calls[0]?.[0])) as Record<string, unknown>;

    expect(record.password).toBe("[REDACTED]");
    expect(record.authorization).toBe("[REDACTED]");
    expect(record.note).toBe("恢复密钥：[REDACTED]");
    expect(record.requestId).toBe("request-123");
  });

  it("清理错误文本、URL 参数和登录命令中的凭据", () => {
    const output = vi.spyOn(console, "log").mockImplementation(() => undefined);
    new AppLogger().error(
      "failed",
      new Error("login player raw-secret token=abc123&password=hunter2"),
    );
    const record = JSON.parse(String(output.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(String(record.errorMessage)).not.toContain("raw-secret");
    expect(String(record.errorMessage)).not.toContain("abc123");
    expect(String(record.errorMessage)).not.toContain("hunter2");
    expect(String(record.stack)).not.toContain("raw-secret");
  });
});

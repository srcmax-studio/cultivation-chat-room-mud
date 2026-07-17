import { describe, expect, it } from "vitest";
import { CommandMetrics } from "../../src/infrastructure/operations/CommandMetrics.js";

describe("CommandMetrics", () => {
  it("按命令和状态导出计数、错误与延迟直方图", () => {
    const metrics = new CommandMetrics();
    metrics.observe("status", "SUCCESS", 12);
    metrics.observe("buy", "REJECTED", 80);
    metrics.observe("broken", "ERROR", 600);
    const output = metrics.prometheusLines().join("\n");

    expect(output).toContain('mud_commands_total{command="status",status="SUCCESS"} 1');
    expect(output).toContain('mud_commands_total{command="broken",status="ERROR"} 1');
    expect(output).toContain("mud_command_errors_total 1");
    expect(output).toContain('mud_command_duration_seconds_bucket{le="1"} 3');
    expect(output).toContain("mud_command_duration_seconds_count 3");
  });
});

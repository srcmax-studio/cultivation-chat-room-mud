import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  CalendarWorkspace,
  ConfirmDialog,
  ContentPacks,
  RiskWorkspace,
  RolloutWorkspace,
  SeasonWorkspace,
} from "./App.js";

describe("admin high-risk confirmation", () => {
  it("requires exact target and a meaningful reason", () => {
    const confirm = vi.fn();
    render(
      <ConfirmDialog
        title="封禁角色"
        target="ABC123"
        onCancel={() => undefined}
        onConfirm={confirm}
      />,
    );
    const button = screen.getByRole("button", { name: "确认执行" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("目标确认"), { target: { value: "ABC123" } });
    fireEvent.change(screen.getByLabelText("操作原因"), { target: { value: "违规刷取资源" } });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(confirm).toHaveBeenCalledWith("违规刷取资源");
  });

  it("reports invalid content-pack JSON before upload", () => {
    const upload = vi.fn();
    render(<ContentPacks items={[]} action={() => undefined} preflight={vi.fn()} upload={upload} />);
    fireEvent.change(screen.getByLabelText("内容包 JSON"), { target: { value: "not-json" } });
    fireEvent.click(screen.getByRole("button", { name: /上传预检/u }));
    expect(screen.getByRole("alert")).toHaveTextContent("有效的内容包 JSON 对象");
    expect(upload).not.toHaveBeenCalled();
  });

  it("creates calendar drafts with an explicit server target", () => {
    const create = vi.fn();
    render(<CalendarWorkspace items={[]} create={create} action={() => undefined} />);
    fireEvent.change(screen.getByLabelText("事件定义"), { target: { value: "opening_world_event" } });
    fireEvent.click(screen.getByRole("button", { name: /创建草稿/u }));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      definitionId: "opening_world_event",
      timeZone: "Asia/Shanghai",
      target: { type: "SERVERS", serverIds: ["local"] },
    }));
  });

  it("exposes rollout dry-run and risk governance controls", () => {
    const rolloutAction = vi.fn();
    const { unmount } = render(<RolloutWorkspace
      items={[{
        id: "rollout-1",
        packId: "pack-one",
        checksum: "sha256:test",
        stage: "DEVELOPMENT",
        approvalStatus: "DRAFT",
        percentageBps: 500,
        stagingDatabase: "stage_db",
        serverIds: ["local"],
        observations: { requests: "0", errors: "0", errorRateBps: 0 },
      }]}
      create={() => undefined}
      action={rolloutAction}
    />);
    fireEvent.click(screen.getByRole("button", { name: /预演/u }));
    expect(rolloutAction).toHaveBeenCalledWith("rollout-1", "dry-run");
    unmount();

    const scan = vi.fn();
    const apply = vi.fn();
    render(<RiskWorkspace
      data={{
        anomalies: { negativeWallets: 0, unbalancedTransactions: 0 },
        economy: { currencies: [] },
        commandTrend: [],
        signals: [],
        cases: [],
        appeals: [],
      }}
      scan={scan}
      apply={apply}
      action={() => undefined}
    />);
    fireEvent.click(screen.getByRole("button", { name: /运行扫描/u }));
    expect(scan).toHaveBeenCalledOnce();
    fireEvent.change(screen.getByLabelText("角色编号"), { target: { value: "ABC123" } });
    fireEvent.click(screen.getByRole("button", { name: /创建案件/u }));
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({
      target: "ABC123",
      action: "WARNING",
      durationMinutes: 0,
    }));
  });

  it("requires explicit season switch and exposes rollback compensation", () => {
    const action = vi.fn();
    render(<SeasonWorkspace
      data={{
        runtime: {
          currentSeasonId: "season-current",
          previousSeasonId: "season-old",
          revision: 3,
        },
        definitions: [
          { id: "season-current", name: "当季", current: true, startingPoints: 1200, winPoints: 30, lossPoints: 20, placement: { matches: 5 }, divisions: [], questIds: [], worldBossIds: [] },
          { id: "season-next", name: "下季", current: false, startingPoints: 1200, winPoints: 30, lossPoints: 20, placement: { matches: 5 }, divisions: [], questIds: [], worldBossIds: [] },
        ],
        operations: [{ id: "rollback-1", action: "ROLLBACK", fromSeasonId: "season-next", toSeasonId: "season-current", settledCount: 0, compensatedCount: 1, createdAt: "2030-01-01T00:00:00.000Z" }],
      }}
      action={action}
    />);
    fireEvent.click(screen.getByRole("button", { name: /切换/u }));
    expect(action).toHaveBeenCalledWith("switch", "season-next");
    fireEvent.click(screen.getByRole("button", { name: /补发补偿/u }));
    expect(action).toHaveBeenCalledWith("compensate", "rollback-1");
  });
});

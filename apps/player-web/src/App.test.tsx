import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CommandComposer, ConnectionBadge, RecoveryModal, WorldPane } from "./App.js";
import { CombatLogPanel } from "./CombatLogPanel.js";
import type { CommandResultPayload } from "@cultivation-mud/access-protocol";

describe("player web controls", () => {
  it("requires explicit offline-save confirmation before closing recovery key", () => {
    const done = vi.fn();
    render(<RecoveryModal secret="one-time-secret" onDone={done} />);
    expect(screen.getByText("one-time-secret")).toBeVisible();
    const enter = screen.getByRole("button", { name: /进入游戏/u });
    expect(enter).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(enter).toBeEnabled();
    fireEvent.click(enter);
    expect(done).toHaveBeenCalledOnce();
  });

  it("sends commands on Enter and restores command history", () => {
    const send = vi.fn();
    render(<CommandComposer onSend={send} />);
    const input = screen.getByLabelText("游戏命令");
    fireEvent.change(input, { target: { value: "status" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(send).toHaveBeenCalledWith("status");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveValue("status");
  });

  it("announces connection state", () => {
    render(<ConnectionBadge state="reconnecting" />);
    expect(screen.getByRole("status")).toHaveTextContent("重连中");
  });

  it("shows room entry requirements without disabling server-authoritative movement", () => {
    const send = vi.fn();
    const latest = new Map<string, CommandResultPayload>([
      ["look", {
        type: "info",
        lines: [],
        view: "scene",
        data: {
          id: "artifact_street",
          areaId: "changning_city",
          name: "百工器街",
          description: "工坊林立。",
          aura: 9,
          danger: 1,
          activeTime: "ANY",
          exits: [{
            direction: "east",
            targetId: "artisan_crossroads",
            targetName: "青萝工坊·四艺街口",
            requirements: [
              { type: "REALM", value: "meridian", label: "需境界：开脉" },
              { type: "QUEST", value: "equipment_orientation", label: "需完成：装备与鉴定" },
            ],
          }],
          npcs: [],
          objects: [],
        },
      }],
      ["map", {
        type: "info",
        lines: [],
        view: "map",
        data: {
          currentRoomId: "artifact_street",
          rooms: [{
            id: "artisan_crossroads",
            areaId: "qingluo_workshops",
            name: "青萝工坊·四艺街口",
            aura: 22,
            danger: 2,
            current: false,
            entryConditions: [{
              type: "ITEM",
              value: "starsea_pass",
              label: "需物品：星海航行证",
            }],
            exits: [],
          }],
        },
      }],
    ]);
    render(<WorldPane latest={latest} send={send} />);
    expect(screen.getByText(/需境界：开脉/u)).toBeVisible();
    expect(screen.getByText(/需完成：装备与鉴定/u)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /east.*青萝工坊/u }));
    expect(send).toHaveBeenCalledWith("go east");
    fireEvent.click(screen.getByRole("button", { name: "地图" }));
    expect(send).toHaveBeenLastCalledWith("map");
    fireEvent.click(within(
      screen.getByRole("region", { name: "交互地图" }),
    ).getByRole("button", { name: /青萝工坊·四艺街口/u }));
    expect(screen.getByRole("list", { name: "准入要求" })).toHaveTextContent(
      "需物品：星海航行证",
    );
  });

  it("filters, collapses, copies and selects structured combat logs", () => {
    const send = vi.fn();
    const result: CommandResultPayload = {
      type: "info",
      lines: ["damage", "system"],
      view: "combat-log",
      data: {
        combat: {
          id: "combat-1",
          type: "RANKED",
          status: "COMPLETED",
          title: "青禾 vs 明月",
          rounds: 2,
          winnerId: "a",
          winnerName: "青禾",
          participants: [{ id: "a", name: "青禾" }, { id: "b", name: "明月" }],
          createdAt: "2026-07-18T00:00:00.000Z",
          resolvedAt: "2026-07-18T00:01:00.000Z",
        },
        entries: [
          { id: "combat-1:0", round: 1, categories: ["damage"], text: "青禾造成 20 点伤害。" },
          { id: "combat-1:1", round: 2, categories: ["system"], text: "战斗结束。" },
        ],
        recent: [
          { id: "combat-1", type: "RANKED", status: "COMPLETED", createdAt: "2026-07-18T00:00:00.000Z" },
          { id: "combat-0", type: "FRIENDLY_DUEL", status: "COMPLETED", createdAt: "2026-07-17T00:00:00.000Z" },
        ],
      },
    };
    render(<CombatLogPanel result={result} send={send} />);
    expect(screen.getByText("青禾 vs 明月")).toBeVisible();
    expect(screen.getByText("青禾造成 20 点伤害。")).toBeVisible();
    fireEvent.click(screen.getByLabelText("伤害"));
    expect(screen.queryByText("青禾造成 20 点伤害。")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("伤害"));
    fireEvent.click(screen.getByRole("button", { name: "折叠第 1 回合" }));
    expect(screen.getByText("第 1 回合 · 1 条事件")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "复制日志" }));
    expect(navigator.clipboard.writeText).toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("最近战斗"), { target: { value: "combat-0" } });
    expect(send).toHaveBeenCalledWith("combat log combat-0");
  });
});

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  CommandComposer,
  ConnectionBadge,
  OnboardingPanel,
  QuestPanel,
  RecoveryModal,
  WorldPane,
} from "./App.js";
import { CombatLogPanel } from "./CombatLogPanel.js";
import { questRefreshCommand, resultCacheKeys } from "./useGameSocket.js";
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

  it("renders localized quest periods, history and current-priority ordering", () => {
    localStorage.removeItem("cultivation-mud-tracked-quest");
    const send = vi.fn();
    const result: CommandResultPayload = {
      type: "info",
      lines: [],
      view: "quests",
      data: {
        serverNow: "2026-07-19T04:30:00.000Z",
        timeZone: "Asia/Shanghai",
        quests: [
          {
            id: "ordinary",
            title: "普通委托",
            category: "NORMAL",
            description: "稍后处理。",
            status: "AVAILABLE",
            steps: [],
            rewards: {},
          },
          {
            id: "weekly",
            title: "巡天周常",
            category: "WEEKLY",
            description: "本周完成三次巡查。",
            startRoom: "boundary_watch",
            startRoomName: "界膜守望站",
            status: "ABANDONED",
            steps: [{ id: "read", text: "提交读数", current: 1, required: 3, complete: false }],
            rewards: {},
            period: {
              kind: "WEEKLY",
              periodKey: "2026-W29",
              label: "2026年第29周",
              startsAt: "2026-07-13T16:00:00.000Z",
              endsAt: "2026-07-20T16:00:00.000Z",
              refreshAt: "2026-07-20T16:00:00.000Z",
              timezone: "Asia/Shanghai",
              availability: "OPEN",
            },
            history: {
              completedPeriods: 8,
              previous: {
                periodKey: "2026-W28",
                label: "上周",
                status: "COMPLETED",
                completedAt: "2026-07-12T08:00:00.000Z",
              },
            },
          },
          {
            id: "active",
            title: "进行中的任务",
            category: "LONG",
            description: "优先展示。",
            status: "ACTIVE",
            steps: [],
            rewards: {},
          },
        ],
      },
    };

    const { container } = render(<QuestPanel result={result} send={send} />);
    expect([...container.querySelectorAll(".quest-tracker > article h3")].map(node => node.textContent)).toEqual([
      "进行中的任务",
      "巡天周常",
      "普通委托",
    ]);
    expect(screen.getByText("周常")).toBeVisible();
    expect(screen.queryByText("WEEKLY")).not.toBeInTheDocument();
    expect(screen.getByText("已放弃")).toBeVisible();
    expect(screen.getByText("界膜守望站")).toBeVisible();
    expect(screen.getByLabelText("任务目录时间")).toHaveTextContent("Asia/Shanghai");

    const period = screen.getByRole("region", { name: "巡天周常周期" });
    expect(within(period).getByText("2026年第29周")).toBeVisible();
    expect(period).toHaveTextContent("截止");
    expect(period).toHaveTextContent("刷新");
    expect(period).toHaveTextContent("Asia/Shanghai");
    expect(period.querySelector('time[datetime="2026-07-20T16:00:00.000Z"]')).toBeInTheDocument();
    expect(screen.getByText("历史：累计完成 8 期")).toBeVisible();
    expect(screen.getByText("上一记录：上周 · 已完成")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "重新接取" }));
    expect(send).toHaveBeenCalledWith("accept weekly");
  });

  it("disables upcoming and closed period actions", () => {
    const send = vi.fn();
    const periodBase = {
      kind: "DAILY",
      periodKey: "2026-07-20",
      label: "2026年7月20日日常",
      startsAt: "2026-07-19T16:00:00.000Z",
      endsAt: "2026-07-20T16:00:00.000Z",
      refreshAt: "2026-07-20T16:00:00.000Z",
      timezone: "Asia/Shanghai",
    };
    const result: CommandResultPayload = {
      type: "info",
      lines: [],
      view: "quests",
      data: {
        serverNow: "2026-07-19T04:30:00.000Z",
        timeZone: "Asia/Shanghai",
        quests: [
          {
            id: "upcoming",
            title: "明日日常",
            category: "DAILY",
            description: "尚未开始。",
            status: "UPCOMING",
            steps: [],
            rewards: {},
            period: { ...periodBase, availability: "UPCOMING" },
            history: { completedPeriods: 0 },
          },
          {
            id: "closed",
            title: "昨日日常",
            category: "DAILY",
            description: "已经截止。",
            status: "EXPIRED",
            steps: [],
            rewards: {},
            period: {
              ...periodBase,
              periodKey: "2026-07-18",
              label: "2026年7月18日日常",
              availability: "CLOSED",
            },
            history: { completedPeriods: 0 },
          },
          {
            id: "ordinary",
            title: "可接普通任务",
            category: "NORMAL",
            description: "现在可以接取。",
            status: "AVAILABLE",
            steps: [],
            rewards: {},
          },
        ],
      },
    };

    const { container } = render(<QuestPanel result={result} send={send} />);
    expect([...container.querySelectorAll(".quest-tracker > article h3")].map(node => node.textContent)[0])
      .toBe("可接普通任务");
    expect(screen.getByRole("button", { name: "未开始" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "已截止" })).toBeDisabled();
    expect(screen.getByText("即将开放")).toBeVisible();
    expect(screen.getByText("已过期")).toBeVisible();
    expect(screen.getByRole("region", { name: "明日日常周期" })).toHaveTextContent("开放于");
    fireEvent.click(screen.getByRole("button", { name: "已截止" }));
    expect(send).not.toHaveBeenCalled();
  });

  it("refreshes quest data only after successful quest mutations", () => {
    const success: CommandResultPayload = { type: "success", lines: [] };
    const error: CommandResultPayload = { type: "error", lines: [] };
    expect(questRefreshCommand("accept weekly", success)).toBe("quests");
    expect(questRefreshCommand("放弃任务 weekly", success)).toBe("quests");
    expect(questRefreshCommand("su weekly", success)).toBe("quests");
    expect(questRefreshCommand("accept weekly", error)).toBeNull();
    expect(questRefreshCommand("quests", success)).toBeNull();
  });

  it("stores Chinese and short query results under their canonical panel keys", () => {
    expect(resultCacheKeys("任务", { type: "info", lines: [], view: "quests" }))
      .toEqual(["任务", "quests"]);
    expect(resultCacheKeys("qs", { type: "info", lines: [], view: "quests" }))
      .toEqual(["qs", "quests"]);
    expect(resultCacheKeys("状态", { type: "info", lines: [], view: "character" }))
      .toEqual(["状态", "character", "status"]);
    expect(resultCacheKeys("观察", { type: "scene", lines: [], view: "scene" }))
      .toEqual(["观察", "scene", "look"]);
  });

  it("describes loaded quest data as viewing tasks and periods in onboarding", () => {
    const send = vi.fn();
    const latest = new Map<string, CommandResultPayload>([["quests", {
      type: "info",
      lines: [],
      view: "quests",
      data: { serverNow: "2026-07-19T04:30:00.000Z", timeZone: "Asia/Shanghai", quests: [] },
    }]]);
    render(<OnboardingPanel open close={vi.fn()} latest={latest} send={send} />);
    expect(screen.getByRole("button", { name: /查看任务与周期/u })).toBeVisible();
    expect(screen.queryByText("选择修行任务")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /查看任务与周期/u }));
    expect(send).toHaveBeenCalledWith("quests");
  });
});

import { describe, expect, it } from "vitest";
import { slashCommandDefinitions } from "./commandDefinitions.js";

describe("Discord Slash Command 定义", () => {
  it("注册发行版要求的全部中文命令", () => {
    expect(slashCommandDefinitions.map(command => command.name)).toEqual([
      "绑定", "解绑", "帮助", "状态", "签到", "任务", "背包", "赛季", "排行榜", "命令",
    ]);
  });
});

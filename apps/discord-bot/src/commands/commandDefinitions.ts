import { SlashCommandBuilder, type RESTPostAPIApplicationCommandsJSONBody } from "discord.js";

export const slashCommandDefinitions: RESTPostAPIApplicationCommandsJSONBody[] = [
  new SlashCommandBuilder()
    .setName("绑定")
    .setDescription("使用游戏内一次性绑定码绑定角色")
    .addStringOption(option => option.setName("绑定码").setDescription("游戏内生成的短时绑定码").setRequired(true)),
  new SlashCommandBuilder()
    .setName("解绑")
    .setDescription("撤销当前 Discord 与游戏角色的绑定")
    .addBooleanOption(option => option.setName("确认").setDescription("确认撤销绑定").setRequired(true)),
  new SlashCommandBuilder().setName("帮助").setDescription("查看机器人命令帮助"),
  new SlashCommandBuilder().setName("状态").setDescription("查看已绑定角色状态"),
  new SlashCommandBuilder().setName("签到").setDescription("领取每日签到奖励"),
  new SlashCommandBuilder().setName("任务").setDescription("查看任务目录和进度"),
  new SlashCommandBuilder().setName("背包").setDescription("查看角色背包"),
  new SlashCommandBuilder()
    .setName("赛季")
    .setDescription("查看当前或历史论道赛季")
    .addStringOption(option => option
      .setName("操作")
      .setDescription("赛季状态、任务、历史或榜单")
      .addChoices(
        { name: "状态", value: "status" },
        { name: "任务", value: "tasks" },
        { name: "历史", value: "history" },
        { name: "榜单", value: "leaderboard" },
      ))
    .addStringOption(option => option.setName("赛季id").setDescription("历史榜单的稳定赛季 ID")),
  new SlashCommandBuilder()
    .setName("排行榜")
    .setDescription("查看服务器排行榜")
    .addStringOption(option => option
      .setName("类别")
      .setDescription("排行榜类别")
      .addChoices(
        { name: "论道", value: "rank" },
        { name: "境界", value: "realm" },
        { name: "任务", value: "quest" },
        { name: "秘境", value: "expedition" },
      )),
  new SlashCommandBuilder()
    .setName("命令")
    .setDescription("执行一条游戏命令")
    .addStringOption(option => option.setName("内容").setDescription("例如 look、map 或 help").setRequired(true)),
].map(command => command.toJSON());

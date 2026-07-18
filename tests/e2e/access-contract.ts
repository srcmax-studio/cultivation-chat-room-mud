import assert from "node:assert/strict";
import {
  mundaneDisplay,
  registration,
  TelnetTestClient,
  WebSocketTestClient,
} from "./AccessTestClients.js";

const host = process.env.E2E_HOST ?? "127.0.0.1";
const websocketPort = Number(process.env.E2E_PORT ?? 3001);
const telnetPort = Number(process.env.E2E_TELNET_PORT ?? 3000);
const apiUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:3003";
const serviceToken = process.env.INTERNAL_SERVICE_TOKEN ?? "";
const suffix = Date.now().toString().slice(-8);
const account = `con_a_${suffix}`;
const companionAccount = `con_b_${suffix}`;
const name = `契约甲${suffix.slice(-4)}`;
const companionName = `契约乙${suffix.slice(-4)}`;
let steps = 0;

function verify(label: string, output: string, expected: RegExp): void {
  assert.match(output, expected, `${label}\n实际输出：${output}`);
  assert.doesNotMatch(output, /命令执行失败|登录服务暂时不可用|处理输入时发生错误/u);
  steps += 1;
  console.log(`PASS ${String(steps).padStart(2, "0")} ${label}`);
}

async function internal(path: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  assert.ok(serviceToken, "契约测试必须配置 INTERNAL_SERVICE_TOKEN");
  const response = await fetch(`${apiUrl}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${serviceToken}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const value = await response.json() as Record<string, unknown>;
  assert.equal(response.status, 200, `内部 API 失败：${JSON.stringify(value)}`);
  return value;
}

const web = new WebSocketTestClient(host, websocketPort);
const companion = new TelnetTestClient(host, telnetPort);
let telnet: TelnetTestClient | undefined;
let webReconnect: WebSocketTestClient | undefined;

try {
  verify("WebSocket 契约连接", await web.connect(), /欢迎进入九州灵网/u);
  const registered = await web.command(`register ${account} ${name}`);
  verify("WebSocket 注册", registered, /注册成功[\s\S]*已自动登录/u);
  const identity = registration(registered);

  verify("Telnet 契约连接", await companion.connect(), /欢迎进入九州灵网/u);
  const companionRegistered = await companion.command(`register ${companionAccount} ${companionName}`);
  verify("Telnet 注册", companionRegistered, /注册成功[\s\S]*已自动登录/u);
  const companionIdentity = registration(companionRegistered);

  const initialStatus = await web.command("status");
  verify("WebSocket 六货币状态", initialStatus, /世俗货币[\s\S]*灵石[\s\S]*灵网积分[\s\S]*宗门贡献[\s\S]*功德[\s\S]*灵感/u);
  verify("WebSocket 签到", await web.command("sign"), /签到成功/u);
  await web.command("status");
  verify("WebSocket 商店", await web.command("shop"), /cloud_rice/u);
  verify("WebSocket 购买", await web.command("buy cloud_rice"), /购买了/u);

  const marker = `契约近聊-${suffix}`;
  verify("WebSocket 发送附近消息", await web.command(`say ${marker}`), /附近频道/u);
  verify("Telnet 接收附近消息", await companion.command("messages 5"), new RegExp(marker, "u"));
  verify("WebSocket 转账", await web.command(`transfer ${companionIdentity.publicId} 1000`), /已向/u);
  verify("Telnet 查询到账", await companion.command("status"), /世俗货币/u);
  verify("WebSocket 好友申请", await web.command(`friend add ${companionIdentity.publicId}`), /好友请求/u);
  verify("Telnet 接受好友", await companion.command(`friend accept ${identity.publicId}`), /已接受/u);
  verify("WebSocket 好友状态", await web.command("friend list"), new RegExp(companionName, "u"));
  verify("WebSocket 创建群组", await web.command(`group create 契约群-${suffix}`), /创建成功/u);
  verify("WebSocket 邀请群组", await web.command(`group invite ${companionIdentity.publicId}`), /已邀请/u);
  verify("Telnet 接受群组", await companion.command("group accept"), /已加入群组/u);
  verify("Telnet 群成员状态", await companion.command("group members"), new RegExp(name, "u"));

  verify("WebSocket 背包写入", await web.command("inventory"), /云芽灵米饭/u);
  verify("WebSocket 任务目录", await web.command("quests"), /灵网新人登记/u);
  verify("WebSocket 修炼状态", await web.command("cultivate"), /修为/u);
  verify("WebSocket 地图", await web.command("map"), /九州灵网地图/u);
  verify("WebSocket 排行榜", await web.command("leaderboard realm"), /凡躯/u);
  verify("WebSocket 赛季状态", await web.command("season status"), /巡天问衡[\s\S]*1200 分/u);
  verify("WebSocket 宗门契约", await web.command("sect directory"), /宗门|没有开放宗门/u);
  verify("WebSocket 团队秘境契约", await web.command("raid list"), /dao_ruins_origin_furnace/u);
  verify("WebSocket 公司行业", await web.command("company industries"), /spirit_logistics/u);
  const websocketBalance = mundaneDisplay(await web.command("status"));

  await web.close();
  telnet = new TelnetTestClient(host, telnetPort);
  await telnet.connect();
  verify("同角色切换到 Telnet", await telnet.command(`login ${account} ${identity.secret}`), new RegExp(name, "u"));
  const telnetStatus = await telnet.command("status");
  verify("Telnet 钱包状态一致", telnetStatus, /世俗货币[\s\S]*灵感/u);
  assert.equal(mundaneDisplay(telnetStatus), websocketBalance, "跨接入钱包余额不一致");
  verify("Telnet 签到幂等", await telnet.command("sign"), /今天已经签到过/u);
  verify("Telnet 背包一致", await telnet.command("inventory"), /云芽灵米饭/u);
  verify("Telnet 赛季资料一致", await telnet.command("season status"), /巡天问衡[\s\S]*1200 分/u);
  verify("Telnet 宗门契约一致", await telnet.command("sect directory"), /宗门|没有开放宗门/u);
  verify("Telnet 团队秘境契约一致", await telnet.command("raid list"), /dao_ruins_origin_furnace/u);
  verify("Telnet 地图一致", await telnet.command("map"), /九州灵网地图/u);
  verify("Telnet NPC 与任务移动", await telnet.command("go north"), /九州灵网办事处/u);
  verify("Telnet NPC 对话", await telnet.command("talk registrar"), /登记员林姐[\s\S]*灵网安全训练/u);
  await telnet.close();

  webReconnect = new WebSocketTestClient(host, websocketPort);
  await webReconnect.connect();
  verify("同角色切回 WebSocket", await webReconnect.command(`login ${account} ${identity.secret}`), new RegExp(name, "u"));
  verify("WebSocket 读取 Telnet 位置", await webReconnect.command("where"), /spirit_office/u);
  verify("WebSocket 读取 Telnet 任务状态", await webReconnect.command("quests"), /灵网新人登记/u);

  const codeOutput = await webReconnect.command("discord code");
  verify("游戏内生成 Discord 绑定码", codeOutput, /一次性绑定码/u);
  const code = codeOutput.match(/绑定码：([A-Z0-9_-]+)/u)?.[1];
  assert.ok(code, `未解析到 Discord 绑定码：${codeOutput}`);
  const discordUserId = `9${suffix.padStart(17, "0")}`;
  await internal("/v1/internal/discord/bind", {
    discordUserId,
    code,
    requestId: `contract-bind-${suffix}`,
  });
  const discordStatus = await internal("/v1/internal/discord/command", {
    discordUserId,
    command: "status",
    requestId: `contract-command-${suffix}`,
  });
  const discordText = JSON.stringify(discordStatus);
  verify("Discord 内部命令读取同一钱包", discordText, /世俗货币[\s\S]*灵感/u);
  assert.equal(mundaneDisplay(discordText), websocketBalance, "Discord 钱包余额不一致");
  const discordSeason = JSON.stringify(await internal("/v1/internal/discord/command", {
    discordUserId,
    command: "season status",
    requestId: `contract-season-${suffix}`,
  }));
  verify("Discord 赛季资料一致", discordSeason, /巡天问衡[\s\S]*1200 分/u);
  const discordSect = JSON.stringify(await internal("/v1/internal/discord/command", {
    discordUserId,
    command: "sect directory",
    requestId: `contract-sect-${suffix}`,
  }));
  verify("Discord 宗门契约一致", discordSect, /宗门|没有开放宗门/u);
  const discordRaid = JSON.stringify(await internal("/v1/internal/discord/command", {
    discordUserId,
    command: "raid list",
    requestId: `contract-raid-${suffix}`,
  }));
  verify("Discord 团队秘境契约一致", discordRaid, /dao_ruins_origin_furnace/u);
  await internal("/v1/internal/discord/unbind", {
    discordUserId,
    requestId: `contract-unbind-${suffix}`,
  });
  steps += 1;
  console.log(`PASS ${String(steps).padStart(2, "0")} Discord 绑定与解绑审计链路`);

  console.log(`ACCESS_CONTRACT_OK steps=${steps}`);
} finally {
  await Promise.allSettled([web.close(), companion.close(), telnet?.close(), webReconnect?.close()]);
}

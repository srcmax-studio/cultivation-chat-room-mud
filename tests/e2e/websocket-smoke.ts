import assert from "node:assert/strict";
import mariadb from "mariadb";
import WebSocket from "ws";
import { changedOutput } from "./AccessTestClients.js";

const HOST = process.env.E2E_HOST ?? "127.0.0.1";
const PORT = Number(process.env.E2E_PORT ?? 3001);
const PATH = process.env.E2E_PATH ?? "/game";
const STEP_DELAY_MS = Number(process.env.E2E_STEP_DELAY_MS ?? 1100);

const delay = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

class WebSocketClient {
  private socket: WebSocket | undefined;
  private output = "";
  private lastSentAt = 0;

  async connect(): Promise<string> {
    const socket = new WebSocket(`ws://${HOST}:${PORT}${PATH}`);
    this.socket = socket;
    socket.on("message", (data) => {
      const message = JSON.parse(data.toString()) as {
        type: string;
        text?: string;
        message?: string;
        timestamp?: number;
        result?: { title?: string; lines: string[]; prompt?: string };
      };
      if (message.type === "text" && message.text) {
        this.output += `${message.text}\n`;
      } else if (message.type === "command_result" && message.result) {
        const lines = [
          ...(message.result.title ? [`【${message.result.title}】`] : []),
          ...message.result.lines,
          ...(message.result.prompt ? [message.result.prompt] : []),
        ];
        this.output += `${lines.join("\n")}\n`;
      } else if (message.type === "protocol_error" && message.message) {
        this.output += `${message.message}\n`;
      } else if (message.type === "pong") {
        this.output += `pong ${message.timestamp ?? ""}\n`;
      }
    });
    await new Promise<void>((resolve, reject) => {
      socket.once("error", reject);
      socket.once("open", () => resolve());
    });
    return changedOutput(() => this.output, 0);
  }

  async command(line: string, timeoutMs = 5_000): Promise<string> {
    const throttle = Math.max(0, STEP_DELAY_MS - (Date.now() - this.lastSentAt));
    await delay(throttle);
    const start = this.output.length;
    this.socket?.send(JSON.stringify({ type: "command", command: line }));
    this.lastSentAt = Date.now();
    return changedOutput(() => this.output, start, timeoutMs);
  }

  async raw(commands: string[], quietMs = 350): Promise<string> {
    const throttle = Math.max(0, STEP_DELAY_MS - (Date.now() - this.lastSentAt));
    await delay(throttle);
    const start = this.output.length;
    for (const command of commands) {
      this.socket?.send(JSON.stringify({ type: "command", command }));
      await delay(30);
    }
    this.lastSentAt = Date.now();
    return changedOutput(() => this.output, start, 5_000, quietMs);
  }

  async frame(payload: unknown, timeoutMs = 5_000): Promise<string> {
    const start = this.output.length;
    this.socket?.send(
      typeof payload === "string" ? payload : JSON.stringify(payload),
    );
    return changedOutput(() => this.output, start, timeoutMs);
  }

  async close(): Promise<void> {
    const socket = this.socket;
    if (!socket || socket.readyState === WebSocket.CLOSED) return;
    socket.close();
    await Promise.race([
      new Promise<void>((resolve) => socket.once("close", () => resolve())),
      delay(500),
    ]);
    socket.terminate();
  }
}

let steps = 0;
function verify(label: string, output: string, expected: RegExp): void {
  assert.match(output, expected, `${label}\n实际输出：${output}`);
  assert.doesNotMatch(
    output,
    /命令执行失败|登录服务暂时不可用|处理输入时发生错误/u,
    `${label} 触发了内部错误：${output}`,
  );
  steps += 1;
  console.log(`PASS ${String(steps).padStart(2, "0")} ${label}`);
}

async function run(
  client: WebSocketClient,
  label: string,
  command: string,
  expected: RegExp,
): Promise<string> {
  const output = await client.command(command);
  verify(label, output, expected);
  return output;
}

function registration(output: string): { secret: string; publicId: string } {
  const secret = output.match(/恢复密钥：([^\r\n]+)/u)?.[1];
  const publicId = output.match(/编号 ([0-9A-F]{10})/u)?.[1];
  assert.ok(secret, "注册响应没有恢复密钥");
  assert.ok(publicId, "注册响应没有角色编号");
  return { secret, publicId };
}

const suffix = `${Date.now()}`.slice(-8);
const aliceAccount = `e2e_a_${suffix}`;
const bobAccount = `e2e_b_${suffix}`;
const aliceName = `甲修${suffix.slice(-4)}`;
const bobName = `乙修${suffix.slice(-4)}`;
const alice = new WebSocketClient();
const bob = new WebSocketClient();
const database = await mariadb.createConnection({
  host: process.env.DB_HOST ?? "127.0.0.1",
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? "cultivation",
  password: process.env.DB_PASSWORD ?? "cultivation",
  database: process.env.DB_NAME ?? "cultivation_chat_room",
  connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT_MS ?? 5_000),
});

try {
  verify("未登录欢迎页", await alice.connect(), /欢迎进入九州灵网/u);
  verify("第二玩家欢迎页", await bob.connect(), /register\/r\/注册/u);
  verify(
    "WebSocket 应用级 ping",
    await alice.frame({ type: "ping", timestamp: 42 }),
    /pong 42/u,
  );
  verify(
    "无效 JSON 返回结构化协议错误",
    await alice.frame("not-json"),
    /消息必须是有效的 JSON/u,
  );

  const aliceRegister = await alice.command(`注册 ${aliceAccount} ${aliceName}`);
  verify("中文别名注册并自动登录", aliceRegister, /注册成功[\s\S]*已自动登录/u);
  const aliceIdentity = registration(aliceRegister);

  const bobRegister = await bob.command(`r ${bobAccount} ${bobName}`);
  verify("短指令注册并自动登录", bobRegister, /注册成功[\s\S]*已自动登录/u);
  const bobIdentity = registration(bobRegister);

  const framed = await alice.raw(["ping", "status"]);
  verify("连续 WebSocket 命令帧", framed, /pong[\s\S]*世俗货币/u);
  await run(alice, "命令元数据帮助", "help", /challenge[\s\S]*company/u);
  await run(alice, "中文帮助别名", "帮助 ping", /ping — 检查连接/u);
  await run(alice, "内容包运行时索引", "content", /80 地点 \/ 150 物品 \/ 50 功法 \/ 30 武技 \/ 45 任务/u);
  await run(alice, "生活职业状态", "professions", /alchemy[\s\S]*artifact_crafting/u);
  await run(alice, "采集区域目录", "gather list", /qingluo_alchemy_fields[\s\S]*dawnleaf_patch/u);
  await run(alice, "生产委托目录", "orders list", /alchemy_daily_supply/u);
  await run(alice, "宗门公开目录", "se directory", /当前没有开放宗门/u);
  await run(alice, "战斗队伍状态", "pt status", /当前没有队伍/u);
  await run(alice, "团队秘境目录", "rd list", /four_arts_crucible[\s\S]*stormbreak_bastion/u);
  await run(alice, "当前赛季规则", "ssn status", /巡天问衡[\s\S]*1200 分/u);
  await run(alice, "赛季任务与首领", "赛季 任务", /终劫审衡化身/u);
  await run(alice, "多人世界目录", "mp list", /tide_dragon_world_boss[\s\S]*harbor_tide_evacuation/u);
  await run(alice, "世界观词表", "lore", /九州灵网/u);

  await database.query(
    "UPDATE character_profiles SET room_id = 'ascension_terrace' WHERE character_id = (SELECT id FROM characters WHERE public_id = ?)",
    [aliceIdentity.publicId],
  );
  await run(
    alice,
    "终局地图境界门禁",
    "go up",
    /需要达到「炼虚」才能进入「天门换乘台」/u,
  );
  const gatedRoom = await database.query<{ room_id: string }[]>(
    "SELECT room_id FROM character_profiles WHERE character_id = (SELECT id FROM characters WHERE public_id = ?)",
    [aliceIdentity.publicId],
  );
  assert.equal(gatedRoom[0]?.room_id, "ascension_terrace", "门禁失败后不应移动角色");
  await database.query(
    "UPDATE character_profiles SET room_id = 'city_square' WHERE character_id = (SELECT id FROM characters WHERE public_id = ?)",
    [aliceIdentity.publicId],
  );

  await run(alice, "观察房间", "look", /长宁城·中心广场/u);
  await run(alice, "当前位置", "where", /city_square/u);
  await run(alice, "地图目录", "map", /九州灵网地图/u);
  await run(alice, "环境感知", "scan", /灵气浓度/u);
  await run(alice, "场景物件互动", "interact terminal", /公共灵网终端/u);
  await run(alice, "同房间玩家", "players", new RegExp(bobName, "u"));

  await run(alice, "任务目录", "quests", /灵网新人登记/u);
  await run(alice, "接取新人任务", "accept newcomer_path", /已接取/u);
  await run(alice, "地图移动并推进访问步骤", "go north", /九州灵网办事处/u);
  await run(alice, "NPC 交谈并推进任务", "talk registrar", /登记员林姐[\s\S]*灵网安全训练/u);
  await run(alice, "功法目录", "techniques", /基础纳息法/u);
  await run(alice, "研习功法", "practice basic_breathing", /基础纳息法/u);
  await run(alice, "武技目录", "martialarts", /指尖灵光/u);
  await run(alice, "学习武技", "learnart finger_spark", /指尖灵光/u);
  await run(alice, "装配主武技", "setart finger_spark", /指尖灵光/u);
  await run(alice, "主动吐纳", "meditate 5", /吐纳 5 分钟/u);
  await run(alice, "提交任务并领取账本奖励", "submit newcomer_path", /已提交.*奖励/u);
  await run(alice, "修炼与八维状态", "cultivate", /修为/u);
  await run(alice, "未满足突破条件的安全拒绝", "breakthrough prepare", /突破条件不足/u);

  await run(alice, "书院入学", "academy enroll", /学籍/u);
  await run(alice, "书院课程目录", "academy courses", /修炼安全导论/u);
  await run(alice, "书院学习", "academy study cultivation_safety", /学识/u);
  await run(alice, "书院状态", "academy status", /已完成/u);

  await run(alice, "返回中心广场", "go south", /中心广场/u);
  await run(alice, "接取可放弃任务", "accept city_walk", /已接取/u);
  await run(alice, "放弃任务", "abandon city_walk", /已放弃/u);
  await run(alice, "每日签到", "sign", /签到成功/u);
  await run(alice, "签到幂等", "sign", /今天已经签到过/u);
  await run(alice, "世俗工作", "work", /完成了一份临时工作/u);
  await run(alice, "工作冷却", "work", /还需要等待/u);
  await run(alice, "商店目录", "shop", /cloud_rice/u);
  await run(alice, "购买消耗品", "buy cloud_rice", /购买了/u);
  await run(alice, "背包持久化", "inventory", /云芽灵米饭/u);
  await run(alice, "鉴定实际效果", "inspect cloud_rice", /恢复 100 点体力/u);
  await run(alice, "使用消耗品", "use cloud_rice", /使用了/u);
  await run(alice, "购买装备", "buy cloudwood_sword", /云纹木剑/u);
  await run(alice, "装备武器", "equipment equip cloudwood_sword", /槽装备/u);
  await run(alice, "装备状态", "equipment status", /WEAPON/u);
  await run(alice, "卸下武器", "equipment unequip weapon", /已卸下/u);

  await run(alice, "闭关开始", "retreat start", /已开始闭关/u);
  await run(alice, "闭关期间写命令被阻止", "buy cloud_rice", /闭关期间不能/u);
  await run(alice, "闭关状态", "retreat status", /闭关中/u);
  await run(alice, "闭关幂等结算", "retreat stop", /结束闭关/u);

  await run(alice, "在线玩家列表", "who", new RegExp(bobName, "u"));
  await run(alice, "附近频道实时消息", `say 近聊-${suffix}`, /消息已发送到附近频道/u);
  await delay(150);
  verify("附近消息实时投递", await bob.command("messages 5"), new RegExp(`近聊-${suffix}`, "u"));
  await run(alice, "世界频道", `chat world 世界-${suffix}`, /世界频道/u);
  await run(alice, "城市频道", `chat city 城市-${suffix}`, /城市频道/u);
  await run(alice, "玩家档案寻址", `profile ${bobIdentity.publicId}`, new RegExp(bobName, "u"));
  await run(alice, "私聊", `tell ${bobIdentity.publicId} 私聊-${suffix}`, /你对/u);
  await run(bob, "回复最近私聊", `reply 回复-${suffix}`, /你对/u);
  await run(alice, "聊天历史持久化", "messages 10", new RegExp(`回复-${suffix}`, "u"));

  await run(alice, "玩家账本转账", `transfer ${bobIdentity.publicId} 1000`, /已向/u);
  await run(alice, "灵石账本转账", `transfer ${bobIdentity.publicId} 1 spirit`, /灵石/u);
  await run(alice, "好友申请", `friend add ${bobIdentity.publicId}`, /好友请求/u);
  await run(bob, "接受好友", `friend accept ${aliceIdentity.publicId}`, /已接受/u);
  await run(alice, "好友列表", "friend list", new RegExp(bobName, "u"));
  await run(alice, "移除好友", `friend remove ${bobIdentity.publicId}`, /已移除/u);
  await run(bob, "黑名单添加", `block add ${aliceIdentity.publicId}`, /已屏蔽/u);
  await run(bob, "黑名单列表", "block list", new RegExp(aliceName, "u"));
  await run(alice, "黑名单拒收私聊", `tell ${bobIdentity.publicId} 应被拒绝`, /拒收/u);
  await run(bob, "黑名单解除", `block remove ${aliceIdentity.publicId}`, /取消屏蔽/u);

  const contract = await run(alice, "发起结契", `contract propose ${bobIdentity.publicId}`, /编号/u);
  const contractId = contract.match(/编号 ([0-9a-f-]{36})/iu)?.[1];
  assert.ok(contractId, "未解析到契约编号");
  await run(bob, "接受结契", `contract accept ${contractId}`, /结契成功/u);
  await run(alice, "结契状态", "contract status", /ACTIVE/u);
  await run(alice, "取消结契", `contract cancel ${contractId}`, /契约已取消/u);
  const rejectedContract = await run(alice, "再次发起结契", `contract propose ${bobIdentity.publicId}`, /编号/u);
  const rejectedContractId = rejectedContract.match(/编号 ([0-9a-f-]{36})/iu)?.[1];
  assert.ok(rejectedContractId, "未解析到待拒绝契约编号");
  await run(bob, "拒绝结契", `contract reject ${rejectedContractId}`, /已拒绝结契/u);

  await run(alice, "创建群组", `group create 测试群-${suffix}`, /创建成功/u);
  await run(alice, "邀请群成员", `group invite ${bobIdentity.publicId}`, /已邀请/u);
  await run(bob, "接受群邀请", "group accept", /已加入群组/u);
  await run(alice, "群成员列表", "group members", new RegExp(bobName, "u"));
  await run(alice, "群公告", `group announce 公告-${suffix}`, /公告已更新/u);
  await run(alice, "群职位任命", `group appoint ${bobIdentity.publicId} officer`, /OFFICER/u);
  await run(alice, "群聊频道", `chat group 群聊-${suffix}`, /群组消息已发送/u);
  await run(bob, "群成员退出", "group leave", /已退出群组/u);

  await run(alice, "切磋战术", "combat tactic aggressive", /AGGRESSIVE/u);
  await run(bob, "防御战术", "combat tactic defensive", /DEFENSIVE/u);
  const duel = await run(alice, "发起友好切磋", `challenge ${bobIdentity.publicId} friendly`, /友好切磋/u);
  const duelId = duel.match(/编号 ([0-9a-f-]{36})/iu)?.[1];
  assert.ok(duelId, "未解析到切磋编号");
  await run(bob, "接受切磋并自动结算", `duel accept ${duelId}`, /战斗完成/u);
  await run(alice, "战斗回合日志", `combat log ${duelId}`, /第1回合/u);
  const declinedDuel = await run(alice, "再次发起切磋", `challenge ${bobIdentity.publicId}`, /友好切磋/u);
  const declinedDuelId = declinedDuel.match(/编号 ([0-9a-f-]{36})/iu)?.[1];
  assert.ok(declinedDuelId, "未解析到待拒绝切磋编号");
  await run(bob, "拒绝切磋", `duel decline ${declinedDuelId}`, /已拒绝挑战/u);
  await run(alice, "论道资料", "rank", /1200 分/u);
  const ranked = await run(alice, "发起论道排位", `challenge ${bobIdentity.publicId} ranked`, /论道排位/u);
  const rankedId = ranked.match(/编号 ([0-9a-f-]{36})/iu)?.[1];
  assert.ok(rankedId, "未解析到排位编号");
  await run(bob, "接受论道排位", `duel accept ${rankedId}`, /战斗完成/u);
  await run(alice, "论道排行榜", "leaderboard rank", /分/u);
  await run(alice, "境界排行榜", "leaderboard realm", /凡躯/u);
  await run(alice, "任务排行榜", "leaderboard quest", new RegExp(aliceName, "u"));
  await run(alice, "空秘境排行榜安全返回", "leaderboard expedition", /.*/u);

  await run(alice, "公司行业内容包", "company industries", /spirit_logistics/u);
  await run(alice, "事务化创建公司", `company create 灵业-${suffix} spirit_logistics`, /创建成功/u);
  await run(alice, "公司投资", "company invest 1000", /已投资/u);
  await run(alice, "任命公司经理", `company appoint ${bobIdentity.publicId} manager`, /MANAGER/u);
  await run(alice, "公司状态", "company status", /公司资金/u);
  const order = await run(alice, "启动持久化公司订单", "company order 1000", /订单/u);
  const orderId = order.match(/订单 ([0-9a-f-]{36})/iu)?.[1];
  assert.ok(orderId, "未解析到公司订单编号");
  await run(alice, "订单未到期保护", `company settle ${orderId}`, /订单尚未完成/u);
  await database.query("UPDATE company_orders SET completes_at = ? WHERE id = ?", [
    new Date(0),
    orderId,
  ]);
  await run(alice, "订单到期结算", `company settle ${orderId}`, /结算完成/u);
  await run(alice, "订单重复结算幂等", `company settle ${orderId}`, /订单已结算/u);

  await database.query(
    "UPDATE character_profiles SET room_id = 'expedition_gate' WHERE character_id = (SELECT id FROM characters WHERE public_id = ?)",
    [aliceIdentity.publicId],
  );
  await run(alice, "秘境目录", "expedition list", /tide_ruins/u);
  await run(alice, "进入持久化秘境", "expedition enter tide_ruins", /已进入/u);
  await run(
    alice,
    "秘境状态",
    "expedition status",
    /撤离失败率 10%（成功率 90%）/u,
  );
  await run(alice, "秘境节点探索", "expedition explore", /完成节点|战斗失败/u);
  const expeditionResult = await alice.command("expedition extract");
  verify("秘境撤离幂等结算", expeditionResult, /撤离成功|撤离失败|战斗失败/u);
  await run(alice, "服务器历史", "history", /.*/u);

  await run(alice, "玩家举报", `report ${bobIdentity.publicId} E2E验证`, /举报/u);
  await run(bob, "玩家申诉", "appeal E2E验证申诉", /申诉/u);
  await run(bob, "普通玩家无管理权限", `moderate mute ${aliceIdentity.publicId} 1 越权`, /权限不足/u);

  await database.query(
    "UPDATE accounts SET role = 'MODERATOR' WHERE username = ?",
    [aliceAccount],
  );
  await run(alice, "管理员禁言", `moderate mute ${bobIdentity.publicId} 1 测试`, /MUTE 操作/u);
  await run(bob, "禁言即时生效", "chat world 不应发送", /已被禁言/u);
  await run(alice, "管理员解除禁言", `moderate unmute ${bobIdentity.publicId} 测试`, /UNMUTE 操作/u);
  await run(alice, "管理员封禁", `moderate ban ${bobIdentity.publicId} 1 测试`, /BAN 操作/u);
  await run(bob, "封禁即时阻断命令", "status", /账号已被封禁/u);
  await run(alice, "管理员解除封禁", `moderate unban ${bobIdentity.publicId} 测试`, /UNBAN 操作/u);

  await bob.close();
  const bobReconnect = new WebSocketClient();
  verify("重连欢迎页", await bobReconnect.connect(), /欢迎进入九州灵网/u);
  await run(
    bobReconnect,
    "恢复密钥重连同一角色",
    `li ${bobAccount} ${bobIdentity.secret}`,
    new RegExp(`欢迎回来，${bobName}`, "u"),
  );
  await run(bobReconnect, "重连后资产仍在", "status", /世俗货币/u);

  const duplicate = new WebSocketClient();
  await duplicate.connect();
  await run(
    duplicate,
    "重复登录替换旧会话",
    `login ${bobAccount} ${bobIdentity.secret}`,
    /欢迎回来/u,
  );
  await run(duplicate, "登录后安全退出", "q", /已安全退出/u);
  await delay(200);
  await duplicate.close();
  await bobReconnect.close();

  if (process.env.E2E_SKIP_RATE_LIMIT !== "true") {
    const limited = new WebSocketClient();
    await limited.connect();
    const limitedRegistration = await limited.command(`register e2e_l_${suffix} 限速${suffix.slice(-4)}`);
    verify("限速测试账号注册", limitedRegistration, /注册成功/u);
    const rapid = await limited.raw(Array.from({ length: 13 }, () => "ping\n"), 500);
    verify("连接级命令限速", rapid, /命令发送过于频繁/u);
    await limited.close();
  }

  const oversized = new WebSocketClient();
  await oversized.connect();
  const oversizedResult = await oversized.raw(["x".repeat(5000)], 300);
  verify("超长命令被协议拒绝", oversizedResult, /命令超过长度限制/u);
  await oversized.close();

  const ledgerRows = await database.query<{ imbalance: string }[]>(
    "SELECT COALESCE(SUM(amount), 0) AS imbalance FROM ledger_entries",
  );
  assert.equal(BigInt(ledgerRows[0]?.imbalance ?? "0"), 0n, "账本总和不守恒");
  steps += 1;
  console.log(`PASS ${String(steps).padStart(2, "0")} 全局账本守恒`);

  const auditRows = await database.query<{ count: bigint }[]>(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE character_id IS NOT NULL",
  );
  assert.ok(Number(auditRows[0]?.count ?? 0) > 50, "审计日志数量不足");
  steps += 1;
  console.log(`PASS ${String(steps).padStart(2, "0")} 命令审计日志持久化`);

  console.log(`E2E_OK steps=${steps}`);
} finally {
  await Promise.allSettled([alice.close(), bob.close()]);
  await database.end();
}

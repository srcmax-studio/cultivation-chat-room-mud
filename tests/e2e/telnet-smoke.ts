import assert from "node:assert/strict";
import mariadb from "mariadb";
import { TelnetTestClient, registration } from "./AccessTestClients.js";

const host = process.env.E2E_TELNET_HOST ?? "127.0.0.1";
const port = Number(process.env.E2E_TELNET_PORT ?? 3000);
const suffix = Date.now().toString().slice(-8);
const aliceAccount = `tel_a_${suffix}`;
const bobAccount = `tel_b_${suffix}`;
const aliceName = `拆包甲${suffix.slice(-4)}`;
const bobName = `粘包乙${suffix.slice(-4)}`;
const registrationTimeoutMs = Number(process.env.E2E_REGISTRATION_TIMEOUT_MS ?? 15_000);
let steps = 0;

function verify(label: string, output: string, expected: RegExp): void {
  assert.match(output, expected, `${label}\n实际输出：${output}`);
  assert.doesNotMatch(output, /命令执行失败|登录服务暂时不可用|处理输入时发生错误/u);
  steps += 1;
  console.log(`PASS ${String(steps).padStart(2, "0")} ${label}`);
}

function dailyQuestBlock(output: string): string {
  const lines = output.split(/\r?\n/u);
  const start = lines.findIndex(line => line.includes("logistics_daily_trial"));
  assert.notEqual(start, -1, `任务输出缺少 logistics_daily_trial：${output}`);
  return lines.slice(start, start + 3).join("\n");
}

const alice = new TelnetTestClient(host, port);
const bob = new TelnetTestClient(host, port);
const database = await mariadb.createConnection({
  host: process.env.DB_HOST ?? "127.0.0.1",
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? "cultivation",
  password: process.env.DB_PASSWORD ?? "cultivation",
  database: process.env.DB_NAME ?? "cultivation_chat_room",
  connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT_MS ?? 5_000),
});

try {
  verify("Telnet 欢迎页", await alice.connect(), /欢迎进入九州灵网[\s\S]*register\/r\/注册/u);
  verify("第二玩家连接", await bob.connect(), /login\/li\/登录/u);

  const registerBytes = Buffer.from(`注册 ${aliceAccount} ${aliceName}\r\n`, "utf8");
  const chineseStart = Buffer.from(`注册 ${aliceAccount} `, "utf8").length;
  const aliceRegistered = await alice.fragments([
    Buffer.from([255, 251]),
    Buffer.from([1, 255, 253, 3]),
    registerBytes.subarray(0, chineseStart + 1),
    registerBytes.subarray(chineseStart + 1, chineseStart + 2),
    registerBytes.subarray(chineseStart + 2, registerBytes.length - 1),
    registerBytes.subarray(registerBytes.length - 1),
  ], registrationTimeoutMs);
  verify("IAC 过滤与中文 UTF-8 跨 chunk 注册", aliceRegistered, new RegExp(`注册成功[\\s\\S]*${aliceName}`, "u"));
  const aliceIdentity = registration(aliceRegistered);

  const bobPacked = await bob.send(
    Buffer.from(`r ${bobAccount} ${bobName}\nstatus\ninventory\n`, "utf8"),
    registrationTimeoutMs,
  );
  verify("LF 粘包多行按序执行", bobPacked, new RegExp(`注册成功[\\s\\S]*${bobName}[\\s\\S]*世俗货币[\\s\\S]*背包`, "u"));
  const bobIdentity = registration(bobPacked);

  const englishQuests = await bob.command("quests");
  verify(
    "Telnet 英文任务周期目录",
    englishQuests,
    /logistics_daily_trial\s+\[AVAILABLE\][\s\S]*历史：累计完成 0 期/u,
  );
  const englishDaily = dailyQuestBlock(englishQuests);
  const period = englishDaily.match(
    /本期 (D:(\d{4})-(\d{2})-(\d{2}))：[^；]+；起 (\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2})；截止 (\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2})；下次刷新 (\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2})（Asia\/Shanghai）/u,
  );
  assert.ok(period, `无法从服务器任务输出解析日周期：${englishDaily}`);
  const [, periodKey, year, month, day, startsAt, endsAt, refreshAt] = period;
  assert.equal(startsAt?.slice(0, 10), `${year}/${month}/${day}`, `周期键与本地起始日不一致：${englishDaily}`);
  assert.equal(refreshAt, endsAt, `日常任务的截止与刷新时间不一致：${englishDaily}`);

  const chineseQuests = await bob.command("任务");
  verify("Telnet 中文任务周期目录", chineseQuests, new RegExp(`本期 ${periodKey}[\\s\\S]*Asia/Shanghai`, "u"));
  assert.equal(dailyQuestBlock(chineseQuests), englishDaily, "中文任务入口与英文入口输出不一致");

  const shortQuests = await bob.command("qs");
  verify("Telnet 短指令任务周期目录", shortQuests, new RegExp(`本期 ${periodKey}[\\s\\S]*累计完成 0 期`, "u"));
  assert.equal(dailyQuestBlock(shortQuests), englishDaily, "任务短指令与英文入口输出不一致");

  verify("单 CR 行结束符", await alice.command("status", "\r"), /世俗货币[\s\S]*灵石[\s\S]*灵感/u);
  verify("单 LF 行结束符", await alice.command("inventory", "\n"), /背包/u);
  verify("CRLF 行结束符", await alice.command("look", "\r\n"), /长宁城·中心广场/u);
  await database.query(
    "UPDATE character_profiles SET room_id = 'ascension_terrace' WHERE character_id = (SELECT id FROM characters WHERE public_id = ?)",
    [aliceIdentity.publicId],
  );
  verify(
    "Telnet 终局地图境界门禁",
    await alice.command("go up"),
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
  verify(
    "常见 IAC 子协商被过滤",
    await alice.fragments([
      Buffer.from([255, 250, 24, 1, 86, 84, 49, 48, 48, 255]),
      Buffer.from([240]),
      Buffer.from("ping\n"),
    ]),
    /pong/u,
  );
  verify(
    "混合换行与连续命令",
    await alice.send(Buffer.from("ping\r\nstatus\ninventory\r", "utf8")),
    /pong[\s\S]*世俗货币[\s\S]*背包/u,
  );

  const marker = `近聊-${suffix}`;
  verify("双玩家附近聊天", await alice.command(`say ${marker}`), /附近频道/u);
  verify("第二玩家读取持久聊天", await bob.command("messages 5"), new RegExp(marker, "u"));
  verify("玩家编号寻址", await alice.command(`profile ${bobIdentity.publicId}`), new RegExp(bobName, "u"));
  // 前面的拆包、换行和粘包检查已消耗同一连接的默认 12 次/10 秒额度。
  // 等待完整窗口后再进入经济闭环，避免快速容器把生产限流误判为业务失败。
  await new Promise<void>(resolve => setTimeout(resolve, 10_100));
  verify("转账前获取世俗收入", await alice.command("work"), /完成了一份临时工作/u);
  verify("跨玩家账本转账", await alice.command(`transfer ${bobIdentity.publicId} 1000`), /已向/u);
  verify("接收方余额更新", await bob.command("status"), /世俗货币/u);

  await alice.close();
  const reconnect = new TelnetTestClient(host, port);
  verify("Telnet 重连欢迎页", await reconnect.connect(), /欢迎进入九州灵网/u);
  verify(
    "恢复密钥重连同一角色",
    await reconnect.command(`li ${aliceAccount} ${aliceIdentity.secret}`),
    new RegExp(`欢迎回来，${aliceName}`, "u"),
  );
  verify("重连后状态持久化", await reconnect.command("status"), /世俗货币/u);
  await reconnect.close();

  const tooLong = new TelnetTestClient(host, port);
  await tooLong.connect();
  verify("超长行关闭连接", await tooLong.send(Buffer.from(`${"x".repeat(5000)}\n`)), /命令超过长度限制/u);
  await tooLong.waitForClose();

  const invalidUtf8 = new TelnetTestClient(host, port);
  await invalidUtf8.connect();
  verify("无效 UTF-8 关闭连接", await invalidUtf8.send(Buffer.from([0xc3, 0x28, 0x0a])), /无效的 UTF-8/u);
  await invalidUtf8.waitForClose();

  const sessions = await database.query<{ count: bigint }[]>(
    "SELECT COUNT(*) AS count FROM sessions WHERE remote_address LIKE '%:%' AND disconnected_at IS NOT NULL",
  );
  assert.ok(Number(sessions[0]?.count ?? 0) >= 1, "Telnet 断线会话未持久化");
  steps += 1;
  console.log(`PASS ${String(steps).padStart(2, "0")} Telnet 断线会话持久化`);
  console.log(`TELNET_E2E_OK steps=${steps}`);
} finally {
  await Promise.allSettled([alice.close(), bob.close()]);
  await database.end();
}

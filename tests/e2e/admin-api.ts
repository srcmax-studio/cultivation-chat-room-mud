import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const apiUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:3003";
const username = process.env.ADMIN_BOOTSTRAP_USERNAME ?? "release-admin";
const password = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "local-admin-password";
const serviceToken = process.env.INTERNAL_SERVICE_TOKEN ?? "";
let token = "";
let steps = 0;

async function request(
  path: string,
  init: RequestInit = {},
  expectedStatus = 200,
): Promise<{ response: Response; body: Record<string, unknown> }> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
  });
  const body = await response.json() as Record<string, unknown>;
  assert.equal(response.status, expectedStatus, `${path}: ${JSON.stringify(body)}`);
  return { response, body };
}

function pass(label: string): void {
  steps += 1;
  console.log(`PASS ${String(steps).padStart(2, "0")} ${label}`);
}

const live = await request("/livez");
assert.equal(live.body.status, "ok");
assert.equal(live.response.headers.get("x-content-type-options"), "nosniff");
pass("API 存活检查与安全响应头");

await request("/v1/admin/dashboard", {}, 401);
pass("未认证管理请求被拒绝");

await request("/v1/admin/auth/login", {
  method: "POST",
  body: JSON.stringify({ username, password: "wrong-password" }),
}, 401);
pass("错误管理员凭据被拒绝");

const login = await request("/v1/admin/auth/login", {
  method: "POST",
  body: JSON.stringify({ username, password }),
});
token = String(login.body.token ?? "");
assert.ok(token.length >= 32);
assert.equal((login.body.user as Record<string, unknown>).role, "ADMIN");
pass("独立管理员认证");

const dashboard = await request("/v1/admin/dashboard");
assert.equal(dashboard.body.health, "ready");
const connections = dashboard.body.connections as Record<string, number>;
assert.ok("websocket" in connections && "telnet" in connections && "api" in connections);
pass("管理运行总览与接入指标");

const accounts = await request("/v1/admin/accounts");
const accountItems = accounts.body.items as Array<Record<string, unknown>>;
const target = accountItems.find(item => {
  const character = item.character as Record<string, unknown> | null;
  return item.role === "PLAYER" && character?.publicId;
});
assert.ok(target, "管理 API 未找到可验证的普通玩家");
const publicId = String((target.character as Record<string, unknown>).publicId);
pass("账号与角色查询");

const sects = await request("/v1/admin/sects");
assert.ok(Array.isArray(sects.body.items));
pass("宗门治理列表");

await request("/v1/admin/sects/governance", {
  method: "POST",
  body: JSON.stringify({
    target: "missing-sect",
    action: "destroy",
    reason: "非法动作验证",
    confirmation: "missing-sect",
  }),
}, 400).then(result => assert.equal(result.body.error, "SECT_GOVERNANCE_ACTION_INVALID"));
await request("/v1/admin/sects/governance", {
  method: "POST",
  body: JSON.stringify({
    target: "missing-sect",
    action: "freeze",
    reason: "不存在目标验证",
    confirmation: "missing-sect",
    requestId: `missing-sect-${Date.now()}`,
  }),
}, 404).then(result => assert.equal(result.body.error, "SECT_NOT_FOUND"));
pass("宗门治理动作与目标校验");

await request("/v1/admin/moderation", {
  method: "POST",
  body: JSON.stringify({
    target: publicId,
    action: "erase",
    minutes: 1,
    reason: "无效动作验证",
    confirmation: publicId,
  }),
}, 400).then(result => assert.equal(result.body.error, "MODERATION_ACTION_INVALID"));
pass("非法管理动作返回结构化 400");

await request("/v1/admin/moderation", {
  method: "POST",
  body: JSON.stringify({
    target: publicId,
    action: "mute",
    minutes: "not-a-number",
    reason: "无效时长验证",
    confirmation: publicId,
  }),
}, 400).then(result => assert.equal(result.body.error, "MODERATION_DURATION_INVALID"));
pass("非法管理时长返回结构化 400");

await request("/v1/admin/moderation", {
  method: "POST",
  body: JSON.stringify({
    target: publicId,
    action: "mute",
    minutes: 1,
    reason: "端到端禁言验证",
    confirmation: publicId,
    requestId: `admin-mute-${Date.now()}`,
  }),
});
await request("/v1/admin/moderation", {
  method: "POST",
  body: JSON.stringify({
    target: publicId,
    action: "unmute",
    reason: "端到端解禁验证",
    confirmation: publicId,
    requestId: `admin-unmute-${Date.now()}`,
  }),
});
pass("审计化禁言与解禁");

await request("/v1/admin/compensations", {
  method: "POST",
  body: JSON.stringify({
    target: publicId,
    currency: "MUNDANE",
    amount: "not-a-number",
    reason: "无效补偿验证",
    confirmation: publicId,
  }),
}, 400).then(result => assert.equal(result.body.error, "COMPENSATION_AMOUNT_INVALID"));
pass("非法补偿金额返回结构化 400");

const compensationId = `admin-comp-${Date.now()}`;
await request("/v1/admin/compensations", {
  method: "POST",
  body: JSON.stringify({
    target: publicId,
    currency: "MUNDANE",
    amount: "1",
    reason: "端到端补偿验证",
    confirmation: publicId,
    requestId: compensationId,
  }),
});
const economy = await request(`/v1/admin/economy?character=${encodeURIComponent(publicId)}`);
const anomalies = economy.body.anomalies as Record<string, number>;
assert.equal(anomalies.negativePlayers, 0);
assert.equal(anomalies.unbalancedTransactions, 0);
pass("账本补偿与经济异常检查");

const packs = await request("/v1/admin/content/packs");
assert.ok((packs.body.items as unknown[]).length >= 4);
pass("内容包管理列表");

const candidatePack = JSON.parse(
  await readFile("content/packs/050-v12-four-arts.json", "utf8"),
) as Record<string, unknown>;
const preflight = await request("/v1/admin/content/preflight", {
  method: "POST",
  body: JSON.stringify({ pack: candidatePack }),
});
assert.equal(preflight.body.valid, true);
assert.equal((preflight.body.pack as Record<string, unknown>).packId, "v12_four_arts");
assert.ok(Array.isArray(preflight.body.loadOrder));
pass("内容包上传预检与组合校验");

const reports = await request("/v1/admin/reports");
assert.ok(Array.isArray(reports.body.items));
pass("举报列表权限路由");

const audit = await request("/v1/admin/audit");
const adminAudit = audit.body.admin as Array<Record<string, unknown>>;
assert.ok(adminAudit.some(item => item.requestId === `${compensationId}:audit`));
pass("完整管理审计日志");

token = "invalid-service-token";
await request("/v1/internal/discord/command", {
  method: "POST",
  body: JSON.stringify({ discordUserId: "1234567890", command: "status", requestId: "invalid-service-request" }),
}, 401);
token = "";
assert.ok(serviceToken);
const invalidBinding = await fetch(`${apiUrl}/v1/internal/discord/command`, {
  method: "POST",
  headers: { authorization: `Bearer ${serviceToken}`, "content-type": "application/json" },
  body: JSON.stringify({ discordUserId: "1234567890", command: "status", requestId: "missing-binding-request" }),
});
assert.equal(invalidBinding.status, 409);
pass("内部服务凭据与未绑定身份拒绝");

token = String(login.body.token);
await request("/v1/admin/auth/logout", { method: "POST", body: "{}" });
await request("/v1/admin/dashboard", {}, 401);
pass("管理员注销使会话失效");

console.log(`ADMIN_API_E2E_OK steps=${steps}`);

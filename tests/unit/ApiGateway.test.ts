import { once } from "node:events";
import type { Server } from "node:http";
import { createConnection, type AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiGateway } from "../../src/adapters/inbound/api/ApiGateway.js";
import type { AdminAuthService } from "../../src/application/admin/AdminAuthService.js";
import type { AdminService } from "../../src/application/admin/AdminService.js";
import type { EventService } from "../../src/application/events/EventService.js";
import type { InternalGameService } from "../../src/application/integrations/InternalGameService.js";
import type { ApiConfig } from "../../src/bootstrap/config.js";
import { CommandError } from "../../src/command/CommandError.js";
import type { ContentManager } from "../../src/content/runtime/ContentManager.js";
import { ContentValidationError } from "../../src/content/catalog/ContentValidationError.js";
import type { Database } from "../../src/infrastructure/database/Database.js";
import type { AppLogger } from "../../src/infrastructure/logging/AppLogger.js";
import type { AdminUser } from "../../src/infrastructure/database/models/V1Models.js";
import type { OperationsCalendarService } from "../../src/application/operations/OperationsCalendarService.js";
import type { ContentReleaseService } from "../../src/application/operations/ContentReleaseService.js";
import type { RiskControlService } from "../../src/application/operations/RiskControlService.js";
import type { SeasonService } from "../../src/application/season/SeasonService.js";

interface RequestOptions {
  method?: string;
  body?: unknown;
  rawBody?: string;
  token?: string;
  origin?: string;
  requestId?: string;
  forwardedFor?: string;
}

interface Harness {
  gateway: ApiGateway;
  config: ApiConfig;
  base(): string;
  request(path: string, options?: RequestOptions): Promise<{ response: Response; body: Record<string, unknown> }>;
  mocks: {
    adminAuth: Record<string, ReturnType<typeof vi.fn>>;
    admin: Record<string, ReturnType<typeof vi.fn>>;
    content: Record<string, ReturnType<typeof vi.fn>>;
    internal: Record<string, ReturnType<typeof vi.fn>>;
    events: Record<string, ReturnType<typeof vi.fn>>;
    operationsCalendar: Record<string, ReturnType<typeof vi.fn>>;
    contentRelease: Record<string, ReturnType<typeof vi.fn>>;
    riskControl: Record<string, ReturnType<typeof vi.fn>>;
    seasons: Record<string, ReturnType<typeof vi.fn>>;
    database: Record<string, ReturnType<typeof vi.fn>>;
    logger: Record<string, ReturnType<typeof vi.fn>>;
  };
}

const user = {
  id: "admin-1",
  username: "root",
  role: "ADMIN",
  active: true,
} as AdminUser;

async function invalidRequestTarget(port: number): Promise<string> {
  const socket = createConnection({ host: "127.0.0.1", port });
  let response = "";
  socket.setEncoding("utf8");
  socket.on("data", chunk => { response += String(chunk); });
  socket.on("error", () => undefined);
  await once(socket, "connect");
  const closed = once(socket, "close");
  socket.write([
    "GET http://[ HTTP/1.1",
    `Host: 127.0.0.1:${port}`,
    "Connection: close",
    "",
    "",
  ].join("\r\n"));
  await closed;
  return response;
}

function jsonRecord(value: Record<string, unknown>) {
  return { toJSON: () => value };
}

function harness(enabled = true, overrides: Partial<ApiConfig> = {}): Harness {
  const config: ApiConfig = {
    enabled,
    host: "127.0.0.1",
    port: 0,
    allowedOrigins: ["https://admin.example"],
    trustedProxies: [],
    maxBodyBytes: 4096,
    serviceToken: "service-secret-token",
    bootstrapUsername: "",
    bootstrapPassword: "",
    adminSessionHours: 12,
    ...overrides,
  };
  const adminAuth = {
    initialize: vi.fn().mockResolvedValue(undefined),
    login: vi.fn().mockResolvedValue({
      token: "admin-session-token",
      expiresAt: new Date("2030-01-01T00:00:00.000Z"),
      user,
    }),
    authenticate: vi.fn().mockResolvedValue(user),
    requireRole: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
  };
  const admin = {
    dashboard: vi.fn().mockResolvedValue({ online: 3 }),
    search: vi.fn().mockResolvedValue([{ id: "account-1" }]),
    sects: vi.fn().mockResolvedValue([{ id: "sect-1", name: "青云宗" }]),
    governSect: vi.fn().mockResolvedValue(undefined),
    reports: vi.fn().mockResolvedValue([jsonRecord({ id: "report-1" })]),
    resolveReport: vi.fn().mockResolvedValue(undefined),
    moderate: vi.fn().mockResolvedValue(undefined),
    economy: vi.fn().mockResolvedValue({ wallets: [] }),
    compensate: vi.fn().mockResolvedValue(undefined),
    adminAudit: vi.fn().mockResolvedValue([jsonRecord({ id: "admin-audit-1" })]),
    commandAudit: vi.fn().mockResolvedValue([jsonRecord({ id: "command-audit-1" })]),
    record: vi.fn().mockResolvedValue(undefined),
  };
  const content = {
    list: vi.fn().mockResolvedValue([{ packId: "core" }]),
    preflight: vi.fn().mockResolvedValue({
      valid: true,
      pack: { packId: "extra-pack" },
      impact: { items: { before: 10, after: 11, delta: 1 } },
      diagnostics: [],
      loadOrder: ["core", "extra-pack"],
      loadMetrics: { durationMs: 1, packCount: 2, definitionCount: 100 },
    }),
    upload: vi.fn().mockResolvedValue({
      packId: "extra-pack",
      version: "1.0.0",
      checksum: "sha256:1234",
      enabled: false,
      lastError: null,
    }),
    enable: vi.fn().mockResolvedValue(undefined),
    disable: vi.fn().mockResolvedValue(undefined),
    rollback: vi.fn().mockResolvedValue(undefined),
    reload: vi.fn().mockResolvedValue(undefined),
  };
  const internal = {
    bind: vi.fn().mockResolvedValue({ bound: true }),
    unbind: vi.fn().mockResolvedValue({ unbound: true }),
    command: vi.fn().mockResolvedValue({ result: { lines: ["ok"] } }),
  };
  const events = {
    startWorld: vi.fn().mockResolvedValue({ id: "world-event-1", toJSON: () => ({ id: "world-event-1" }) }),
    settleWorld: vi.fn().mockResolvedValue("settled"),
  };
  const operationsCalendar = {
    list: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue(jsonRecord({ id: "event-1" })),
    submit: vi.fn().mockResolvedValue(undefined),
    approve: vi.fn().mockResolvedValue(undefined),
    cancel: vi.fn().mockResolvedValue(undefined),
  };
  const contentRelease = {
    list: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue(jsonRecord({ id: "rollout-1" })),
    dryRun: vi.fn().mockResolvedValue({ valid: true }),
    submit: vi.fn().mockResolvedValue(undefined),
    approve: vi.fn().mockResolvedValue(undefined),
    promote: vi.fn().mockResolvedValue(undefined),
    rollback: vi.fn().mockResolvedValue(undefined),
    disable: vi.fn().mockResolvedValue(undefined),
    assignment: vi.fn().mockResolvedValue({ assigned: true }),
  };
  const riskControl = {
    dashboard: vi.fn().mockResolvedValue({ signals: [] }),
    scan: vi.fn().mockResolvedValue({ created: 0, refreshed: 0 }),
    applyCase: vi.fn().mockResolvedValue(jsonRecord({ id: "case-1" })),
    resolveAppeal: vi.fn().mockResolvedValue(undefined),
    revokeCase: vi.fn().mockResolvedValue(undefined),
  };
  const seasons = {
    adminOverview: vi.fn().mockResolvedValue({ runtime: { currentSeasonId: "season-current" } }),
    currentSeason: vi.fn().mockResolvedValue({ id: "season-current", name: "当季" }),
    switchSeason: vi.fn().mockResolvedValue(jsonRecord({ id: "switch-1" })),
    settleCurrent: vi.fn().mockResolvedValue(jsonRecord({ id: "settle-1" })),
    rollback: vi.fn().mockResolvedValue(jsonRecord({ id: "rollback-1" })),
    compensateRollback: vi.fn().mockResolvedValue(jsonRecord({ id: "compensate-1" })),
  };
  const database = {
    transaction: vi.fn(async (work: (transaction: unknown) => Promise<unknown>) => work({ id: "tx" })),
  };
  const logger = {
    info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(),
  };
  const gateway = new ApiGateway(
    config,
    adminAuth as unknown as AdminAuthService,
    admin as unknown as AdminService,
    content as unknown as ContentManager,
    internal as unknown as InternalGameService,
    events as unknown as EventService,
    operationsCalendar as unknown as OperationsCalendarService,
    contentRelease as unknown as ContentReleaseService,
    riskControl as unknown as RiskControlService,
    seasons as unknown as SeasonService,
    database as unknown as Database,
    () => ({ websocket: 2, telnet: 1 }),
    logger as unknown as AppLogger,
  );
  const base = (): string => {
    const server = (gateway as unknown as { server: Server }).server;
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };
  const request = async (
    path: string,
    options: RequestOptions = {},
  ): Promise<{ response: Response; body: Record<string, unknown> }> => {
    const headers: Record<string, string> = {};
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    if (options.origin) headers.origin = options.origin;
    if (options.requestId) headers["x-request-id"] = options.requestId;
    if (options.forwardedFor) headers["x-forwarded-for"] = options.forwardedFor;
    let requestBody: string | undefined;
    if (options.rawBody !== undefined) {
      requestBody = options.rawBody;
      headers["content-type"] = "application/json";
    } else if (options.body !== undefined) {
      requestBody = JSON.stringify(options.body);
      headers["content-type"] = "application/json";
    }
    const response = await fetch(`${base()}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: requestBody,
    });
    const text = await response.text();
    return {
      response,
      body: text ? JSON.parse(text) as Record<string, unknown> : {},
    };
  };
  return {
    gateway,
    config,
    base,
    request,
    mocks: {
      adminAuth,
      admin,
      content,
      internal,
      events,
      operationsCalendar,
      contentRelease,
      riskControl,
      seasons,
      database,
      logger,
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ApiGateway", () => {
  it("禁用时不监听也不初始化管理员", async () => {
    const test = harness(false);
    await test.gateway.listen();
    expect(test.mocks.adminAuth.initialize).not.toHaveBeenCalled();
    expect(test.gateway.connectionCount()).toBe(0);
    await expect(test.gateway.close()).resolves.toBeUndefined();
  });

  it("仅通过可信代理采用管理员客户端地址", async () => {
    const test = harness(true, { trustedProxies: ["127.0.0.1"] });
    await test.gateway.listen();
    try {
      const invalidResponse = await invalidRequestTarget(Number(new URL(test.base()).port));
      expect(invalidResponse).toContain("400 Bad Request");
      expect(invalidResponse).toContain("INVALID_REQUEST_TARGET");
      const login = await test.request("/v1/admin/auth/login", {
        method: "POST",
        forwardedFor: "198.51.100.20",
        body: { username: "root", password: "password" },
      });
      expect(login.response.status).toBe(200);
      expect(test.mocks.adminAuth.login).toHaveBeenCalledWith(
        "root",
        "password",
        "198.51.100.20",
      );
    } finally {
      await test.gateway.close();
    }
  });

  it("执行管理、内容、世界事件和内部服务的完整 HTTP 路由", async () => {
    const test = harness();
    await test.gateway.listen();
    try {
      expect(test.mocks.adminAuth.initialize).toHaveBeenCalledOnce();

      const preflight = await test.request("/v1/admin/dashboard", {
        method: "OPTIONS",
        origin: "https://admin.example",
      });
      expect(preflight.response.status).toBe(204);
      expect(preflight.response.headers.get("access-control-allow-origin")).toBe("https://admin.example");

      const live = await test.request("/livez", { requestId: "request_1234" });
      expect(live.response.status).toBe(200);
      expect(live.body).toMatchObject({ status: "ok", requestId: "request_1234" });
      expect(live.response.headers.get("x-frame-options")).toBe("DENY");
      expect((await test.request("/livez", { origin: "https://denied.example" })).response.status).toBe(403);
      expect((await test.request("/missing")).response.status).toBe(404);

      const login = await test.request("/v1/admin/auth/login", {
        method: "POST",
        body: { username: "root", password: "password" },
      });
      expect(login.response.status).toBe(200);
      expect(login.body).toMatchObject({ token: "admin-session-token" });

      expect((await test.request("/v1/internal/discord/bind", { method: "POST", body: {} })).response.status).toBe(401);
      expect((await test.request("/v1/internal/discord/bind", {
        method: "POST", token: "wrong", body: {},
      })).response.status).toBe(401);
      expect((await test.request("/v1/internal/discord/bind", { token: test.config.serviceToken })).response.status).toBe(405);

      const service = test.config.serviceToken;
      expect((await test.request("/v1/internal/discord/bind", {
        method: "POST", token: service,
        body: { discordUserId: "123", code: "CODE", requestId: "bind-request" },
      })).body).toMatchObject({ bound: true });
      expect((await test.request("/v1/internal/discord/unbind", {
        method: "POST", token: service,
        body: { discordUserId: "123", requestId: "unbind-request" },
      })).body).toMatchObject({ unbound: true });
      expect((await test.request("/v1/internal/discord/command", {
        method: "POST", token: service,
        body: { discordUserId: "123", command: "status" },
      })).body).toHaveProperty("result");
      expect((await test.request("/v1/internal/missing", {
        method: "POST", token: service, body: {},
      })).response.status).toBe(404);

      expect((await test.request("/v1/admin/dashboard")).response.status).toBe(401);
      const token = "admin-session-token";
      expect((await test.request("/v1/admin/dashboard", { token })).body).toEqual({ online: 3 });
      expect((await test.request("/v1/admin/accounts?query=test", { token })).body).toHaveProperty("items");
      expect((await test.request("/v1/admin/sects", { token })).body).toEqual({
        items: [{ id: "sect-1", name: "青云宗" }],
      });
      expect((await test.request("/v1/admin/sects/governance", {
        method: "POST", token,
        body: {
          target: "sect-1", confirmation: "sect-1", action: "freeze",
          reason: "abuse", requestId: "sect-freeze",
        },
      })).body).toMatchObject({ updated: true });
      expect((await test.request("/v1/admin/reports", { token })).body).toEqual({ items: [{ id: "report-1" }] });
      expect((await test.request("/v1/admin/reports/resolve", {
        method: "POST", token,
        body: { reportId: "report-1", resolution: "handled", requestId: "report-request" },
      })).body).toMatchObject({ resolved: true });
      expect((await test.request("/v1/admin/moderation", {
        method: "POST", token,
        body: {
          target: "player-1", confirmation: "player-1", action: "mute", minutes: 30,
          reason: "spam", requestId: "moderation-request",
        },
      })).body).toMatchObject({ updated: true });
      expect((await test.request("/v1/admin/economy?character=player-1", { token })).body).toEqual({ wallets: [] });
      expect((await test.request("/v1/admin/compensations", {
        method: "POST", token,
        body: {
          target: "player-1", confirmation: "player-1", currency: "MUNDANE", amount: "100",
          reason: "incident", requestId: "compensation-request",
        },
      })).body).toMatchObject({ compensated: true });
      expect((await test.request("/v1/admin/audit", { token })).body).toEqual({
        admin: [{ id: "admin-audit-1" }],
        commands: [{ id: "command-audit-1" }],
      });
      expect((await test.request("/v1/admin/seasons", { token })).body)
        .toMatchObject({ runtime: { currentSeasonId: "season-current" } });
      expect((await test.request("/v1/admin/seasons/switch", {
        method: "POST", token,
        body: {
          targetSeasonId: "season-next", confirmation: "season-next",
          reason: "season rotation", requestId: "season-switch",
        },
      })).body).toHaveProperty("operation");
      expect((await test.request("/v1/admin/seasons/settle", {
        method: "POST", token,
        body: {
          confirmation: "season-current", reason: "season settlement",
          requestId: "season-settle",
        },
      })).body).toHaveProperty("operation");
      expect((await test.request("/v1/admin/seasons/rollback", {
        method: "POST", token,
        body: {
          confirmation: "season-current", reason: "season rollback",
          requestId: "season-rollback",
        },
      })).body).toHaveProperty("operation");
      expect((await test.request("/v1/admin/seasons/compensate", {
        method: "POST", token,
        body: {
          rollbackId: "rollback-1", confirmation: "rollback-1",
          reason: "season compensation", requestId: "season-compensate",
        },
      })).body).toHaveProperty("operation");

      expect((await test.request("/v1/admin/content/packs", { token })).body).toHaveProperty("items");
      expect((await test.request("/v1/admin/content/preflight", {
        method: "POST", token,
        body: { pack: { packId: "extra-pack" } },
      })).body).toMatchObject({ valid: true });
      expect((await test.request("/v1/admin/content/upload", {
        method: "POST", token,
        body: { pack: { packId: "extra-pack" }, reason: "install", requestId: "upload-request" },
      })).body).toMatchObject({ packId: "extra-pack" });
      for (const action of ["enable", "disable", "rollback"] as const) {
        const result = await test.request(`/v1/admin/content/packs/pack%20one/${action}`, {
          method: "POST", token,
          body: {
            confirmation: "pack one", checksum: "sha256:next", reason: action,
            requestId: `content-${action}`,
          },
        });
        expect(result.body).toMatchObject({ updated: true });
      }
      expect((await test.request("/v1/admin/content/reload", {
        method: "POST", token,
        body: { reason: "reload", requestId: "reload-request" },
      })).body).toMatchObject({ reloaded: true });

      expect((await test.request("/v1/admin/operations/calendar", { token })).body).toHaveProperty("items");
      expect((await test.request("/v1/admin/operations/calendar/events", {
        method: "POST", token,
        body: {
          definitionId: "event-1",
          startsAt: "2030-01-01T00:00:00.000Z",
          endsAt: "2030-01-02T00:00:00.000Z",
          timeZone: "Asia/Shanghai",
          target: { type: "SERVERS", serverIds: ["local"] },
          contentDependencies: [{ packId: "pack-one", checksum: "sha256:1234" }],
          requestId: "calendar-create",
        },
      })).body).toHaveProperty("event");
      expect((await test.request("/v1/admin/operations/calendar/events/event-1/submit", {
        method: "POST", token, body: { requestId: "calendar-submit" },
      })).body).toMatchObject({ updated: true });
      for (const action of ["approve", "cancel"] as const) {
        expect((await test.request(`/v1/admin/operations/calendar/events/event-1/${action}`, {
          method: "POST", token,
          body: { confirmation: "event-1", reason: "scheduled operation", requestId: `calendar-${action}` },
        })).body).toMatchObject({ updated: true });
      }

      expect((await test.request("/v1/admin/operations/rollouts", { token })).body).toHaveProperty("items");
      expect((await test.request("/v1/admin/operations/rollouts", {
        method: "POST", token,
        body: {
          packId: "pack-one",
          checksum: `sha256:${"a".repeat(64)}`,
          serverIds: ["local"],
          testAccountIds: ["account-1"],
          percentageBps: 500,
          stagingDatabase: "stage_db",
          rollbackStrategy: "QUARANTINE_NEW_STATE",
          errorThresholdBps: 500,
          minimumSampleSize: 100,
          requestId: "rollout-create",
        },
      })).body).toHaveProperty("rollout");
      expect((await test.request("/v1/admin/operations/rollouts/rollout-1/assignment?accountId=account-1", {
        token,
      })).body).toMatchObject({ assigned: true });
      expect((await test.request("/v1/admin/operations/rollouts/rollout-1/dry-run", {
        method: "POST", token, body: { requestId: "rollout-dry-run" },
      })).body).toMatchObject({ valid: true });
      expect((await test.request("/v1/admin/operations/rollouts/rollout-1/submit", {
        method: "POST", token, body: { requestId: "rollout-submit" },
      })).body).toMatchObject({ updated: true });
      for (const [action, extra] of [
        ["approve", {}],
        ["promote", { targetStage: "CANARY" }],
        ["rollback", {}],
        ["disable", {}],
      ] as const) {
        expect((await test.request(`/v1/admin/operations/rollouts/rollout-1/${action}`, {
          method: "POST", token,
          body: {
            confirmation: "rollout-1",
            reason: "release operation",
            requestId: `rollout-${action}`,
            ...extra,
          },
        })).body).toMatchObject({ updated: true });
      }

      expect((await test.request("/v1/admin/risk/dashboard", { token })).body).toHaveProperty("signals");
      expect((await test.request("/v1/admin/risk/scan", {
        method: "POST", token, body: { requestId: "risk-scan-request" },
      })).body).toMatchObject({ created: 0, refreshed: 0 });
      expect((await test.request("/v1/admin/risk/cases", {
        method: "POST", token,
        body: {
          target: "player-1",
          confirmation: "player-1",
          action: "WARNING",
          ruleId: "RULE.TEST",
          durationMinutes: 0,
          reason: "reviewed governance signal",
          requestId: "risk-case-request",
        },
      })).body).toHaveProperty("governance");
      expect((await test.request("/v1/admin/risk/appeals/appeal-1/resolve", {
        method: "POST", token,
        body: {
          confirmation: "appeal-1",
          decision: "REVOKE",
          resolution: "appeal evidence accepted",
          requestId: "appeal-resolve-request",
        },
      })).body).toMatchObject({ resolved: true });
      expect((await test.request("/v1/admin/risk/cases/case-1/revoke", {
        method: "POST", token,
        body: {
          confirmation: "case-1",
          reason: "manual review completed",
          requestId: "case-revoke-request",
        },
      })).body).toMatchObject({ revoked: true });

      expect((await test.request("/v1/admin/world-events/start", {
        method: "POST", token,
        body: { definitionId: "event-1", reason: "schedule", requestId: "event-start" },
      })).body).toHaveProperty("instance");
      expect((await test.request("/v1/admin/world-events/settle", {
        method: "POST", token,
        body: {
          instanceId: "world-event-1", confirmation: "world-event-1", force: true,
          reason: "complete", requestId: "event-settle",
        },
      })).body).toMatchObject({ result: "settled" });
      expect((await test.request("/v1/admin/missing", { token })).response.status).toBe(404);
      expect((await test.request("/v1/admin/auth/logout", { method: "POST", token })).body)
        .toMatchObject({ loggedOut: true });

      expect(test.mocks.admin.moderate).toHaveBeenCalledOnce();
      expect(test.mocks.admin.compensate).toHaveBeenCalledOnce();
      expect(test.mocks.admin.governSect).toHaveBeenCalledWith(expect.objectContaining({
        target: "sect-1",
        action: "freeze",
        requestId: "sect-freeze",
      }));
      expect(test.mocks.content.enable).toHaveBeenCalledWith("pack one", "sha256:next");
      expect(test.mocks.content.disable).toHaveBeenCalledWith("pack one");
      expect(test.mocks.content.rollback).toHaveBeenCalledWith("pack one");
      expect(test.mocks.operationsCalendar.approve).toHaveBeenCalledOnce();
      expect(test.mocks.contentRelease.promote).toHaveBeenCalledWith(
        "rollout-1",
        "CANARY",
        user,
        "release operation",
        "rollout-promote",
      );
      expect(test.mocks.riskControl.applyCase).toHaveBeenCalledOnce();
      expect(test.mocks.seasons.switchSeason).toHaveBeenCalledWith(
        "season-next",
        expect.objectContaining({ requestId: "season-switch" }),
      );
      expect(test.mocks.seasons.compensateRollback).toHaveBeenCalledWith(
        "rollback-1",
        expect.objectContaining({ requestId: "season-compensate" }),
      );
      expect(test.mocks.database.transaction).toHaveBeenCalledTimes(2);
    } finally {
      await test.gateway.close();
    }
    await test.gateway.close();
  });

  it("拒绝越权、非法输入、过大请求并映射领域错误", async () => {
    const test = harness();
    await test.gateway.listen();
    const token = "admin-session-token";
    try {
      expect((await test.request("/v1/admin/auth/login", {
        method: "POST", rawBody: "not-json",
      })).response.status).toBe(400);
      expect((await test.request("/v1/admin/auth/login", {
        method: "POST", body: ["array"],
      })).response.status).toBe(400);
      expect((await test.request("/v1/admin/auth/login", {
        method: "POST", body: {},
      })).response.status).toBe(400);

      expect((await test.request("/v1/admin/moderation", {
        method: "POST", token,
        body: { target: "player", action: "ban", reason: "x" },
      })).response.status).toBe(400);
      expect((await test.request("/v1/admin/moderation", {
        method: "POST", token,
        body: { target: "player", confirmation: "player", action: "invalid", reason: "x" },
      })).body).toMatchObject({ error: "MODERATION_ACTION_INVALID" });
      expect((await test.request("/v1/admin/moderation", {
        method: "POST", token,
        body: { target: "player", confirmation: "player", action: "ban", minutes: 0, reason: "x" },
      })).body).toMatchObject({ error: "MODERATION_DURATION_INVALID" });
      expect((await test.request("/v1/admin/sects/governance", {
        method: "POST", token,
        body: {
          target: "sect-1", confirmation: "sect-1", action: "destroy", reason: "invalid",
        },
      })).body).toMatchObject({ error: "SECT_GOVERNANCE_ACTION_INVALID" });
      expect((await test.request("/v1/admin/compensations", {
        method: "POST", token,
        body: { target: "player", confirmation: "player", currency: "GOLD", amount: "1", reason: "x" },
      })).body).toMatchObject({ error: "CURRENCY_INVALID" });
      for (const amount of ["0", "-1", "1.5", "1".repeat(31)]) {
        expect((await test.request("/v1/admin/compensations", {
          method: "POST", token,
          body: { target: "player", confirmation: "player", currency: "MUNDANE", amount, reason: "x" },
        })).body).toMatchObject({ error: "COMPENSATION_AMOUNT_INVALID" });
      }

      test.mocks.adminAuth.requireRole.mockImplementationOnce(() => {
        throw new CommandError("denied", "ADMIN_PERMISSION_DENIED");
      });
      expect((await test.request("/v1/admin/reports", { token })).response.status).toBe(403);
      test.mocks.internal.bind.mockRejectedValueOnce(new CommandError("bound", "DISCORD_ALREADY_BOUND"));
      expect((await test.request("/v1/internal/discord/bind", {
        method: "POST", token: test.config.serviceToken,
        body: { discordUserId: "123", code: "CODE" },
      })).response.status).toBe(409);
      test.mocks.internal.bind.mockRejectedValueOnce(new CommandError("missing", "PLAYER_NOT_FOUND"));
      expect((await test.request("/v1/internal/discord/bind", {
        method: "POST", token: test.config.serviceToken,
        body: { discordUserId: "123", code: "CODE" },
      })).response.status).toBe(404);

      test.mocks.content.preflight.mockRejectedValueOnce(new ContentValidationError(["依赖缺失"]));
      const invalidPack = await test.request("/v1/admin/content/preflight", {
        method: "POST", token, body: { pack: { packId: "invalid" } },
      });
      expect(invalidPack.response.status).toBe(400);
      expect(invalidPack.body).toMatchObject({
        error: "CONTENT_VALIDATION_FAILED",
        message: expect.stringContaining("依赖缺失"),
      });

      test.config.serviceToken = "";
      expect((await test.request("/v1/internal/discord/bind", {
        method: "POST", token: "anything", body: {},
      })).response.status).toBe(503);
      test.config.serviceToken = "service-secret-token";

      test.mocks.admin.dashboard.mockRejectedValueOnce(new Error("database unavailable"));
      expect((await test.request("/v1/admin/dashboard", { token })).response.status).toBe(500);
      expect(test.mocks.logger.error).toHaveBeenCalled();

      test.config.maxBodyBytes = 8;
      expect((await test.request("/v1/admin/auth/login", {
        method: "POST", rawBody: JSON.stringify({ username: "long" }),
      })).response.status).toBe(413);
      test.config.maxBodyBytes = 4096;

      for (let attempt = 0; attempt < 8; attempt += 1) {
        await test.request("/v1/admin/auth/login", {
          method: "POST", body: { username: "root", password: "password" },
        });
      }
      expect((await test.request("/v1/admin/auth/login", {
        method: "POST", body: { username: "root", password: "password" },
      })).response.status).toBe(429);
    } finally {
      await test.gateway.close();
    }
  });

  it("统计正在处理的请求", async () => {
    const test = harness();
    let release!: (value: { online: number }) => void;
    test.mocks.admin.dashboard.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    await test.gateway.listen();
    try {
      const pending = fetch(`${test.base()}/v1/admin/dashboard`, {
        headers: { authorization: "Bearer admin-session-token" },
      });
      await vi.waitFor(() => expect(test.mocks.admin.dashboard).toHaveBeenCalledOnce());
      expect(test.gateway.connectionCount()).toBe(1);
      release({ online: 1 });
      expect((await pending).status).toBe(200);
      await vi.waitFor(() => expect(test.gateway.connectionCount()).toBe(0));
    } finally {
      await test.gateway.close();
    }
  });
});

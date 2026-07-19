import { randomUUID, timingSafeEqual } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AccessGateway } from "../../../application/ports/AccessGateway.js";
import type { ApiConfig } from "../../../bootstrap/config.js";
import type { AdminAuthService } from "../../../application/admin/AdminAuthService.js";
import type { AdminService } from "../../../application/admin/AdminService.js";
import type { ContentManager } from "../../../content/runtime/ContentManager.js";
import { ContentValidationError } from "../../../content/catalog/ContentValidationError.js";
import type { InternalGameService } from "../../../application/integrations/InternalGameService.js";
import type { EventService } from "../../../application/events/EventService.js";
import type { AppLogger } from "../../../infrastructure/logging/AppLogger.js";
import { CommandError } from "../../../command/CommandError.js";
import type { AdminUser } from "../../../infrastructure/database/models/V1Models.js";
import { CURRENCIES, type Currency } from "../../../infrastructure/database/models/WalletAccount.js";
import { RateLimiter } from "../shared/RateLimiter.js";
import type { Database } from "../../../infrastructure/database/Database.js";
import { ClientIpResolver } from "../shared/ClientIpResolver.js";
import type { OperationsCalendarService } from "../../../application/operations/OperationsCalendarService.js";
import type { ContentReleaseService } from "../../../application/operations/ContentReleaseService.js";
import type { RiskControlService } from "../../../application/operations/RiskControlService.js";
import type { SeasonService } from "../../../application/season/SeasonService.js";

type Json = Record<string, unknown>;

export class ApiGateway implements AccessGateway {
  readonly name = "api";
  private server: Server | undefined;
  private activeRequests = 0;
  private readonly loginLimits = new Map<string, RateLimiter>();
  private readonly clientIps: ClientIpResolver;

  constructor(
    private readonly config: ApiConfig,
    private readonly adminAuth: AdminAuthService,
    private readonly admin: AdminService,
    private readonly content: ContentManager,
    private readonly internal: InternalGameService,
    private readonly events: EventService,
    private readonly operationsCalendar: OperationsCalendarService,
    private readonly contentRelease: ContentReleaseService,
    private readonly riskControl: RiskControlService,
    private readonly seasons: SeasonService,
    private readonly database: Database,
    private readonly connectionCounts: () => Readonly<Record<string, number>>,
    private readonly logger: AppLogger,
  ) {
    this.clientIps = new ClientIpResolver(config.trustedProxies);
  }

  connectionCount(): number {
    return this.activeRequests;
  }

  async listen(): Promise<void> {
    if (!this.config.enabled) return;
    await this.adminAuth.initialize();
    const server = createServer((request, response) => {
      this.activeRequests += 1;
      void this.handle(request, response).finally(() => {
        this.activeRequests -= 1;
      });
    });
    this.server = server;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.config.port, this.config.host, () => {
        server.off("error", reject);
        resolve();
      });
    });
    this.logger.info("管理与内部 API 已启动。", {
      host: this.config.host,
      port: this.config.port,
    });
  }

  async close(): Promise<void> {
    const server = this.server;
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close(error => (error ? reject(error) : resolve()));
      });
    }
    this.server = undefined;
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const requestId = this.requestId(request);
    const startedAt = Date.now();
    let path = request.url ?? "/";
    try {
      this.securityHeaders(request, response);
      const url = this.requestUrl(request.url);
      path = url.pathname;
      if (request.method === "OPTIONS") {
        response.writeHead(204);
        response.end();
        return;
      }
      if (request.method === "GET" && url.pathname === "/livez") {
        this.json(response, 200, { status: "ok", requestId });
        return;
      }
      if (request.method === "POST" && url.pathname === "/v1/admin/auth/login") {
        const remoteIp = this.clientIps.resolve(
          request.socket.remoteAddress,
          request.headers["x-forwarded-for"],
        );
        const limiter = this.loginLimits.get(remoteIp) ?? new RateLimiter(8, 15 * 60_000);
        this.loginLimits.set(remoteIp, limiter);
        if (!limiter.tryConsume()) throw new CommandError("管理员登录尝试过于频繁。", "ADMIN_LOGIN_RATE_LIMITED");
        const body = await this.body(request);
        const session = await this.adminAuth.login(
          this.string(body.username),
          this.string(body.password),
          remoteIp,
        );
        this.json(response, 200, {
          token: session.token,
          expiresAt: session.expiresAt.toISOString(),
          user: { id: session.user.id, username: session.user.username, role: session.user.role },
          requestId,
        });
        return;
      }
      if (url.pathname.startsWith("/v1/internal/")) {
        this.requireService(request);
        await this.internalRoute(request, response, url, requestId);
        return;
      }
      if (url.pathname.startsWith("/v1/admin/")) {
        const token = this.bearer(request);
        const user = await this.adminAuth.authenticate(token);
        await this.adminRoute(request, response, url, requestId, user, token);
        return;
      }
      this.json(response, 404, { error: "not_found", requestId });
    } catch (error) {
      const code = error instanceof CommandError
        ? error.code
        : error instanceof ContentValidationError
          ? "CONTENT_VALIDATION_FAILED"
          : "INTERNAL_ERROR";
      const status = this.status(code);
      if (!(error instanceof CommandError) && !(error instanceof ContentValidationError)) {
        this.logger.error("API 请求失败。", error, { requestId, path });
      }
      this.json(response, status, {
        error: code,
        message: error instanceof CommandError || error instanceof ContentValidationError
          ? error.message
          : "服务暂时不可用。",
        requestId,
      });
    } finally {
      this.logger.info("API 请求完成。", {
        requestId,
        method: request.method ?? "UNKNOWN",
        path,
        durationMs: Date.now() - startedAt,
      });
    }
  }

  private async internalRoute(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
    requestId: string,
  ): Promise<void> {
    if (request.method !== "POST") {
      this.json(response, 405, { error: "method_not_allowed", requestId });
      return;
    }
    const body = await this.body(request);
    const externalRequestId = this.string(body.requestId, requestId);
    if (url.pathname === "/v1/internal/discord/bind") {
      this.json(response, 200, await this.internal.bind(
        this.string(body.discordUserId),
        this.string(body.code),
        externalRequestId,
      ));
      return;
    }
    if (url.pathname === "/v1/internal/discord/unbind") {
      this.json(response, 200, await this.internal.unbind(
        this.string(body.discordUserId),
        externalRequestId,
      ));
      return;
    }
    if (url.pathname === "/v1/internal/discord/command") {
      this.json(response, 200, await this.internal.command(
        this.string(body.discordUserId),
        this.string(body.command),
        externalRequestId,
      ) as unknown as Json);
      return;
    }
    this.json(response, 404, { error: "not_found", requestId });
  }

  private async adminRoute(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
    requestId: string,
    user: AdminUser,
    token: string,
  ): Promise<void> {
    if (request.method === "POST" && url.pathname === "/v1/admin/auth/logout") {
      await this.adminAuth.logout(token);
      this.json(response, 200, { loggedOut: true, requestId });
      return;
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/dashboard") {
      this.json(response, 200, await this.admin.dashboard(this.connectionCounts()));
      return;
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/accounts") {
      this.json(response, 200, { items: await this.admin.search(url.searchParams.get("query") ?? "") });
      return;
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/sects") {
      this.adminAuth.requireRole(user, "OPERATOR");
      this.json(response, 200, { items: await this.admin.sects() });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/sects/governance") {
      this.adminAuth.requireRole(user, "ADMIN");
      const body = await this.body(request);
      const target = this.string(body.target);
      this.confirm(body, target);
      const action = this.string(body.action);
      if (!["freeze", "unfreeze", "cancel_queue"].includes(action)) {
        throw new CommandError("宗门治理动作无效。", "SECT_GOVERNANCE_ACTION_INVALID");
      }
      await this.admin.governSect({
        operator: user,
        target,
        action: action as "freeze" | "unfreeze" | "cancel_queue",
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { updated: true, requestId });
      return;
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/reports") {
      this.adminAuth.requireRole(user, "MODERATOR");
      this.json(response, 200, { items: (await this.admin.reports()).map(item => item.toJSON()) });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/reports/resolve") {
      this.adminAuth.requireRole(user, "MODERATOR");
      const body = await this.body(request);
      await this.admin.resolveReport({
        operator: user,
        reportId: this.string(body.reportId),
        resolution: this.string(body.resolution),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { resolved: true, requestId });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/moderation") {
      this.adminAuth.requireRole(user, "MODERATOR");
      const body = await this.body(request);
      const target = this.string(body.target);
      this.confirm(body, target);
      const action = this.string(body.action);
      if (!["ban", "unban", "mute", "unmute"].includes(action)) {
        throw new CommandError("管理动作无效。", "MODERATION_ACTION_INVALID");
      }
      const minutes = body.minutes === undefined ? undefined : Number(body.minutes);
      if (minutes !== undefined && (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 525_600)) {
        throw new CommandError("管理时长必须是 1 到 525600 分钟的整数。", "MODERATION_DURATION_INVALID");
      }
      await this.admin.moderate({
        operator: user,
        target,
        action: action as "ban" | "unban" | "mute" | "unmute",
        minutes,
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { updated: true, requestId });
      return;
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/economy") {
      this.adminAuth.requireRole(user, "OPERATOR");
      this.json(response, 200, await this.admin.economy(url.searchParams.get("character") ?? undefined));
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/compensations") {
      this.adminAuth.requireRole(user, "ADMIN");
      const body = await this.body(request);
      const target = this.string(body.target);
      this.confirm(body, target);
      const currency = this.string(body.currency) as Currency;
      if (!CURRENCIES.includes(currency)) throw new CommandError("货币类型无效。", "CURRENCY_INVALID");
      const amountText = this.string(body.amount);
      if (!/^\d{1,30}$/u.test(amountText)) {
        throw new CommandError("补偿金额必须为正整数。", "COMPENSATION_AMOUNT_INVALID");
      }
      const amount = BigInt(amountText);
      if (amount < 1n) throw new CommandError("补偿金额必须为正整数。", "COMPENSATION_AMOUNT_INVALID");
      await this.admin.compensate({
        operator: user,
        target,
        currency,
        amount,
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { compensated: true, requestId });
      return;
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/audit") {
      this.adminAuth.requireRole(user, "OPERATOR");
      const [adminAudit, commandAudit] = await Promise.all([
        this.admin.adminAudit(),
        this.admin.commandAudit(),
      ]);
      this.json(response, 200, {
        admin: adminAudit.map(item => item.toJSON()),
        commands: commandAudit.map(item => item.toJSON()),
      });
      return;
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/seasons") {
      this.adminAuth.requireRole(user, "OPERATOR");
      this.json(response, 200, await this.seasons.adminOverview());
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/seasons/switch") {
      this.adminAuth.requireRole(user, "ADMIN");
      const body = await this.body(request);
      const targetSeasonId = this.string(body.targetSeasonId);
      this.confirm(body, targetSeasonId);
      const operation = await this.seasons.switchSeason(targetSeasonId, {
        operator: user,
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { operation: operation.toJSON(), requestId });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/seasons/settle") {
      this.adminAuth.requireRole(user, "ADMIN");
      const body = await this.body(request);
      const current = await this.seasons.currentSeason();
      this.confirm(body, current.id);
      const operation = await this.seasons.settleCurrent({
        operator: user,
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { operation: operation.toJSON(), requestId });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/seasons/rollback") {
      this.adminAuth.requireRole(user, "ADMIN");
      const body = await this.body(request);
      const current = await this.seasons.currentSeason();
      this.confirm(body, current.id);
      const operation = await this.seasons.rollback({
        operator: user,
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { operation: operation.toJSON(), requestId });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/seasons/compensate") {
      this.adminAuth.requireRole(user, "ADMIN");
      const body = await this.body(request);
      const rollbackId = this.string(body.rollbackId);
      this.confirm(body, rollbackId);
      const operation = await this.seasons.compensateRollback(rollbackId, {
        operator: user,
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { operation: operation.toJSON(), requestId });
      return;
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/content/packs") {
      this.adminAuth.requireRole(user, "OPERATOR");
      this.json(response, 200, { items: await this.content.list() });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/content/preflight") {
      this.adminAuth.requireRole(user, "OPERATOR");
      const body = await this.body(request);
      this.json(response, 200, await this.content.preflight(body.pack) as unknown as Json);
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/content/upload") {
      this.adminAuth.requireRole(user, "ADMIN");
      const body = await this.body(request);
      const status = await this.content.upload(body.pack, user.id);
      await this.admin.record({
        operator: user,
        action: "CONTENT_UPLOAD",
        targetType: "CONTENT_PACK",
        targetId: status.packId,
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
        metadata: { version: status.version, checksum: status.checksum },
      });
      this.json(response, 200, status as unknown as Json);
      return;
    }
    const contentAction = url.pathname.match(/^\/v1\/admin\/content\/packs\/([^/]+)\/(enable|disable|rollback)$/u);
    if (request.method === "POST" && contentAction) {
      this.adminAuth.requireRole(user, "ADMIN");
      const packId = decodeURIComponent(contentAction[1]!);
      const action = contentAction[2]!;
      const body = await this.body(request);
      this.confirm(body, packId);
      if (action === "enable") await this.content.enable(packId, typeof body.checksum === "string" ? body.checksum : undefined);
      if (action === "disable") await this.content.disable(packId);
      if (action === "rollback") await this.content.rollback(packId);
      await this.admin.record({
        operator: user,
        action: `CONTENT_${action.toUpperCase()}`,
        targetType: "CONTENT_PACK",
        targetId: packId,
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { updated: true, requestId });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/content/reload") {
      this.adminAuth.requireRole(user, "ADMIN");
      const body = await this.body(request);
      await this.content.reload();
      await this.admin.record({
        operator: user,
        action: "CONTENT_RELOAD",
        targetType: "CONTENT_CATALOG",
        targetId: "current",
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { reloaded: true, requestId });
      return;
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/operations/calendar") {
      this.adminAuth.requireRole(user, "OPERATOR");
      this.json(response, 200, { items: await this.operationsCalendar.list(), requestId });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/operations/calendar/events") {
      this.adminAuth.requireRole(user, "OPERATOR");
      const body = await this.body(request);
      const target = this.record(body.target);
      const dependencies = Array.isArray(body.contentDependencies)
        ? body.contentDependencies.map(value => {
            const item = this.record(value);
            return {
              packId: this.string(item.packId),
              ...(typeof item.checksum === "string" ? { checksum: item.checksum.trim() } : {}),
            };
          })
        : [];
      const event = await this.operationsCalendar.create({
        operator: user,
        definitionId: this.string(body.definitionId),
        startsAt: new Date(this.string(body.startsAt)),
        endsAt: new Date(this.string(body.endsAt)),
        timeZone: this.string(body.timeZone),
        target: {
          type: this.string(target.type) as "SERVERS" | "PLAYER_GROUPS",
          serverIds: this.strings(target.serverIds),
          groupIds: this.strings(target.groupIds, []),
        },
        contentDependencies: dependencies,
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { event: event.toJSON(), requestId });
      return;
    }
    const calendarAction = url.pathname.match(
      /^\/v1\/admin\/operations\/calendar\/events\/([^/]+)\/(submit|approve|cancel)$/u,
    );
    if (request.method === "POST" && calendarAction) {
      const eventId = decodeURIComponent(calendarAction[1]!);
      const action = calendarAction[2]!;
      const body = await this.body(request);
      if (action === "submit") {
        this.adminAuth.requireRole(user, "OPERATOR");
        await this.operationsCalendar.submit(eventId, user, this.string(body.requestId, requestId));
      } else {
        this.adminAuth.requireRole(user, "ADMIN");
        this.confirm(body, eventId);
        if (action === "approve") {
          await this.operationsCalendar.approve(
            eventId,
            user,
            this.string(body.reason),
            this.string(body.requestId, requestId),
          );
        } else {
          await this.operationsCalendar.cancel(
            eventId,
            user,
            this.string(body.reason),
            this.string(body.requestId, requestId),
          );
        }
      }
      this.json(response, 200, { updated: true, requestId });
      return;
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/operations/rollouts") {
      this.adminAuth.requireRole(user, "OPERATOR");
      this.json(response, 200, { items: await this.contentRelease.list(), requestId });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/operations/rollouts") {
      this.adminAuth.requireRole(user, "OPERATOR");
      const body = await this.body(request);
      const rollout = await this.contentRelease.create({
        operator: user,
        packId: this.string(body.packId),
        checksum: this.string(body.checksum),
        serverIds: this.strings(body.serverIds),
        testAccountIds: this.strings(body.testAccountIds, []),
        percentageBps: this.integer(body.percentageBps, 0, 10_000),
        stagingDatabase: typeof body.stagingDatabase === "string" ? body.stagingDatabase.trim() : undefined,
        rollbackStrategy: this.string(body.rollbackStrategy) as
          | "QUARANTINE_NEW_STATE"
          | "RETAIN_COMPATIBLE_STATE"
          | "COMPENSATE_LEDGER_ONLY",
        errorThresholdBps: this.integer(body.errorThresholdBps, 1, 10_000),
        minimumSampleSize: this.integer(body.minimumSampleSize, 10, 1_000_000),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { rollout: rollout.toJSON(), requestId });
      return;
    }
    const assignment = url.pathname.match(/^\/v1\/admin\/operations\/rollouts\/([^/]+)\/assignment$/u);
    if (request.method === "GET" && assignment) {
      this.adminAuth.requireRole(user, "OPERATOR");
      this.json(response, 200, await this.contentRelease.assignment(
        decodeURIComponent(assignment[1]!),
        this.string(url.searchParams.get("accountId")),
      ));
      return;
    }
    const rolloutAction = url.pathname.match(
      /^\/v1\/admin\/operations\/rollouts\/([^/]+)\/(dry-run|submit|approve|promote|rollback|disable)$/u,
    );
    if (request.method === "POST" && rolloutAction) {
      const rolloutId = decodeURIComponent(rolloutAction[1]!);
      const action = rolloutAction[2]!;
      const body = await this.body(request);
      if (action === "dry-run") {
        this.adminAuth.requireRole(user, "OPERATOR");
        this.json(response, 200, await this.contentRelease.dryRun(
          rolloutId,
          user,
          this.string(body.requestId, requestId),
        ) as unknown as Json);
        return;
      }
      if (action === "submit") {
        this.adminAuth.requireRole(user, "OPERATOR");
        await this.contentRelease.submit(rolloutId, user, this.string(body.requestId, requestId));
      } else {
        this.adminAuth.requireRole(user, "ADMIN");
        this.confirm(body, rolloutId);
        const reason = this.string(body.reason);
        const actionRequestId = this.string(body.requestId, requestId);
        if (action === "approve") {
          await this.contentRelease.approve(rolloutId, user, reason, actionRequestId);
        }
        if (action === "promote") {
          const targetStage = this.string(body.targetStage);
          if (targetStage !== "CANARY" && targetStage !== "LIVE") {
            throw new CommandError("发布目标阶段无效。", "ROLLOUT_STAGE_INVALID");
          }
          await this.contentRelease.promote(rolloutId, targetStage, user, reason, actionRequestId);
        }
        if (action === "rollback") {
          await this.contentRelease.rollback(rolloutId, user, reason, actionRequestId);
        }
        if (action === "disable") {
          await this.contentRelease.disable(rolloutId, user, reason, actionRequestId);
        }
      }
      this.json(response, 200, { updated: true, requestId });
      return;
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/risk/dashboard") {
      this.adminAuth.requireRole(user, "OPERATOR");
      const days = Number(url.searchParams.get("days") ?? 14);
      this.json(response, 200, await this.riskControl.dashboard(days));
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/risk/scan") {
      this.adminAuth.requireRole(user, "OPERATOR");
      const body = await this.body(request);
      this.json(response, 200, {
        ...await this.riskControl.scan(user, this.string(body.requestId, requestId)),
        requestId,
      });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/risk/cases") {
      this.adminAuth.requireRole(user, "MODERATOR");
      const body = await this.body(request);
      const target = this.string(body.target);
      this.confirm(body, target);
      const governance = await this.riskControl.applyCase({
        operator: user,
        target,
        riskSignalId: typeof body.riskSignalId === "string" ? body.riskSignalId.trim() : undefined,
        action: this.string(body.action) as "WARNING" | "MUTE" | "TEMP_BAN",
        ruleId: this.string(body.ruleId),
        durationMinutes: body.durationMinutes === undefined
          ? 0
          : this.integer(body.durationMinutes, 0, 43_200),
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { governance: governance.toJSON(), requestId });
      return;
    }
    const appealAction = url.pathname.match(/^\/v1\/admin\/risk\/appeals\/([^/]+)\/resolve$/u);
    if (request.method === "POST" && appealAction) {
      this.adminAuth.requireRole(user, "MODERATOR");
      const appealId = decodeURIComponent(appealAction[1]!);
      const body = await this.body(request);
      this.confirm(body, appealId);
      const decision = this.string(body.decision);
      if (decision !== "UPHOLD" && decision !== "REVOKE") {
        throw new CommandError("申诉处理动作无效。", "APPEAL_DECISION_INVALID");
      }
      await this.riskControl.resolveAppeal({
        operator: user,
        appealId,
        decision,
        resolution: this.string(body.resolution),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { resolved: true, requestId });
      return;
    }
    const revokeCase = url.pathname.match(/^\/v1\/admin\/risk\/cases\/([^/]+)\/revoke$/u);
    if (request.method === "POST" && revokeCase) {
      this.adminAuth.requireRole(user, "MODERATOR");
      const caseId = decodeURIComponent(revokeCase[1]!);
      const body = await this.body(request);
      this.confirm(body, caseId);
      await this.riskControl.revokeCase(
        caseId,
        user,
        this.string(body.reason),
        this.string(body.requestId, requestId),
      );
      this.json(response, 200, { revoked: true, requestId });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/world-events/start") {
      this.adminAuth.requireRole(user, "OPERATOR");
      const body = await this.body(request);
      const definition = this.string(body.definitionId);
      const instance = await this.database.transaction(transaction =>
        this.events.startWorld(definition, transaction),
      );
      await this.admin.record({
        operator: user,
        action: "WORLD_EVENT_START",
        targetType: "WORLD_EVENT",
        targetId: instance.id,
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
        metadata: { definitionId: definition },
      });
      this.json(response, 200, { instance: instance.toJSON(), requestId });
      return;
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/world-events/settle") {
      this.adminAuth.requireRole(user, "ADMIN");
      const body = await this.body(request);
      const instanceId = this.string(body.instanceId);
      this.confirm(body, instanceId);
      const result = await this.database.transaction(transaction =>
        this.events.settleWorld(instanceId, Boolean(body.force), transaction),
      );
      await this.admin.record({
        operator: user,
        action: "WORLD_EVENT_SETTLE",
        targetType: "WORLD_EVENT",
        targetId: instanceId,
        reason: this.string(body.reason),
        requestId: this.string(body.requestId, requestId),
      });
      this.json(response, 200, { result, requestId });
      return;
    }
    this.json(response, 404, { error: "not_found", requestId });
  }

  private async body(request: IncomingMessage): Promise<Json> {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > this.config.maxBodyBytes) {
        throw new CommandError("请求体超过长度限制。", "REQUEST_BODY_TOO_LARGE");
      }
      chunks.push(buffer);
    }
    if (!chunks.length) return {};
    try {
      const value = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("object required");
      return value as Json;
    } catch {
      throw new CommandError("请求体必须是 JSON 对象。", "INVALID_JSON");
    }
  }

  private securityHeaders(request: IncomingMessage, response: ServerResponse): void {
    const origin = request.headers.origin;
    if (origin && this.config.allowedOrigins.length && !this.config.allowedOrigins.includes(origin)) {
      throw new CommandError("Origin 不在允许列表中。", "ORIGIN_DENIED");
    }
    if (origin && this.config.allowedOrigins.includes(origin)) {
      response.setHeader("access-control-allow-origin", origin);
      response.setHeader("vary", "Origin");
    }
    response.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
    response.setHeader("access-control-allow-headers", "authorization,content-type,x-request-id");
    response.setHeader("cache-control", "no-store");
    response.setHeader("content-security-policy", "default-src 'none'; frame-ancestors 'none'");
    response.setHeader("permissions-policy", "camera=(), microphone=(), geolocation=()");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("cross-origin-opener-policy", "same-origin");
    response.setHeader("cross-origin-resource-policy", "same-origin");
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("x-frame-options", "DENY");
    response.setHeader("x-permitted-cross-domain-policies", "none");
  }

  private requireService(request: IncomingMessage): void {
    if (!this.config.serviceToken) throw new CommandError("内部 API 尚未配置服务凭据。", "SERVICE_TOKEN_NOT_CONFIGURED");
    const supplied = this.bearer(request);
    const expected = Buffer.from(this.config.serviceToken);
    const actual = Buffer.from(supplied);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new CommandError("服务凭据无效。", "SERVICE_TOKEN_INVALID");
    }
  }

  private bearer(request: IncomingMessage): string {
    const header = request.headers.authorization ?? "";
    if (!header.startsWith("Bearer ")) throw new CommandError("缺少 Bearer 凭据。", "AUTHORIZATION_REQUIRED");
    return header.slice(7);
  }

  private confirm(body: Json, expected: string): void {
    if (body.confirmation !== expected) {
      throw new CommandError(`高危操作需要 confirmation 精确填写：${expected}`, "CONFIRMATION_REQUIRED");
    }
  }

  private string(value: unknown, fallback?: string): string {
    if (value === undefined && fallback !== undefined) return fallback;
    if (typeof value !== "string" || !value.trim()) throw new CommandError("请求字段缺失或格式错误。", "INVALID_INPUT");
    return value.trim();
  }

  private record(value: unknown): Json {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new CommandError("请求字段必须是 JSON 对象。", "INVALID_INPUT");
    }
    return value as Json;
  }

  private strings(value: unknown, fallback?: string[]): string[] {
    if (value === undefined && fallback) return fallback;
    if (!Array.isArray(value) || value.some(item => typeof item !== "string" || !item.trim())) {
      throw new CommandError("请求字段必须是非空字符串数组。", "INVALID_INPUT");
    }
    return value.map(item => (item as string).trim());
  }

  private integer(value: unknown, minimum: number, maximum: number): number {
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
      throw new CommandError(`请求字段必须是 ${minimum} 到 ${maximum} 的整数。`, "INVALID_INPUT");
    }
    return parsed;
  }

  private requestId(request: IncomingMessage): string {
    const supplied = request.headers["x-request-id"];
    return typeof supplied === "string" && /^[A-Za-z0-9:_-]{8,64}$/u.test(supplied)
      ? supplied
      : randomUUID();
  }

  private requestUrl(target: string | undefined): URL {
    try {
      return new URL(target ?? "/", "http://localhost");
    } catch {
      throw new CommandError("请求目标格式无效。", "INVALID_REQUEST_TARGET");
    }
  }

  private status(code: string): number {
    if (code === "SERVICE_TOKEN_NOT_CONFIGURED") return 503;
    if (code.includes("CREDENTIAL") || code.includes("SESSION_INVALID") || code.includes("SERVICE_TOKEN_INVALID") || code === "AUTHORIZATION_REQUIRED") return 401;
    if (code.includes("PERMISSION") || code === "ORIGIN_DENIED") return 403;
    if (code.includes("NOT_FOUND") || code.endsWith("_MISSING")) return 404;
    if (code.includes("RATE_LIMIT")) return 429;
    if (code.includes("CONFLICT") || code.includes("BOUND")) return 409;
    if (code === "REQUEST_BODY_TOO_LARGE") return 413;
    if (code === "INTERNAL_ERROR") return 500;
    return 400;
  }

  private json(response: ServerResponse, status: number, body: Json): void {
    if (response.headersSent) return;
    response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(body));
  }
}

import { createServer, type Server, type ServerResponse } from "node:http";
import type { OperationsConfig } from "../../../bootstrap/config.js";
import type { AppLogger } from "../../../infrastructure/logging/AppLogger.js";

export interface OperationsState {
  isReady(): boolean;
  databaseReady(): Promise<boolean>;
  connectionCounts(): Readonly<Record<string, number>>;
  commandMetrics(): readonly string[];
  operationalMetrics(): Promise<readonly string[]>;
}

/** 仅暴露协议无关的健康与 Prometheus 文本指标，不承载游戏业务。 */
export class OperationsGateway {
  private server: Server | undefined;

  constructor(
    private readonly config: OperationsConfig,
    private readonly state: OperationsState,
    private readonly logger: AppLogger,
  ) {}

  async listen(): Promise<void> {
    this.server = createServer((request, response) => {
      void this.handle(request.url ?? "/", response).catch(error => {
        this.logger.error("运维端点请求失败。", error, { path: request.url ?? "/" });
        if (!response.headersSent) this.json(response, 503, { error: "operations_unavailable" });
        else response.end();
      });
    });
    await new Promise<void>((resolve, reject) => {
      const server = this.server!;
      server.once("error", reject);
      server.listen(this.config.port, this.config.host, () => {
        server.off("error", reject);
        resolve();
      });
    });
    this.logger.info("运维健康服务已启动。", {
      host: this.config.host,
      port: this.config.port,
    });
  }

  async close(): Promise<void> {
    if (!this.server) return;
    const server = this.server;
    if (!server.listening) {
      this.server = undefined;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    this.server = undefined;
  }

  private async handle(path: string, response: ServerResponse): Promise<void> {
    if (path === "/livez") {
      this.json(response, 200, { status: "ok" });
      return;
    }
    const databaseReady = await this.state.databaseReady();
    const ready = this.state.isReady() && databaseReady;
    if (path === "/readyz") {
      this.json(response, ready ? 200 : 503, {
        status: ready ? "ready" : "not_ready",
        database: databaseReady ? "up" : "down",
      });
      return;
    }
    if (path === "/metrics") {
      const memory = process.memoryUsage();
      const version = process.env.APP_VERSION ?? "1.6.0";
      const counts = this.state.connectionCounts();
      const totalConnections = Object.values(counts).reduce(
        (total, count) => total + count,
        0,
      );
      const gatewayMetrics = Object.entries(counts).map(
        ([gateway, count]) =>
          `mud_gateway_connections{gateway="${this.metricLabel(gateway)}"} ${count}`,
      );
      const operationalMetrics = await this.state.operationalMetrics();
      const metrics = [
        "# HELP mud_app_info Application build information.",
        "# TYPE mud_app_info gauge",
        `mud_app_info{version="${this.metricLabel(version)}"} 1`,
        "# HELP mud_ready Whether the application is ready to serve traffic.",
        "# TYPE mud_ready gauge",
        `mud_ready ${ready ? 1 : 0}`,
        "# HELP mud_connections Current accepted connections across all gateways.",
        "# TYPE mud_connections gauge",
        `mud_connections ${totalConnections}`,
        "# HELP mud_gateway_connections Current accepted connections by gateway.",
        "# TYPE mud_gateway_connections gauge",
        ...gatewayMetrics,
        "# HELP process_uptime_seconds Process uptime in seconds.",
        "# TYPE process_uptime_seconds gauge",
        `process_uptime_seconds ${process.uptime().toFixed(3)}`,
        "# HELP process_resident_memory_bytes Resident memory size in bytes.",
        "# TYPE process_resident_memory_bytes gauge",
        `process_resident_memory_bytes ${memory.rss}`,
        ...this.state.commandMetrics(),
        ...operationalMetrics,
        "",
      ].join("\n");
      response.writeHead(200, { "content-type": "text/plain; version=0.0.4" });
      response.end(metrics);
      return;
    }
    this.json(response, 404, { error: "not_found" });
  }

  private metricLabel(value: string): string {
    return value.replace(/["\\\n]/gu, "_");
  }

  private json(
    response: ServerResponse,
    status: number,
    body: Record<string, string>,
  ): void {
    response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(body));
  }
}

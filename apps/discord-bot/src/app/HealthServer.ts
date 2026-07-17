import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface HealthServerPort {
  listen(): Promise<void>;
  close(): Promise<void>;
  setReady(ready: boolean): void;
}

export class HealthServer implements HealthServerPort {
  private server: Server | undefined;
  private ready = false;

  constructor(private readonly host: string, private readonly port: number) {}

  setReady(ready: boolean): void {
    this.ready = ready;
  }

  address(): AddressInfo | null {
    const address = this.server?.address();
    return address && typeof address !== "string" ? address : null;
  }

  async listen(): Promise<void> {
    if (this.server?.listening) return;
    const server = createServer((request, response) => {
      response.setHeader("content-type", "application/json; charset=utf-8");
      response.setHeader("cache-control", "no-store");
      response.setHeader("x-content-type-options", "nosniff");
      if (request.method === "GET" && request.url === "/livez") {
        response.writeHead(200).end(JSON.stringify({ status: "ok" }));
        return;
      }
      if (request.method === "GET" && request.url === "/readyz") {
        response.writeHead(this.ready ? 200 : 503).end(JSON.stringify({ status: this.ready ? "ready" : "not_ready" }));
        return;
      }
      response.writeHead(404).end(JSON.stringify({ error: "not_found" }));
    });
    this.server = server;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.port, this.host, () => {
        server.off("error", reject);
        resolve();
      });
    });
  }

  async close(): Promise<void> {
    const server = this.server;
    this.server = undefined;
    this.ready = false;
    if (!server?.listening) return;
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  }
}

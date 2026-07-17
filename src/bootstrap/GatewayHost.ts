import type { AccessGateway } from "../application/ports/AccessGateway.js";

/** 统一管理接入适配器；新增接入方式时只需注册新的 AccessGateway。 */
export class GatewayHost {
  private readonly started: AccessGateway[] = [];

  constructor(private readonly gateways: readonly AccessGateway[]) {}

  async listen(): Promise<void> {
    try {
      for (const gateway of this.gateways) {
        await gateway.listen();
        this.started.push(gateway);
      }
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  async close(): Promise<void> {
    const gateways = this.started.splice(0).reverse();
    const results = await Promise.allSettled(
      gateways.map((gateway) => gateway.close()),
    );
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (failed) {
      throw failed.reason;
    }
  }

  connectionCounts(): Readonly<Record<string, number>> {
    return Object.fromEntries(
      this.gateways.map((gateway) => [gateway.name, gateway.connectionCount()]),
    );
  }
}

export type AdmissionResult =
  | { accepted: true }
  | { accepted: false; reason: "GLOBAL_LIMIT" | "IP_LIMIT" };

/** 协议无关的连接准入计数器，可供 WebSocket 和未来接入适配器复用。 */
export class ConnectionAdmission {
  private total = 0;
  private readonly perIp = new Map<string, number>();

  constructor(
    private readonly maxConnections: number,
    private readonly maxConnectionsPerIp: number,
  ) {}

  acquire(ip: string): AdmissionResult {
    if (this.total >= this.maxConnections) {
      return { accepted: false, reason: "GLOBAL_LIMIT" };
    }
    const current = this.perIp.get(ip) ?? 0;
    if (current >= this.maxConnectionsPerIp) {
      return { accepted: false, reason: "IP_LIMIT" };
    }
    this.total += 1;
    this.perIp.set(ip, current + 1);
    return { accepted: true };
  }

  release(ip: string): void {
    const current = this.perIp.get(ip) ?? 0;
    if (current < 1) return;
    this.total -= 1;
    if (current === 1) this.perIp.delete(ip);
    else this.perIp.set(ip, current - 1);
  }

  count(): number {
    return this.total;
  }
}

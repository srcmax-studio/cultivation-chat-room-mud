import type { SecurityConfig } from "../bootstrap/config.js";

export class AuthenticationThrottle {
  private readonly attempts = new Map<string, number[]>();

  constructor(private readonly config: SecurityConfig) {}

  tryAuthentication(remoteIp: string, username: string, now = Date.now()): boolean {
    const keys = [
      `auth:ip:${remoteIp}`,
      `auth:account:${username.trim().toLocaleLowerCase("en-US")}`,
    ];
    return this.consume(
      keys,
      this.config.authenticationAttemptsPerWindow,
      this.config.authenticationWindowMs,
      now,
    );
  }

  tryRegistration(remoteIp: string, now = Date.now()): boolean {
    return this.consume(
      [`register:ip:${remoteIp}`],
      this.config.registrationsPerIpPerDay,
      24 * 60 * 60 * 1000,
      now,
    );
  }

  private consume(
    keys: string[],
    limit: number,
    windowMs: number,
    now: number,
  ): boolean {
    const start = now - windowMs;
    const active = keys.map(key => ({
      key,
      timestamps: (this.attempts.get(key) ?? []).filter(value => value > start),
    }));
    if (active.some(entry => entry.timestamps.length >= limit)) return false;
    for (const entry of active) {
      entry.timestamps.push(now);
      this.attempts.set(entry.key, entry.timestamps);
    }
    return true;
  }
}

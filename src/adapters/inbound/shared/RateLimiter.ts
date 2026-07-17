export class RateLimiter {
  private timestamps: number[] = [];

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  tryConsume(now = Date.now()): boolean {
    const windowStart = now - this.windowMs;
    this.timestamps = this.timestamps.filter(
      (timestamp) => timestamp > windowStart,
    );
    if (this.timestamps.length >= this.limit) {
      return false;
    }
    this.timestamps.push(now);
    return true;
  }
}

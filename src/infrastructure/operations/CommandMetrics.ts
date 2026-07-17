const DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5] as const;

function label(value: string): string {
  return value.replace(/["\\\n]/gu, "_");
}

export class CommandMetrics {
  private readonly totals = new Map<string, number>();
  private readonly bucketCounts = new Map<number, number>(DURATION_BUCKETS.map(bucket => [bucket, 0]));
  private durationCount = 0;
  private durationSeconds = 0;
  private errors = 0;

  observe(command: string, status: string, durationMs: number): void {
    const key = `${label(command)}\u0000${label(status)}`;
    this.totals.set(key, (this.totals.get(key) ?? 0) + 1);
    const seconds = Math.max(0, durationMs) / 1_000;
    this.durationCount += 1;
    this.durationSeconds += seconds;
    if (status === "ERROR") this.errors += 1;
    for (const bucket of DURATION_BUCKETS) {
      if (seconds <= bucket) this.bucketCounts.set(bucket, (this.bucketCounts.get(bucket) ?? 0) + 1);
    }
  }

  prometheusLines(): string[] {
    return [
      "# HELP mud_commands_total Completed game commands by command and status.",
      "# TYPE mud_commands_total counter",
      ...[...this.totals.entries()]
        .sort(([left], [right]) => left.localeCompare(right, "en"))
        .map(([key, count]) => {
          const [command, status] = key.split("\u0000");
          return `mud_commands_total{command="${command}",status="${status}"} ${count}`;
        }),
      "# HELP mud_command_errors_total Commands that failed because of an internal error.",
      "# TYPE mud_command_errors_total counter",
      `mud_command_errors_total ${this.errors}`,
      "# HELP mud_command_duration_seconds Game command execution duration.",
      "# TYPE mud_command_duration_seconds histogram",
      ...DURATION_BUCKETS.map(bucket =>
        `mud_command_duration_seconds_bucket{le="${bucket}"} ${this.bucketCounts.get(bucket) ?? 0}`,
      ),
      `mud_command_duration_seconds_bucket{le="+Inf"} ${this.durationCount}`,
      `mud_command_duration_seconds_sum ${this.durationSeconds.toFixed(6)}`,
      `mud_command_duration_seconds_count ${this.durationCount}`,
    ];
  }
}

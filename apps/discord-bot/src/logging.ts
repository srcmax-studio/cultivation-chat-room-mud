export interface BotLogger {
  info(event: string, context?: Record<string, unknown>): void;
  warn(event: string, context?: Record<string, unknown>): void;
  error(event: string, error: unknown, context?: Record<string, unknown>): void;
}

function serialize(level: string, event: string, context: Record<string, unknown> = {}): string {
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    service: "cultivation-discord-bot",
    event,
    ...context,
  });
}

export class JsonBotLogger implements BotLogger {
  info(event: string, context?: Record<string, unknown>): void {
    console.log(serialize("info", event, context));
  }

  warn(event: string, context?: Record<string, unknown>): void {
    console.warn(serialize("warn", event, context));
  }

  error(event: string, error: unknown, context?: Record<string, unknown>): void {
    console.error(serialize("error", event, {
      ...context,
      error: error instanceof Error ? error.message : String(error),
    }));
  }
}

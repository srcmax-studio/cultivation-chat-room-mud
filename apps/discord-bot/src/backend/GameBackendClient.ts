import type { DiscordBotConfig } from "../config.js";

export interface BackendCommandResult {
  type: "success" | "error" | "info" | "scene";
  title?: string;
  lines: string[];
  prompt?: string;
  disconnect?: boolean;
}

export interface BackendCommandResponse {
  result: BackendCommandResult | null;
  messages: string[];
  character: { id: string; publicId: string; name: string };
}

export interface GameBackend {
  bind(discordUserId: string, code: string, requestId: string): Promise<{ bound: boolean; characterId: string }>;
  unbind(discordUserId: string, requestId: string): Promise<{ unbound: boolean }>;
  command(discordUserId: string, command: string, requestId: string): Promise<BackendCommandResponse>;
}

export class BackendError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "BackendError";
  }
}

type Fetch = typeof fetch;
type Sleep = (milliseconds: number) => Promise<void>;

const RETRYABLE_STATUS = new Set([429, 502, 503, 504]);
const MAX_RESPONSE_BYTES = 128 * 1024;

export class GameBackendClient implements GameBackend {
  constructor(
    private readonly config: Pick<DiscordBotConfig,
      "internalApiUrl" | "serviceToken" | "requestTimeoutMs" | "requestRetries">,
    private readonly fetchImpl: Fetch = fetch,
    private readonly sleep: Sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)),
  ) {}

  bind(discordUserId: string, code: string, requestId: string): Promise<{ bound: boolean; characterId: string }> {
    return this.post("/v1/internal/discord/bind", { discordUserId, code, requestId }, requestId);
  }

  unbind(discordUserId: string, requestId: string): Promise<{ unbound: boolean }> {
    return this.post("/v1/internal/discord/unbind", { discordUserId, requestId }, requestId);
  }

  command(discordUserId: string, command: string, requestId: string): Promise<BackendCommandResponse> {
    return this.post("/v1/internal/discord/command", { discordUserId, command, requestId }, requestId);
  }

  private async post<T>(path: string, body: Record<string, string>, requestId: string): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        const response = await this.request(path, body, requestId);
        if (response.ok) return await this.read<T>(response);

        const problem = await this.problem(response);
        const retryable = RETRYABLE_STATUS.has(response.status);
        if (!retryable || attempt >= this.config.requestRetries) {
          throw new BackendError(problem.code, problem.message, response.status, retryable);
        }
        await this.sleep(this.retryDelay(response, attempt));
      } catch (error) {
        if (error instanceof BackendError) throw error;
        if (attempt >= this.config.requestRetries) {
          const timedOut = error instanceof Error && error.name === "AbortError";
          throw new BackendError(
            timedOut ? "BACKEND_TIMEOUT" : "BACKEND_UNAVAILABLE",
            timedOut ? "游戏服务响应超时，请稍后重试。" : "游戏服务暂时不可用，请稍后重试。",
            503,
            true,
          );
        }
        await this.sleep(Math.min(250 * 2 ** attempt, 2_000));
      }
    }
  }

  private async request(path: string, body: Record<string, string>, requestId: string): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.requestTimeoutMs);
    try {
      return await this.fetchImpl(`${this.config.internalApiUrl}${path}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.config.serviceToken}`,
          "content-type": "application/json",
          "x-request-id": requestId,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  private async read<T>(response: Response): Promise<T> {
    const text = await response.text();
    if (Buffer.byteLength(text) > MAX_RESPONSE_BYTES) {
      throw new BackendError("BACKEND_RESPONSE_TOO_LARGE", "游戏服务返回内容过长。", 502);
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new BackendError("BACKEND_RESPONSE_INVALID", "游戏服务返回了无效响应。", 502);
    }
  }

  private async problem(response: Response): Promise<{ code: string; message: string }> {
    try {
      const value = await this.read<{ error?: unknown; message?: unknown }>(response);
      return {
        code: typeof value.error === "string" ? value.error : "BACKEND_ERROR",
        message: typeof value.message === "string" ? value.message : "游戏操作失败。",
      };
    } catch (error) {
      if (error instanceof BackendError && error.code === "BACKEND_RESPONSE_TOO_LARGE") throw error;
      return { code: "BACKEND_ERROR", message: "游戏操作失败。" };
    }
  }

  private retryDelay(response: Response, attempt: number): number {
    const raw = response.headers.get("retry-after");
    if (raw) {
      const seconds = Number(raw);
      if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1_000, 5_000);
    }
    return Math.min(250 * 2 ** attempt, 2_000);
  }
}

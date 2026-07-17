import { describe, expect, it, vi } from "vitest";
import { BackendError, GameBackendClient } from "./GameBackendClient.js";

const config = {
  internalApiUrl: "http://game.test:3003",
  serviceToken: "secret-service-token",
  requestTimeoutMs: 1_000,
  requestRetries: 2,
};

describe("GameBackendClient", () => {
  it("使用服务凭据和稳定 requestId 调用绑定接口", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      bound: true,
      characterId: "character-1",
    }), { status: 200 }));
    const client = new GameBackendClient(config, fetchMock);

    await expect(client.bind("1234567890", "CODE1234", "dc:interaction-1")).resolves.toEqual({
      bound: true,
      characterId: "character-1",
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://game.test:3003/v1/internal/discord/bind");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer secret-service-token");
    expect(new Headers(init?.headers).get("x-request-id")).toBe("dc:interaction-1");
    expect(JSON.parse(String(init?.body))).toEqual({
      discordUserId: "1234567890",
      code: "CODE1234",
      requestId: "dc:interaction-1",
    });
  });

  it("对可重试响应复用请求内容和幂等 ID", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "BUSY", message: "繁忙" }), {
        status: 503,
        headers: { "retry-after": "0" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ unbound: true }), { status: 200 }));
    const sleep = vi.fn<(milliseconds: number) => Promise<void>>().mockResolvedValue(undefined);
    const client = new GameBackendClient(config, fetchMock, sleep);

    await expect(client.unbind("1234567890", "dc:interaction-2")).resolves.toEqual({ unbound: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map(([, init]) => init?.body)).toEqual([
      JSON.stringify({ discordUserId: "1234567890", requestId: "dc:interaction-2" }),
      JSON.stringify({ discordUserId: "1234567890", requestId: "dc:interaction-2" }),
    ]);
    expect(sleep).toHaveBeenCalledWith(0);
  });

  it("不重试业务错误并保留结构化错误码", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      error: "DISCORD_NOT_BOUND",
      message: "尚未绑定",
    }), { status: 400 }));
    const client = new GameBackendClient(config, fetchMock);

    await expect(client.command("1234567890", "status", "dc:interaction-3")).rejects.toMatchObject({
      name: "BackendError",
      code: "DISCORD_NOT_BOUND",
      message: "尚未绑定",
      status: 400,
    } satisfies Partial<BackendError>);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("在网络错误耗尽重试后返回可重试服务错误", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error("connection refused"));
    const sleep = vi.fn<(milliseconds: number) => Promise<void>>().mockResolvedValue(undefined);
    const client = new GameBackendClient({ ...config, requestRetries: 1 }, fetchMock, sleep);

    await expect(client.command("1234567890", "status", "dc:interaction-4")).rejects.toMatchObject({
      code: "BACKEND_UNAVAILABLE",
      retryable: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { HealthServer } from "./HealthServer.js";

describe("HealthServer", () => {
  let server: HealthServer | undefined;

  afterEach(async () => {
    await server?.close();
  });

  it("区分存活和 Discord 就绪状态", async () => {
    server = new HealthServer("127.0.0.1", 0);
    await server.listen();
    const port = server.address()?.port;
    expect(port).toBeTypeOf("number");

    await expect(fetch(`http://127.0.0.1:${port}/livez`).then(response => response.status)).resolves.toBe(200);
    await expect(fetch(`http://127.0.0.1:${port}/readyz`).then(response => response.status)).resolves.toBe(503);
    server.setReady(true);
    await expect(fetch(`http://127.0.0.1:${port}/readyz`).then(response => response.status)).resolves.toBe(200);
  });
});

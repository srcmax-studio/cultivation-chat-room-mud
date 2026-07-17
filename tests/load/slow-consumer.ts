import assert from "node:assert/strict";
import WebSocket from "ws";

const url = process.env.SLOW_CONSUMER_WS_URL ?? "ws://127.0.0.1:3001/game";
const timeoutMs = Number(process.env.SLOW_CONSUMER_TIMEOUT_MS ?? 30_000);
const frameCount = Number(process.env.SLOW_CONSUMER_FRAMES ?? 100_000);
const pausedMs = Number(process.env.SLOW_CONSUMER_PAUSED_MS ?? 10_000);
const socket = new WebSocket(url, { perMessageDeflate: false });
let closeCode = 0;
let closeReason = "";

await new Promise<void>((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error("slow-consumer connection timed out")), timeoutMs);
  socket.once("open", () => {
    const transport = (socket as unknown as { _socket: { pause(): void } })._socket;
    transport.pause();
    for (let index = 0; index < frameCount; index += 1) {
      socket.send(`not-json-${index}`);
    }
    setTimeout(() => {
      const current = (socket as unknown as { _socket: { resume(): void } })._socket;
      current.resume();
    }, pausedMs).unref();
  });
  socket.once("close", (code, reason) => {
    clearTimeout(timeout);
    closeCode = code;
    closeReason = reason.toString();
    resolve();
  });
  socket.once("error", error => {
    clearTimeout(timeout);
    reject(error);
  });
});

assert.equal(closeCode, 1013, `expected slow-consumer close 1013, got ${closeCode} ${closeReason}`);
console.log(JSON.stringify({ status: "SLOW_CONSUMER_OK", closeCode, closeReason }));

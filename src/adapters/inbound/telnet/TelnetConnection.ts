import { randomUUID } from "node:crypto";
import type { Socket } from "node:net";
import type { ClientConnection } from "../../../application/ports/ClientConnection.js";
import type { CommandResult } from "../../../application/presentation/CommandResult.js";

const ANSI = {
  reset: "\u001b[0m",
  success: "\u001b[32m",
  error: "\u001b[31m",
  info: "\u001b[36m",
  scene: "\u001b[33m",
};

const UNSAFE_TERMINAL_CHARACTERS = /\p{Cc}+/gu;

export class TelnetConnection implements ClientConnection {
  readonly id = randomUUID();
  readonly channel = "telnet" as const;
  private closed = false;
  private closing = false;
  private draining = false;
  private queuedBytes = 0;
  private readonly queue: string[] = [];
  private drainTimer: NodeJS.Timeout | undefined;

  constructor(
    private readonly socket: Socket,
    readonly remoteIp: string,
    readonly remoteAddress: string,
    private readonly ansi: boolean,
    private readonly maxPendingOutputBytes: number,
  ) {}

  sendText(message: string): void {
    this.write(this.normalize(message));
  }

  sendResult(result: CommandResult): void {
    const lines = [
      ...(result.title ? [`【${this.sanitizeField(result.title)}】`] : []),
      ...result.lines.map(line => this.sanitizeField(line)),
      ...(result.prompt ? [this.sanitizeField(result.prompt)] : []),
    ];
    const text = `${lines.join("\r\n")}\r\n`;
    const color = ANSI[result.type];
    this.write(this.ansi ? `${color}${text}${ANSI.reset}` : text);
  }

  close(message?: string): void {
    if (this.closed || this.closing) return;
    if (message) this.sendText(message);
    this.closing = true;
    if (!this.draining && !this.queue.length) this.finishClose();
  }

  destroy(): void {
    this.closed = true;
    this.closing = false;
    this.clearDrainTimer();
    this.queue.length = 0;
    this.queuedBytes = 0;
    this.socket.destroy();
  }

  private normalize(message: string): string {
    const lines = message
      .split(/\r\n|\r|\n/gu)
      .map(line => this.sanitizeField(line));
    return `${lines.join("\r\n")}\r\n`;
  }

  private sanitizeField(value: string): string {
    return value.replace(UNSAFE_TERMINAL_CHARACTERS, "\ufffd");
  }

  private write(payload: string): void {
    if (this.closed || this.closing || !this.socket.writable) return;
    const bytes = Buffer.byteLength(payload, "utf8");
    const pending = this.socket.writableLength + this.queuedBytes + bytes;
    if (pending > this.maxPendingOutputBytes) {
      this.closed = true;
      this.clearDrainTimer();
      this.socket.destroy(new Error("slow_consumer"));
      return;
    }
    if (this.draining) {
      this.queue.push(payload);
      this.queuedBytes += bytes;
      return;
    }
    if (!this.socket.write(payload)) this.waitForDrain();
  }

  private readonly onDrain = (): void => {
    this.draining = false;
    this.clearDrainTimer();
    while (this.queue.length) {
      const payload = this.queue.shift()!;
      this.queuedBytes -= Buffer.byteLength(payload, "utf8");
      if (!this.socket.write(payload)) {
        this.waitForDrain();
        return;
      }
    }
    if (this.closing) this.finishClose();
  };

  private waitForDrain(): void {
    if (this.draining || this.closed) return;
    this.draining = true;
    this.socket.once("drain", this.onDrain);
    this.drainTimer = setTimeout(() => {
      if (!this.draining || this.closed) return;
      this.closed = true;
      this.socket.destroy(new Error("slow_consumer_timeout"));
    }, 10_000);
    this.drainTimer.unref();
  }

  private finishClose(): void {
    if (this.closed) return;
    this.closed = true;
    this.closing = false;
    this.clearDrainTimer();
    this.socket.end();
  }

  private clearDrainTimer(): void {
    if (this.drainTimer) clearTimeout(this.drainTimer);
    this.drainTimer = undefined;
  }
}

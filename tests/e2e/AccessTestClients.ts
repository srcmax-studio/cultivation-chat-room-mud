import { createConnection, type Socket } from "node:net";
import { StringDecoder } from "node:string_decoder";
import WebSocket from "ws";

const delay = (milliseconds: number) => new Promise<void>(resolve => setTimeout(resolve, milliseconds));

export async function changedOutput(
  read: () => string,
  start: number,
  timeoutMs = 5_000,
  quietMs = 100,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let previousLength = start;
  let lastChange = Date.now();
  while (Date.now() < deadline) {
    const current = read();
    if (current.length !== previousLength) {
      previousLength = current.length;
      lastChange = Date.now();
    }
    if (current.length > start && Date.now() - lastChange >= quietMs) return current.slice(start);
    await delay(15);
  }
  throw new Error(`等待接入响应超时，当前输出：${read().slice(start)}`);
}

export class TelnetTestClient {
  private socket: Socket | undefined;
  private output = "";
  private readonly decoder = new StringDecoder("utf8");
  private closed = false;

  constructor(
    private readonly host: string,
    private readonly port: number,
  ) {}

  async connect(): Promise<string> {
    const socket = createConnection({ host: this.host, port: this.port });
    this.socket = socket;
    socket.on("data", chunk => { this.output += this.decoder.write(chunk); });
    socket.on("end", () => { this.output += this.decoder.end(); });
    socket.on("close", () => { this.closed = true; });
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("error", reject);
    });
    return changedOutput(() => this.output, 0);
  }

  async command(line: string, terminator = "\r\n", timeoutMs = 5_000): Promise<string> {
    return this.send(Buffer.from(`${line}${terminator}`, "utf8"), timeoutMs);
  }

  async send(payload: Buffer, timeoutMs = 5_000): Promise<string> {
    const start = this.output.length;
    await this.write(payload);
    return changedOutput(() => this.output, start, timeoutMs);
  }

  async fragments(fragments: readonly Buffer[], timeoutMs = 5_000): Promise<string> {
    const start = this.output.length;
    for (const fragment of fragments) {
      await this.write(fragment);
      await delay(10);
    }
    return changedOutput(() => this.output, start, timeoutMs, 150);
  }

  async waitForClose(timeoutMs = 2_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!this.closed && Date.now() < deadline) await delay(15);
    if (!this.closed) throw new Error("等待 Telnet 连接关闭超时。");
  }

  async close(): Promise<void> {
    const socket = this.socket;
    if (!socket || socket.destroyed) return;
    socket.end();
    await Promise.race([
      new Promise<void>(resolve => socket.once("close", resolve)),
      delay(500),
    ]);
    socket.destroy();
  }

  private async write(payload: Buffer): Promise<void> {
    const socket = this.socket;
    if (!socket || socket.destroyed) throw new Error("Telnet 连接尚未建立或已经关闭。");
    if (!socket.write(payload)) await new Promise<void>(resolve => socket.once("drain", resolve));
  }
}

export class WebSocketTestClient {
  private socket: WebSocket | undefined;
  private output = "";

  constructor(
    private readonly host: string,
    private readonly port: number,
    private readonly path = "/game",
  ) {}

  async connect(): Promise<string> {
    const socket = new WebSocket(`ws://${this.host}:${this.port}${this.path}`);
    this.socket = socket;
    socket.on("message", data => this.consume(data.toString()));
    await new Promise<void>((resolve, reject) => {
      socket.once("open", resolve);
      socket.once("error", reject);
    });
    return changedOutput(() => this.output, 0);
  }

  async command(command: string, timeoutMs = 5_000): Promise<string> {
    const start = this.output.length;
    this.socket?.send(JSON.stringify({ type: "command", protocolVersion: 1, command }));
    return changedOutput(() => this.output, start, timeoutMs);
  }

  async close(): Promise<void> {
    const socket = this.socket;
    if (!socket || socket.readyState === WebSocket.CLOSED) return;
    socket.close();
    await Promise.race([
      new Promise<void>(resolve => socket.once("close", resolve)),
      delay(500),
    ]);
    socket.terminate();
  }

  private consume(payload: string): void {
    const message = JSON.parse(payload) as {
      type: string;
      text?: string;
      message?: string;
      event?: string;
      result?: { title?: string; lines: string[]; prompt?: string };
    };
    if (message.type === "text" || message.type === "event") {
      if (message.text) this.output += `${message.text}\n`;
      return;
    }
    if (message.type === "protocol_error") {
      this.output += `${message.message ?? "protocol_error"}\n`;
      return;
    }
    if (message.type === "command_result" && message.result) {
      this.output += `${[
        ...(message.result.title ? [`【${message.result.title}】`] : []),
        ...message.result.lines,
        ...(message.result.prompt ? [message.result.prompt] : []),
      ].join("\n")}\n`;
    }
  }
}

export function registration(output: string): { secret: string; publicId: string } {
  const secret = output.match(/恢复密钥：([^\r\n]+)/u)?.[1];
  const publicId = output.match(/编号[： ](?:（)?([0-9A-F]{10})/u)?.[1]
    ?? output.match(/编号 ([0-9A-F]{10})/u)?.[1];
  if (!secret || !publicId) throw new Error(`注册响应缺少身份信息：${output}`);
  return { secret, publicId };
}

export function mundaneBalance(output: string): bigint {
  const value = output.match(/世俗货币：([\d,]+)/u)?.[1];
  if (!value) throw new Error(`状态响应缺少世俗货币：${output}`);
  return BigInt(value.replaceAll(",", ""));
}

export function mundaneDisplay(output: string): string {
  const value = output.match(/世俗货币：([^\r\n"\\]+)/u)?.[1]?.trim();
  if (!value) throw new Error(`状态响应缺少世俗货币：${output}`);
  return value;
}

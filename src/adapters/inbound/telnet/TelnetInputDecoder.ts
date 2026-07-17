import { StringDecoder } from "node:string_decoder";

const IAC = 255;
const SB = 250;
const SE = 240;
const NEGOTIATION_COMMANDS = new Set([251, 252, 253, 254]);

export class TelnetInputError extends Error {
  constructor(
    readonly code: "LINE_TOO_LONG" | "INVALID_UTF8",
    message: string,
  ) {
    super(message);
    this.name = "TelnetInputError";
  }
}

/** Stateful byte filter and line framer for ordinary Telnet clients. */
export class TelnetInputDecoder {
  private readonly decoder = new StringDecoder("utf8");
  private line = "";
  private lineBytes = 0;
  private skipLf = false;
  private telnetState: "TEXT" | "IAC" | "OPTION" | "SUBNEG" | "SUBNEG_IAC" = "TEXT";

  constructor(private readonly maxLineBytes: number) {}

  push(chunk: Buffer): string[] {
    const filtered: number[] = [];
    for (const byte of chunk) this.consumeByte(byte, filtered);
    return this.consumeText(this.decoder.write(Buffer.from(filtered)));
  }

  end(): string[] {
    const lines = this.consumeText(this.decoder.end());
    if (this.line) {
      lines.push(this.line);
      this.line = "";
      this.lineBytes = 0;
    }
    return lines;
  }

  private consumeByte(byte: number, output: number[]): void {
    switch (this.telnetState) {
      case "TEXT":
        if (byte === IAC) this.telnetState = "IAC";
        else output.push(byte);
        return;
      case "IAC":
        if (byte === IAC) {
          output.push(IAC);
          this.telnetState = "TEXT";
        } else if (NEGOTIATION_COMMANDS.has(byte)) {
          this.telnetState = "OPTION";
        } else if (byte === SB) {
          this.telnetState = "SUBNEG";
        } else {
          this.telnetState = "TEXT";
        }
        return;
      case "OPTION":
        this.telnetState = "TEXT";
        return;
      case "SUBNEG":
        if (byte === IAC) this.telnetState = "SUBNEG_IAC";
        return;
      case "SUBNEG_IAC":
        this.telnetState = byte === SE ? "TEXT" : "SUBNEG";
    }
  }

  private consumeText(text: string): string[] {
    const lines: string[] = [];
    for (const character of text) {
      if (this.skipLf) {
        this.skipLf = false;
        if (character === "\n") continue;
      }
      if (character === "\r" || character === "\n") {
        lines.push(this.line);
        this.line = "";
        this.lineBytes = 0;
        this.skipLf = character === "\r";
        continue;
      }
      if (character === "\uFFFD") {
        throw new TelnetInputError("INVALID_UTF8", "输入包含无效的 UTF-8 字节序列。");
      }
      this.line += character;
      this.lineBytes += Buffer.byteLength(character, "utf8");
      if (this.lineBytes > this.maxLineBytes) {
        throw new TelnetInputError("LINE_TOO_LONG", "命令超过长度限制。");
      }
    }
    return lines;
  }
}

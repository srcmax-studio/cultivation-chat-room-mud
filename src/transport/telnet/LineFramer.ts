export class LineTooLongError extends Error {
  constructor() {
    super('输入行超过长度限制。')
    this.name = 'LineTooLongError'
  }
}

export class InputBufferOverflowError extends Error {
  constructor() {
    super('输入缓冲区超过长度限制。')
    this.name = 'InputBufferOverflowError'
  }
}

export class LineFramer {
  private buffer = ''

  constructor(
    private readonly maxLineLength = 4096,
    private readonly maxBufferLength = 8192,
  ) {}

  push(chunk: string): string[] {
    this.buffer += chunk
    if (this.buffer.length > this.maxBufferLength) {
      this.buffer = ''
      throw new InputBufferOverflowError()
    }

    const lines: string[] = []
    let newlineIndex = this.buffer.indexOf('\n')
    while (newlineIndex >= 0) {
      const rawLine = this.buffer.slice(0, newlineIndex)
      this.buffer = this.buffer.slice(newlineIndex + 1)
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
      if (line.length > this.maxLineLength) {
        throw new LineTooLongError()
      }
      lines.push(line)
      newlineIndex = this.buffer.indexOf('\n')
    }

    if (this.buffer.length > this.maxLineLength) {
      this.buffer = ''
      throw new LineTooLongError()
    }
    return lines
  }

  reset(): void {
    this.buffer = ''
  }
}

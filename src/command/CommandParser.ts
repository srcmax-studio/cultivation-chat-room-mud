export interface ParsedCommand {
  name: string
  args: string[]
}

export class CommandSyntaxError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CommandSyntaxError'
  }
}

export class CommandParser {
  parse(line: string): ParsedCommand | null {
    const input = line.trim()
    if (! input) {
      return null
    }

    const tokens: string[] = []
    let token = ''
    let quote: '"' | "'" | null = null
    let escaping = false

    for (const character of input) {
      if (escaping) {
        token += character
        escaping = false
        continue
      }
      if (character === '\\') {
        escaping = true
        continue
      }
      if (quote) {
        if (character === quote) {
          quote = null
        } else {
          token += character
        }
        continue
      }
      if (character === '"' || character === "'") {
        quote = character
        continue
      }
      if (/\s/u.test(character)) {
        if (token) {
          tokens.push(token)
          token = ''
        }
      } else {
        token += character
      }
    }

    if (escaping || quote) {
      throw new CommandSyntaxError('命令中存在未结束的转义或引号。')
    }
    if (token) {
      tokens.push(token)
    }
    if (! tokens.length) {
      return null
    }

    const name = tokens.shift()!
    return {
      name: name.startsWith('/') ? name.slice(1) : name,
      args: tokens,
    }
  }
}

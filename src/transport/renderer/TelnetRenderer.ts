import type { CommandResult } from './CommandResult.js'

export class TelnetRenderer {
  render(result: CommandResult): string {
    const output: string[] = []
    if (result.title) {
      output.push(`【${result.title}】`)
    }
    output.push(...result.lines)
    if (result.prompt) {
      output.push(result.prompt)
    }
    return output.join('\r\n')
  }
}

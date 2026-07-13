import type { CommandDefinition } from './CommandDefinition.js'

export class CommandRegistry {
  private readonly commands = new Map<string, CommandDefinition>()
  private readonly canonical = new Map<string, CommandDefinition>()

  register(definition: CommandDefinition): void {
    const names = [definition.name, ...(definition.aliases ?? [])]
    for (const name of names) {
      const key = this.normalize(name)
      if (this.commands.has(key)) {
        throw new Error(`命令或别名重复：${name}`)
      }
      this.commands.set(key, definition)
    }
    this.canonical.set(this.normalize(definition.name), definition)
  }

  get(name: string): CommandDefinition | undefined {
    return this.commands.get(this.normalize(name))
  }

  list(): CommandDefinition[] {
    return [...this.canonical.values()].sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
  }

  private normalize(name: string): string {
    return name.trim().toLocaleLowerCase('en-US')
  }
}

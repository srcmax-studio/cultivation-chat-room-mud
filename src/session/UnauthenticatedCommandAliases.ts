export type UnauthenticatedCommand = 'register' | 'login' | 'quit'

export const UNAUTHENTICATED_COMMAND_ALIASES: Readonly<Record<UnauthenticatedCommand, readonly string[]>> = {
  register: ['register', 'r', '注册', '注'],
  login: ['login', 'li', '登录', '登'],
  quit: ['quit', 'q', '退出'],
}

const commandIndex = new Map(
  Object.entries(UNAUTHENTICATED_COMMAND_ALIASES).flatMap(([command, aliases]) =>
    aliases.map(alias => [alias.toLocaleLowerCase('en-US'), command as UnauthenticatedCommand] as const),
  ),
)

export function resolveUnauthenticatedCommand(input: string): UnauthenticatedCommand | undefined {
  return commandIndex.get(input.trim().toLocaleLowerCase('en-US'))
}

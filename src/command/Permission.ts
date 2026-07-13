import type { AccountRole } from '../infrastructure/database/models/Account.js'

const ROLE_LEVEL: Record<AccountRole, number> = {
  PLAYER: 0,
  HELPER: 1,
  MODERATOR: 2,
  GAME_MASTER: 3,
  ADMIN: 4,
  OWNER: 5,
}

export function hasRole(actual: AccountRole, required: AccountRole): boolean {
  return ROLE_LEVEL[actual] >= ROLE_LEVEL[required]
}

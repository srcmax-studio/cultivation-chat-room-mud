import { describe, expect, it } from 'vitest'
import { hasRole } from '../../src/command/Permission.js'

describe('permissions', () => {
  it('新角色权限具有严格层级', () => {
    expect(hasRole('OWNER', 'ADMIN')).toBe(true)
    expect(hasRole('PLAYER', 'HELPER')).toBe(false)
  })
})

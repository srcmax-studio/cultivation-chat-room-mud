import { describe, expect, it, vi } from 'vitest'
import type { CommandSender } from '../../src/CommandSender.js'
import { AdminCommand } from '../../src/commands/admin/AdminCommand.js'
import { hasRole } from '../../src/command/Permission.js'

class TestAdminCommand extends AdminCommand {
  executed = false

  constructor() {
    super('admin-test')
  }

  override onExecute(): boolean {
    this.executed = true
    return true
  }
}

describe('permissions', () => {
  it('新角色权限具有严格层级', () => {
    expect(hasRole('OWNER', 'ADMIN')).toBe(true)
    expect(hasRole('PLAYER', 'HELPER')).toBe(false)
  })

  it('旧管理员基类也无法再被子命令绕过', async () => {
    const reply = vi.fn()
    const sender = { user: { isAdmin: false }, reply } as unknown as CommandSender
    const command = new TestAdminCommand()
    await command.execute(sender, [])
    expect(command.executed).toBe(false)
    expect(reply).toHaveBeenCalledWith('Permission denied.')
  })
})

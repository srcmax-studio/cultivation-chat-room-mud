import { describe, expect, it } from 'vitest'
import { CredentialService } from '../../src/application/auth/CredentialService.js'

describe('CredentialService', () => {
  it('只接受与哈希匹配的恢复密钥', async () => {
    const service = new CredentialService()
    const secret = service.generateSecret()
    const hash = await service.hash(secret)
    expect(hash).not.toContain(secret)
    await expect(service.verify(secret, hash)).resolves.toBe(true)
    await expect(service.verify('wrong-secret', hash)).resolves.toBe(false)
  })
})

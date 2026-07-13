import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const KEY_LENGTH = 64

function derive(secret: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(secret, salt, KEY_LENGTH, (error, key) => {
      if (error) {
        reject(error)
      } else {
        resolve(key)
      }
    })
  })
}

export class CredentialService {
  generateSecret(): string {
    return randomBytes(24).toString('base64url')
  }

  async hash(secret: string): Promise<string> {
    const salt = randomBytes(16)
    const key = await derive(secret, salt)
    return `scrypt$${salt.toString('base64url')}$${key.toString('base64url')}`
  }

  async verify(secret: string, encodedHash: string): Promise<boolean> {
    const [algorithm, saltText, keyText] = encodedHash.split('$')
    if (algorithm !== 'scrypt' || ! saltText || ! keyText) {
      return false
    }
    const expected = Buffer.from(keyText, 'base64url')
    const actual = await derive(secret, Buffer.from(saltText, 'base64url'))
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  }
}

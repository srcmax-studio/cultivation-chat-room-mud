import { describe, expect, it } from 'vitest'
import { TelnetDecoder } from '../../src/transport/telnet/TelnetDecoder.js'

describe('TelnetDecoder', () => {
  it('过滤 Telnet option 协商字节', () => {
    const decoder = new TelnetDecoder()
    const data = Buffer.from([255, 251, 1, ...Buffer.from('ping\r\n')])
    expect(decoder.decode(data)).toBe('ping\r\n')
  })

  it('过滤跨 chunk 的 subnegotiation', () => {
    const decoder = new TelnetDecoder()
    expect(decoder.decode(Buffer.from([255, 250, 24, 1]))).toBe('')
    expect(decoder.decode(Buffer.from([255, 240, ...Buffer.from('help\n')]))).toBe('help\n')
  })

  it('保留被转义的 IAC 数据字节', () => {
    const decoder = new TelnetDecoder()
    expect(decoder.decode(Buffer.from([255, 255]))).toBe('�')
  })
})

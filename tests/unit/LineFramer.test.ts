import { describe, expect, it } from 'vitest'
import {
  InputBufferOverflowError,
  LineFramer,
  LineTooLongError,
} from '../../src/transport/telnet/LineFramer.js'

describe('LineFramer', () => {
  it('可以处理拆包、粘包和 CRLF', () => {
    const framer = new LineFramer()
    expect(framer.push('sta')).toEqual([])
    expect(framer.push('tus\r\nping\nhelp')).toEqual(['status', 'ping'])
    expect(framer.push('\n')).toEqual(['help'])
  })

  it('拒绝超过单行限制的输入', () => {
    const framer = new LineFramer(4, 16)
    expect(() => framer.push('12345')).toThrow(LineTooLongError)
  })

  it('拒绝超过缓冲区限制的输入', () => {
    const framer = new LineFramer(20, 4)
    expect(() => framer.push('12345')).toThrow(InputBufferOverflowError)
  })
})

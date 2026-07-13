import { describe, expect, it } from 'vitest'
import { CommandParser, CommandSyntaxError } from '../../src/command/CommandParser.js'

describe('CommandParser', () => {
  const parser = new CommandParser()

  it('解析斜杠、空白和参数', () => {
    expect(parser.parse('  /buy   bread  2  ')).toEqual({
      name: 'buy',
      args: ['bread', '2'],
    })
  })

  it('支持引号和转义字符', () => {
    expect(parser.parse('use "小学 语文" 2')).toEqual({
      name: 'use',
      args: ['小学 语文', '2'],
    })
    expect(parser.parse('tell user hello\\ world')).toEqual({
      name: 'tell',
      args: ['user', 'hello world'],
    })
  })

  it('拒绝未结束的引号', () => {
    expect(() => parser.parse('help "status')).toThrow(CommandSyntaxError)
  })
})

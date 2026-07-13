export class ContentValidationError extends Error {
  constructor(readonly problems: string[]) {
    super(`内容配置校验失败：\n- ${problems.join('\n- ')}`)
    this.name = 'ContentValidationError'
  }
}

export type LogFields = Record<string, string | number | boolean | null | undefined>

const SENSITIVE_FIELD = /(?:authorization|cookie|credential|password|recovery|secret|token)/iu

function redactText(value: string): string {
  return value
    .replace(/(Bearer\s+)[^\s,;]+/giu, '$1[REDACTED]')
    .replace(/(恢复密钥[：:]\s*)[^\s,;]+/gu, '$1[REDACTED]')
    .replace(/((?:password|token|secret|credential|recovery[_-]?key)\s*[=:]\s*)[^\s,;}&]+/giu, '$1[REDACTED]')
    .replace(/("(?:password|token|secret|credential|recovery[_-]?key)"\s*:\s*")[^"]*(")/giu, '$1[REDACTED]$2')
    .replace(/\b(login|登录)\s+([^\s]+)\s+[^\s]+/giu, '$1 $2 [REDACTED]')
}

function redact(fields: LogFields): LogFields {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [
    key,
    SENSITIVE_FIELD.test(key)
      ? '[REDACTED]'
      : typeof value === 'string'
        ? redactText(value)
        : value,
  ]))
}

export class AppLogger {
  constructor(private readonly baseFields: LogFields = {}) {}

  child(fields: LogFields): AppLogger {
    return new AppLogger({ ...this.baseFields, ...redact(fields) })
  }

  info(message: string, fields: LogFields = {}): void {
    this.write('INFO', message, redact(fields))
  }

  warn(message: string, fields: LogFields = {}): void {
    this.write('WARN', message, redact(fields))
  }

  error(message: string, error?: unknown, fields: LogFields = {}): void {
    const errorFields = error instanceof Error
      ? { errorName: error.name, errorMessage: error.message, stack: error.stack }
      : { errorMessage: error === undefined ? undefined : String(error) }
    this.write('ERROR', message, redact({ ...fields, ...errorFields }))
  }

  private write(level: string, message: string, fields: LogFields): void {
    const record = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...this.baseFields,
      ...fields,
    }
    console.log(JSON.stringify(record))
  }
}

export type LogFields = Record<string, string | number | boolean | null | undefined>

export class AppLogger {
  constructor(private readonly baseFields: LogFields = {}) {}

  child(fields: LogFields): AppLogger {
    return new AppLogger({ ...this.baseFields, ...fields })
  }

  info(message: string, fields: LogFields = {}): void {
    this.write('INFO', message, fields)
  }

  warn(message: string, fields: LogFields = {}): void {
    this.write('WARN', message, fields)
  }

  error(message: string, error?: unknown, fields: LogFields = {}): void {
    const errorFields = error instanceof Error
      ? { errorName: error.name, errorMessage: error.message, stack: error.stack }
      : { errorMessage: error === undefined ? undefined : String(error) }
    this.write('ERROR', message, { ...fields, ...errorFields })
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

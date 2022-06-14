export class Logger {
  static info(message: string) {
    this.log('INFO', message);
  }

  static error(message: string) {
    this.log('ERROR', message);
  }

  private static log(prefix: string, message: string) {
    // todo: time
    console.log('[TIME] ' + `[${prefix}] ` + message);
  }
}

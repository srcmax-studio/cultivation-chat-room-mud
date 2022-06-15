export class Logger {
  static info(message: string) {
    this.log('INFO', message);
  }

  static error(message: string) {
    this.log('ERROR', message);
  }

  static lines(text: string) {
    for (const line of text.split("\n")) {
      if (line) {
        Logger.info('<< BOT ' + line);
      }
    }
  }

  private static log(prefix: string, message: string) {
    // todo: time
    console.log('[TIME] ' + `[${prefix}] ` + message);
  }
}

import crypto from 'crypto'

export class Calculation {
  /**
   * 取两数之间的随机整数。
   * @param minimum 最大值
   * @param maximum 最小值
   */
  static getRandomNumber(minimum: number, maximum: number): number {
    return Math.floor(Math.random() * (maximum - minimum + 1)) + minimum;
  }

  /**
   * 判断字符串是否为有效数字。负数无效。
   * @param value 字符串
   */
  static isNumeric(value: string) {
    return /^\d+$/.test(value);
  }

  static testNumber(value: number) {
    return value && value < Number.MAX_SAFE_INTEGER;
  }

  /**
   * 取 Crash 游戏最高乘积
   * 仅支持 Node.js 18 及更新版本
   * @requires NodeJS 18
   */
  static getCrashPoint() {
    const e = 2 ** 32;

    // @ts-ignore Requires Node.js 17+
    const h = crypto.getRandomValues(new Uint32Array(1))[0];
    return Math.floor((100*e-h) / (e-h)) / 100;
  }
}

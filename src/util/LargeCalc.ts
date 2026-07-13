import Util from './Util.js'
import { Calculation } from './Calculation.js'

export class LargeCalc {

  static readonly UNITS = {
    5: '万', 9: '亿', 13: '兆', 17: '京', 21: '垓', 25: '秭', 29: '穣', 33: '沟',
    37: '涧', 41: '正', 45: '载', 49: '极', 53: '恒河沙', 57: '阿僧祗', 61: '那由他', 65: '不可思议',
    69: '无量', 73: '大数'
  };

  /**
   * 返回数值本地化文本
   * @param number bigint 数值
   */
  static toLocalized(number: bigint): string {
    const length = number.toString().length;
    if (length < 5) {
      return number.toString();
    }

    let largestUnit;
    let digits = 1;
    for (const [position, unit] of Object.entries(this.UNITS)) {
      if (+position <= length) {
        largestUnit = unit;
        digits = length - +position + 1;
      }
    }

    let output = '';
    for (let i = 0; i < digits; i ++) {
      output += number.toString()[i] ?? '?';
    }
    return `${output}.${number.toString()[digits]}${number.toString()[digits + 1]} ${largestUnit}`;
  }

  static fromString(number: string): bigint {
    const characters = Util.parseNumbers(number);
    if (! characters) {
      return BigInt(number);
    }
    const numbers = Util.parseChineseCharacters(number);
    if (! Calculation.isNumeric(numbers)) {
      return -1n;
    }

    for (const [position, unit] of Object.entries(this.UNITS)) {
      if (characters === unit) {
        return LargeCalc.multiply(parseInt(numbers), this.getPoweredBigInt(+position - 1));
      }
    }

    return -1n;
  }

  static getPoweredBigInt(power: number): bigint {
    let string = '1';
    for (let i = 0; i < power; i ++) {
      string += '0';
    }
    return BigInt(string);
  }

  /**
   * https://stackoverflow.com/questions/67593910/how-to-multiply-bigint-with-float
   * @param a
   * @param b
   */
  static multiply(a: any, b: any): bigint {
    function getMultiplier(e: any) {
      return 10n ** BigInt(e);
    }
    function toInt(e: any) {
      const eArray = e.split(".")
      const pair: never[] = [];
      // @ts-ignore
      pair["int"] = BigInt(eArray[0] + (eArray[1] ? eArray[1] : ""))
      // @ts-ignore
      pair["dec"] = (eArray[1] ? eArray[1].length : 0)
      return pair
    }
    a = toInt(a.toString());
    b = toInt(b.toString());
    const multiplier = getMultiplier(a["dec"]) * getMultiplier(b["dec"])
    let ab;
    if ((a["int"] > b["int"]) && (a["int"].toString().length > multiplier.toString().length)) {
      ab = a["int"] / multiplier * b["int"]
    } else if ((b["int"] > a["int"]) && (b["int"].toString().length > multiplier.toString().length)) {
      ab = b["int"] / multiplier * a["int"]
    } else if ((b["int"].toString().length + a["int"].toString().length) > multiplier.toString().length) {
      // @ts-ignore
      ab = a["int"] * b["int"] / multiplier
    } else {
      const missing = multiplier.toString().length - (b["int"].toString().length + a["int"].toString().length) + 1
      // @ts-ignore
      ab = a["int"] * b["int"] * getMultiplier(missing) / multiplier
      /* This number can't be Integer anymore, so we transform the bigint into number */
      ab = Number(ab) / Number(getMultiplier(missing))
    }
    if (ab < 1) {
      return 0n;
    }
    return BigInt(ab);
  }
}

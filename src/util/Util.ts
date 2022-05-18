import { Calculation } from './Calculation.js'
import type { Consumable } from '../inventory/Consumable.js'
import { Food } from '../inventory/Food.js'
import type { Command } from '../commands/Command.js'
import { AdminCommand } from '../commands/admin/AdminCommand.js'

export default class {
  static selectFromArray(array: any[]) {
    if (! array.length) {
      return null;
    }
    return array[Calculation.getRandomNumber(0, array.length - 1)]
  }

  static removeIndentation(string: string): string {
    return string.replace(/^ +/gm, '');
  }

  /**
   * 返回距离给定时间已过的分钟数
   * @param date 给定时间对象
   */
  static getMinutesPassed(date: Date): number {
    return Math.floor((new Date().getTime() - date.getTime()) / 60000);
  }

  static isConsumableFood(consumable: Consumable): boolean {
    return consumable instanceof Food;
  }

  static isCommandAdminCommand(command: Command): boolean {
    return command instanceof AdminCommand;
  }

  /**
   * 返回给定字符串中的汉字内容
   * @param text
   */
  static parseChineseCharacters(text: string): string {
    const reg = text.match(/[^\u4E00-\u9FA5]/g);
    return reg ? reg.join('') : '';
  }

  /**
   * 返回给定字符串中的数字内容
   * @param text
   */
  static parseNumbers(text: string): string {
    const reg = text.match(/\D/g);
    return reg ? reg.join('') : '';
  }
}

import { LargeCalc } from '../src/util/LargeCalc.js'

export default {
  WORK_COST: 15,
  WORK_MINIMUM: 100000,
  WORK_MAXIMUM: 200000,
  WORK_WAIT_MINUTES: 10,

  WORK_DESCRIPTIONS: [
    "在工厂打螺丝1小时",
    "陪女富婆打30分钟王者荣耀",
    "到路边扫垃圾2小时",
    "在菜市场卖菜1小时",
    "在抖音直播卖货2小时"
  ],

  MATCHMAKE_COST: 30,
  MATCHMAKE_WAIT_MINUTES: 10,

  STUDY_ENERGY_COST: 30,
  STUDY_WAIT_MINUTES: 10,
  STUDY_MINIMUM: 10,
  STUDY_MAXIMUM: 30,
  STUDY_DESCRIPTIONS: [
    "在学校学习1天",
    "在互联网上学习2小时",
    "在补习班补习作业1小时",
    "在家自学半个小时",
    "在家上网课学习半天"
  ],

  TUTOR_ENERGY_COST: 50,

  ROBABANK_BET_MINIMUM: 1,
  ROBABANK_BET_MAXIMUM: 10n ** 64n,

  GOLD_TRANSFER_DAILY_SENDING_LIMIT: 200000n,
  GOLD_TRANSFER_DAILY_RECEIVING_LIMIT: 500000n,

  COMPANY_CREATION_GOLD_COST: LargeCalc.fromString('1极'),
  COMPANY_CREATION_DIAMOND_COST: 100n,
  COMPANY_LIST_REQUIREMENT: LargeCalc.fromString('50京'),
  COMPANY_LIST_COST_NASDAQ: LargeCalc.fromString('10垓'),
  COMPANY_LIST_COST_STAR: LargeCalc.fromString('750京'),
  COMPANY_LIST_COST_SSE: LargeCalc.fromString('10京'),
}

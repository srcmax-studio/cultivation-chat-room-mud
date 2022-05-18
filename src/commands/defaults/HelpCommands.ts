import { HelpCommand } from '../HelpCommand.js'
import { LargeCalc } from '../../util/LargeCalc.js'
import Configurations from '../../../resources/Configurations.js'

export class UnitHelpCommand extends HelpCommand {
  constructor() {
    super('单位帮助', ['单位系统'])
  }

  override readonly message = `所使用的计数单位及换算：
  1 万 = 10,000 个
  1 亿 = 10,000 万
  1 兆 = 10,000 亿
  1 京 = 10,000 兆
  1 垓 = 10,000 京
  1 秭 = 10,000 垓
  1 穣 = 10,000 秭
  1 沟 = 10,000 穣
  1 涧 = 10,000 沟
  1 正 = 10,000 涧
  1 载 = 10,000 正
  1 极 = 10,000 载
  1 恒河沙 = 10,000 极
  1 阿僧祗 = 10,000 恒河沙
  1 那由他 = 10,000 阿僧祗
  1 不可思议 = 10,000 那由他
  1 无量 = 10,000 不可思议
  1 大数 = 10,000 无量`;
}

export class PayHelpCommand extends HelpCommand {
  constructor() {
    super('充值', ['VIP', '会员', '付费', '赞助']);
  }

  override readonly message = `修真聊天群付费系统说明
  您可以通过赞助我们来支持更好地开发本游戏。
  现提供以下付费选项。
  请私聊向本机器人发送转账，您的权限将即刻开通。
  若发送以下指定金额以外的转账，则表示您无偿赞助。

  VIP 会员 - 18元
  使用查询功能时展示
  每日一份「VIP专属盲盒」
  全局金币获取倍率调整为 1.2 倍
  全局钻石获取倍率调整为 1.1 倍

  高级 VIP 会员 - 58元
  使用查询功能时展示
  每日一份「高级VIP专属盲盒」
  全局金币获取倍率调整为 1.5 倍
  全局钻石获取倍率调整为 1.3 倍

  以上权限获取后均可永久使用。
  全局倍率调整不适用于指定投入数量的玩法。`;
}

export class CompanyHelpCommand extends HelpCommand {
  constructor() {
    super('公司系统', ['公司帮助']);
  }

  override readonly message = `公司系统说明
  成为一名公司首席执行官，打造您的商业帝国吧！
  仅需缴纳 ${LargeCalc.toLocalized(Configurations.COMPANY_CREATION_GOLD_COST)}枚金币注册费用，以及注入 ${LargeCalc.toLocalized(Configurations.COMPANY_CREATION_DIAMOND_COST)} 枚钻石作为您的公司启动资金。
  发送 开公司 <公司名称> 来创建公司。

  使用 投资 <钻石数量> 命令您的行政部门从您的公司账户消耗指定数量进行投资。
  根据您的公司规模，每次投资都可能使公司的基础收入有所提升。

  使用 部门升级 <部门名称> 升级您的部门。您的公司部门等级越高，就能为公司带来越高的收入加成。
  使用 容量升级 升级您的公司待结算收入容量。

  若您的公司账户上已积累了 ${LargeCalc.toLocalized(Configurations.COMPANY_LIST_REQUIREMENT)} 钻石，则可以挂牌上市。
  上市后，您的公司将立刻获得 +100% 恒定收入加成。
  不过，您也将需要承担好处带来的风险。您的公司收入将受市场震荡影响。

  您作为首席执行官，虽不能随意调取公司资金，但是，公司收入高，董事会就更满意。
  若您认为自己值得更高的工资，可以发送 请求涨薪 向董事会请求提高工资。`
}

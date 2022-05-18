import { log, Message } from 'wechaty'
import Util from '../util/Util.js'
import { User } from '../models/User.js'

export class TransactionEventListener {
  static async onPaymentReceived(mi: Message, data: any) {
    if (data.paysubtype != '1') {
      return;
    }

    const amount = data.feedesc[0].replace("￥", "");
    const transactionId = data.transcationid[0];
    const [user] = await User.findOrCreate({ where: { id: mi.talker().id } });
    user.donated += +amount;

    log.info("收到付款", `来自 ${mi.talker().name()}: ${amount} 元`);

    let msg = `谢谢！我们已收到您的付款。
    支付金额: ￥${+amount} 元
    支付订单号: ${transactionId}\n\n`;

    switch (+amount) {
      case 18:
        msg += `您已获得 VIP 会员权限。`;
        user.premiumRank = 1;
        break;
      case 58:
        msg += `您已获得高级 VIP 会员权限。`;
        user.premiumRank = 2;
        break;
      default:
        msg += `感谢您对修真聊天群的赞助！此笔赞助不包含奖励。`;
    }

    await user.save();
    msg += `\n\n若包含奖励，则您将即刻收到相关内容。
    我们需要花一点时间审查这笔资金并在确认无误后接受款项。
    若审查未通过，我们将退还款项并取消相关内容。`

    await mi.say(Util.removeIndentation(msg));
  }
}

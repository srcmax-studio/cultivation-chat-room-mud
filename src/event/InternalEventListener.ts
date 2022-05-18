import type { Contact, Message } from 'wechaty'
import { log, ScanStatus } from 'wechaty'
import { Service } from '../Service.js'
import { CommandSender } from '../CommandSender.js'
import { AdminCommand } from '../commands/admin/AdminCommand.js'
import { User } from '../models/User.js'
import xml2js from 'xml2js'
import { TransactionEventListener } from './TransactionEventListener.js'

export class InternalEventListener {
  static onLogin(user: Contact) {
    log.info('账号', '%s 已登入。', user);
  }

  static onLogout(user: Contact) {
    log.info('账号', '%s 已登出。', user);
  }

  static async onMessage(mi: Message) {
    if (mi.type() === Service.getInstance().getWechaty().Message.Type.Transfer) {
      try {
        const parser = new xml2js.Parser(/* options */);
        const messageJson = await parser.parseStringPromise(mi.text() || '')

        const data = messageJson.msg.appmsg[0]
        if (data.type[0] == '2000') {
          await TransactionEventListener.onPaymentReceived(mi, data.wcpayinfo[0]);
          return;
        }
      } catch (e) {
        console.log(e);
      }
    }

    log.info(mi.talker().name() + " >>", mi.text());

    const args = (await mi.mentionText()).trim().split(/ | /);

    for (let i = args.length - 1; i >= 0; i --) {
      // @ts-ignore
      if (args[i].includes('@')) {
        args.splice(i, 1);
      }
    }

    const commandName = args.shift();
    if (commandName === undefined) {
      return;
    }

    let command = Service.getInstance().getCommand(commandName.trim());
    if (command) {
      const [user] = await User.findOrCreate({ where: { id: mi.talker().id } });
      if (! (command instanceof AdminCommand) && new Date(user.bannedUntil ?? 0) > new Date()) {
        return;
      }
      command.execute(await CommandSender.fromId(mi, mi.talker().id), args);
    }
  }

  static async onScan(status: any, qrcode: any) {
    {
      if (status === ScanStatus.Waiting && qrcode) {
        const qrcodeImageUrl = [
          'https://wechaty.js.org/qrcode/',
          encodeURIComponent(qrcode),
        ].join('')

        log.info("TestBot", `onScan: ${ScanStatus[status]}(${status}) - ${qrcodeImageUrl}`);

        require('qrcode-terminal').generate(qrcode, { small: true })  // show qrcode on console
      } else {
        log.info("TestBot", `onScan: ${ScanStatus[status]}(${status})`);
      }
    }
  }
}

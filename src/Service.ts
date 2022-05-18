import { SimpleCommandMap } from "./commands/SimpleCommandMap.js";
import { CommandMap } from "./commands/CommandMap.js";
import type { Command } from "./commands/Command.js";
import { log, WechatyBuilder } from 'wechaty'
import { ORMService } from './ORMService.js'
import { initModels } from './models/Initializations.js'
import { InternalEventListener } from './event/InternalEventListener.js'
import { RankSet } from './util/game/RankSet.js'
// import { PuppetPadlocal } from 'wechaty-puppet-padlocal'
// @ts-ignore
// import qrcodeGenerator from 'qrcode-terminal'
// const puppet = new PuppetPadlocal({ token: "puppet_padlocal_1f7f2fcf106e4f6f95f59cc0bdba53dc" })

export class Service {
  private wechaty = WechatyBuilder.build({
    name: 'cultivation-chat-room',
    // puppet
  });
  private static instance: Service;

  private commandMap = new CommandMap();

  constructor() {
    const startedAt = new Date().getTime();

    log.info('系统', '准备启动...')
    Service.instance = this;

    log.info('系统', '正准备模型映射框架...')
    // 初始化 ORM 实例
    ORMService.init();

    // 取 ORM 实例
    const sequelize = ORMService.getInstance();

    // 测试连接数据库
    try {
      sequelize.authenticate().then(() => {
        log.info('模型映射', '成功连接到数据库。');

        log.info('模型映射', '初始化模型信息...');
        initModels();

        log.info('模型映射', '同步模型置数据库表...');
        ORMService.syncModels(true).then(() => {

          this.commandMap = new SimpleCommandMap();
          log.info("指令集", `注册了 ${this.commandMap.count()} 个指令及别名。`)

          RankSet.generate();
          log.info("RankSet", `载入生成了 ${RankSet.ranks.length} 个段位。`)

          log.info('框架', '注册前置协议事件...');
          // this.wechaty.on("scan", (qrcode, status) => {
          //   if (status === ScanStatus.Waiting && qrcode) {
          //     const qrcodeImageUrl = [
          //       'https://wechaty.js.org/qrcode/',
          //       encodeURIComponent(qrcode),
          //     ].join('')
          //
          //     log.info("TestBot", `onScan: ${ScanStatus[status]}(${status}) - ${qrcodeImageUrl}`);
          //
          //     // require('qrcode-terminal').generate(qrcode, { small: true })  // show qrcode on console
          //     qrcodeGenerator.generate(qrcode, { small: true });
          //   } else {
          //     log.info("TestBot", `onScan: ${ScanStatus[status]}(${status})`);
          //   }
          // });
          this.wechaty.on('login',   InternalEventListener.onLogin)
          this.wechaty.on('logout',  InternalEventListener.onLogout)
          this.wechaty.on('message', InternalEventListener.onMessage)
          this.wechaty.on("error", (error) => {
              log.error("错误", error);
            })


          this.wechaty.start()
            .then(() => log.info('系统', `启动完成! (${new Date().getTime() - startedAt}ms)`))

        });
      });
    } catch (e) {
      log.error('模型映射', '无法连接到数据库：' + e);
    }
  }

  static getInstance() {
    return Service.instance;
  }

  getWechaty() {
    return this.wechaty;
  }

  getCommandMap(): CommandMap {
    return this.commandMap;
  }

  getCommand(commandName: string): Command | undefined {
    return this.commandMap.get(commandName);
  }
}

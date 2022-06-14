import { SimpleCommandMap } from "./commands/SimpleCommandMap.js";
import { CommandMap } from "./commands/CommandMap.js";
import type { Command } from "./commands/Command.js";
import { ORMService } from './ORMService.js'
import { initModels } from './models/Initializations.js'
import { InternalEventListener } from './event/InternalEventListener.js'
import { RankSet } from './util/game/RankSet.js'
import { EducationPhases } from './util/game/EducationPhases.js'
import { Logger } from './util/Logger.js'
import 'dotenv/config'
import { createOpenAPI, createWebsocket } from 'qq-guild-bot';
// import { EducationPhases } from './util/game/EducationPhases.js'
//import Education from '../resources/Education.js'

export class Service {
  private static instance: Service;
  private client: any;
  private ws: any;

  private commandMap = new CommandMap();

  constructor() {
    const startedAt = new Date().getTime();

    Logger.info('准备启动...')
    Service.instance = this;

    Logger.info('正准备模型映射框架...')
    // 初始化 ORM 实例
    ORMService.init();

    // 取 ORM 实例
    const sequelize = ORMService.getInstance();

    // 测试连接数据库
    try {
      sequelize.authenticate().then(() => {
        Logger.info('成功连接到数据库。');

        Logger.info('初始化模型信息...');
        initModels();

        Logger.info('同步模型置数据库表...');
        ORMService.syncModels(true).then(() => {

          this.commandMap = new SimpleCommandMap();
          Logger.info(`注册了 ${this.commandMap.count()} 个指令及别名。`)

          RankSet.generate();
          Logger.info(`载入生成了 ${RankSet.ranks.length} 个段位。`)

          Logger.info(`载入生成了 ${EducationPhases.generate()} 个教育阶段。`)

          Logger.info('注册前置协议事件...');

          // TODO: qqbot implementation
          const testConfig = {
            appID: process.env.BOT_APP_ID, // 申请机器人时获取到的机器人 BotAppID
            token: process.env.BOT_TOKEN, // 申请机器人时获取到的机器人 BotToken
            secret: process.env.BOT_SECRET,
            intents: ['PUBLIC_GUILD_MESSAGES'], // 事件订阅,用于开启可接收的消息类型
            sandbox: true, // 沙箱支持，可选，默认false. v2.7.0+
          };

          // @ts-ignore
          this.client = createOpenAPI(testConfig);
          // @ts-ignore
          this.ws = createWebsocket(testConfig);

          // @ts-ignore
          this.ws.on('READY', (wsdata) => {
            Logger.info(`WebSocket 监听成功。`);
            Logger.info(`启动完成! (${new Date().getTime() - startedAt}ms)`);
          });

          this.ws.on('PUBLIC_GUILD_MESSAGES', async (eventData: any) => {
            // console.log('[PUBLIC_GUILD_MESSAGES] 事件接收 :', eventData);
            await InternalEventListener.onMessage(eventData);
          });
        });
      });
    } catch (e) {
      Logger.error('无法连接到数据库：' + e);
    }
  }

  static getInstance() {
    return Service.instance;
  }

  getCommandMap(): CommandMap {
    return this.commandMap;
  }

  getCommand(commandName: string): Command | undefined {
    return this.commandMap.get(commandName);
  }

  getClient() {
    return this.client;
  }

  getWs() {
    return this.ws;
  }
}

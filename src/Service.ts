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
import { createServer } from 'net';
import { randomUUID } from 'node:crypto';
// import { EducationPhases } from './util/game/EducationPhases.js'
//import Education from '../resources/Education.js'

export class Service {
  private static instance: Service;
  private server: any;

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

          Logger.info('启动 telnet 服务器...');

          this.server = createServer(socket => {
            Logger.info("用户 " + socket.remoteAddress + " 连接。")

            const uuid = randomUUID()
            socket.write("欢迎来到修真聊天室MUD。由于还没有做用户验证系统，已为您分配临时ID：" + uuid + "\n")

            socket.on('data', async (data) => {
              await InternalEventListener.onMessage({
                msg: {
                  content: data.toString(),
                  author: {
                    id: uuid,
                    username: uuid
                  },
                  channel_id: 1,
                  mentions: []
                },
                socket: socket
              });
            });

            socket.on('end', () => {
              console.log("用户 " + socket.remoteAddress + " 断开连接。");
            });
          })

          this.server.listen(3001, () => {
            Logger.info(`telnet 正在监听 :3001`);
            Logger.info(`启动完成! (${new Date().getTime() - startedAt}ms)`);
          })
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
}

import { createServer, type Server, type Socket } from 'node:net'
import type { TelnetConfig } from '../../bootstrap/config.js'
import type { AppLogger } from '../../infrastructure/logging/AppLogger.js'
import type { SessionManager } from '../../session/SessionManager.js'
import { LineFramer } from './LineFramer.js'
import { RateLimiter } from './RateLimiter.js'
import { TelnetConnection } from './TelnetConnection.js'
import { TelnetDecoder } from './TelnetDecoder.js'

export class TelnetGateway {
  private server: Server | undefined
  private readonly connections = new Map<string, TelnetConnection>()

  constructor(
    private readonly config: TelnetConfig,
    private readonly sessions: SessionManager,
    private readonly logger: AppLogger,
  ) {}

  async listen(): Promise<void> {
    this.server = createServer(socket => this.accept(socket))
    await new Promise<void>((resolve, reject) => {
      const server = this.server!
      server.once('error', reject)
      server.listen(this.config.port, this.config.host, () => {
        server.off('error', reject)
        resolve()
      })
    })
    this.logger.info('Telnet 服务已启动。', {
      host: this.config.host,
      port: this.config.port,
    })
  }

  async close(): Promise<void> {
    const server = this.server
    if (! server) {
      return
    }
    for (const connection of this.connections.values()) {
      connection.close('服务器正在安全退出。')
    }
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve())
    })
    this.server = undefined
  }

  private accept(socket: Socket): void {
    socket.setKeepAlive(true, 30_000)
    socket.setTimeout(this.config.idleTimeoutMs)

    const connection = new TelnetConnection(socket)
    this.connections.set(connection.id, connection)
    const framer = new LineFramer(this.config.maxLineLength, this.config.maxBufferLength)
    const decoder = new TelnetDecoder()
    const limiter = new RateLimiter(this.config.commandsPerWindow, this.config.rateLimitWindowMs)
    let processing = Promise.resolve()
    let disconnected = false

    this.logger.info('客户端已连接。', {
      connectionId: connection.id,
      remoteAddress: connection.remoteAddress,
    })
    this.sessions.onConnect(connection)

    socket.on('data', chunk => {
      try {
        const lines = framer.push(decoder.decode(chunk))
        for (const line of lines) {
          if (! limiter.tryConsume()) {
            connection.send('命令发送过于频繁，请稍后再试。')
            continue
          }
          processing = processing
            .then(() => this.sessions.handleLine(connection, line))
            .catch(error => {
              this.logger.error('处理客户端输入失败。', error, { connectionId: connection.id })
              connection.send('处理输入时发生错误。')
            })
        }
      } catch (error) {
        this.logger.warn('客户端输入违反协议限制。', {
          connectionId: connection.id,
          error: error instanceof Error ? error.message : String(error),
        })
        connection.close('输入超过协议限制，连接已关闭。')
      }
    })

    socket.on('timeout', () => connection.close('连接空闲时间过长，已自动退出。'))
    socket.on('error', error => {
      this.logger.warn('客户端连接错误。', {
        connectionId: connection.id,
        error: error.message,
      })
    })
    socket.on('close', () => {
      if (disconnected) {
        return
      }
      disconnected = true
      this.connections.delete(connection.id)
      void processing.finally(() => this.sessions.onDisconnect(connection.id))
      this.logger.info('客户端已断开。', { connectionId: connection.id })
    })
  }
}

export type Environment = 'development' | 'test' | 'production'

export interface DatabaseConfig {
  host: string
  port: number
  database: string
  username: string
  password: string
  logging: boolean
}

export interface TelnetConfig {
  host: string
  port: number
  maxLineLength: number
  maxBufferLength: number
  commandsPerWindow: number
  rateLimitWindowMs: number
  idleTimeoutMs: number
}

export interface AppConfig {
  environment: Environment
  timeZone: string
  contentDirectory: string
  database: DatabaseConfig
  telnet: TelnetConfig
}

function integer(name: string, fallback: number, minimum = 1): number {
  const raw = process.env[name]
  if (! raw) {
    return fallback
  }

  const value = Number(raw)
  if (! Number.isSafeInteger(value) || value < minimum) {
    throw new Error(`${name} 必须是大于等于 ${minimum} 的整数。`)
  }
  return value
}

function environment(): Environment {
  const value = process.env.NODE_ENV ?? 'development'
  if (value !== 'development' && value !== 'test' && value !== 'production') {
    throw new Error('NODE_ENV 仅支持 development、test 或 production。')
  }
  return value
}

export function loadConfig(): AppConfig {
  const currentEnvironment = environment()
  const database = process.env.DB_NAME ?? 'cultivation_chat_room'
  const username = process.env.DB_USER ?? 'cultivation'
  const password = process.env.DB_PASSWORD ?? ''

  if (currentEnvironment === 'production' && ! password) {
    throw new Error('生产环境必须配置 DB_PASSWORD。')
  }

  const timeZone = process.env.GAME_TIME_ZONE ?? 'Asia/Shanghai'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format()
  } catch {
    throw new Error(`GAME_TIME_ZONE 不是有效的时区：${timeZone}`)
  }

  return {
    environment: currentEnvironment,
    timeZone,
    contentDirectory: resolve(process.env.CONTENT_DIR ?? 'content'),
    database: {
      host: process.env.DB_HOST ?? '127.0.0.1',
      port: integer('DB_PORT', 3306),
      database,
      username,
      password,
      logging: process.env.DB_LOGGING === 'true',
    },
    telnet: {
      host: process.env.TELNET_HOST ?? '127.0.0.1',
      port: integer('TELNET_PORT', 3001),
      maxLineLength: integer('TELNET_MAX_LINE_LENGTH', 4096),
      maxBufferLength: integer('TELNET_MAX_BUFFER_LENGTH', 8192),
      commandsPerWindow: integer('TELNET_COMMANDS_PER_WINDOW', 12),
      rateLimitWindowMs: integer('TELNET_RATE_LIMIT_WINDOW_MS', 10_000),
      idleTimeoutMs: integer('TELNET_IDLE_TIMEOUT_MS', 30 * 60 * 1000),
    },
  }
}
import { resolve } from 'node:path'

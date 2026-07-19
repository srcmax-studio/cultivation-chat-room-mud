import { resolve } from 'node:path'

export type Environment = 'development' | 'test' | 'production'

export interface DatabaseConfig {
  host: string
  port: number
  database: string
  username: string
  password: string
  logging: boolean
  connectAttempts?: number
  connectRetryMs?: number
  connectTimeoutMs?: number
}

export interface WebSocketConfig {
  host: string
  port: number
  path: string
  allowedOrigins: string[]
  requireOrigin?: boolean
  trustedProxies: string[]
  maxMessageBytes: number
  maxCommandBytes: number
  commandsPerWindow: number
  rateLimitWindowMs: number
  idleTimeoutMs: number
  loginTimeoutMs: number
  maxConnections: number
  maxConnectionsPerIp: number
  maxPendingOutputBytes: number
}

export interface TelnetConfig {
  enabled: boolean
  host: string
  port: number
  ansi: boolean
  maxLineBytes: number
  commandsPerWindow: number
  rateLimitWindowMs: number
  idleTimeoutMs: number
  loginTimeoutMs: number
  maxConnections: number
  maxConnectionsPerIp: number
  maxPendingOutputBytes: number
}

export interface ApiConfig {
  enabled: boolean
  host: string
  port: number
  allowedOrigins: string[]
  trustedProxies: string[]
  maxBodyBytes: number
  serviceToken: string
  bootstrapUsername: string
  bootstrapPassword: string
  adminSessionHours: number
}

export interface SecurityConfig {
  authenticationAttemptsPerWindow: number
  authenticationWindowMs: number
  registrationsPerIpPerDay: number
  playerSessionDays?: number
  riskHashSalt?: string
}

export interface OperationsConfig {
  host: string
  port: number
  serverId?: string
  stagingDatabase?: string
  schedulerIntervalMs?: number
}

export interface AppConfig {
  environment: Environment
  timeZone: string
  contentDirectory: string
  database: DatabaseConfig
  websocket: WebSocketConfig
  telnet: TelnetConfig
  api: ApiConfig
  security: SecurityConfig
  operations: OperationsConfig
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

function boolean(name: string, fallback: boolean): boolean {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  if (raw === 'true') return true
  if (raw === 'false') return false
  throw new Error(`${name} 仅支持 true 或 false。`)
}

function list(name: string): string[] {
  return (process.env[name] ?? '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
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

  const websocketPath = process.env.WS_PATH ?? '/game'
  if (! websocketPath.startsWith('/') || /[?#]/u.test(websocketPath)) {
    throw new Error('WS_PATH 必须是以 / 开头且不含查询参数或片段的路径。')
  }

  const websocketAllowedOrigins = list('WS_ALLOWED_ORIGINS')
  for (const origin of websocketAllowedOrigins) {
    let parsed: URL
    try {
      parsed = new URL(origin)
    } catch {
      throw new Error(`WS_ALLOWED_ORIGINS 包含无效 Origin：${origin}`)
    }
    if (! ['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin) {
      throw new Error(`WS_ALLOWED_ORIGINS 必须使用精确的 HTTP(S) Origin：${origin}`)
    }
  }
  if (currentEnvironment === 'production' && websocketAllowedOrigins.length === 0) {
    throw new Error('生产环境必须配置至少一个精确的 WS_ALLOWED_ORIGINS。')
  }

  const configuredRiskHashSalt = process.env.RISK_HASH_SALT
  const riskHashSalt = configuredRiskHashSalt ?? 'local-risk-hash-salt-change-me'
  if (currentEnvironment === 'production' && (!configuredRiskHashSalt || configuredRiskHashSalt.length < 16)) {
    throw new Error('生产环境必须通过 RISK_HASH_SALT 配置至少 16 个字符的风险证据哈希盐。')
  }
  const serverId = process.env.GAME_SERVER_ID ?? 'local'
  if (!/^[A-Za-z0-9_-]{1,64}$/u.test(serverId)) {
    throw new Error('GAME_SERVER_ID 只能包含 ASCII 字母、数字、下划线和连字符。')
  }
  const stagingDatabase = process.env.CONTENT_STAGING_DATABASE ?? `${database}_staging`
  if (!/^[A-Za-z0-9_]{1,96}$/u.test(stagingDatabase)) {
    throw new Error('CONTENT_STAGING_DATABASE 只能包含 ASCII 字母、数字和下划线。')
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
      connectAttempts: integer('DB_CONNECT_ATTEMPTS', 30),
      connectRetryMs: integer('DB_CONNECT_RETRY_MS', 2000, 100),
      connectTimeoutMs: integer('DB_CONNECT_TIMEOUT_MS', 5000, 100),
    },
    websocket: {
      host: process.env.WS_HOST ?? '127.0.0.1',
      port: integer('WS_PORT', 3001),
      path: websocketPath,
      allowedOrigins: websocketAllowedOrigins,
      requireOrigin: boolean('WS_REQUIRE_ORIGIN', currentEnvironment === 'production'),
      trustedProxies: list('WS_TRUSTED_PROXIES'),
      maxMessageBytes: integer('WS_MAX_MESSAGE_BYTES', 8192),
      maxCommandBytes: integer('WS_MAX_COMMAND_BYTES', 4096),
      commandsPerWindow: integer('WS_COMMANDS_PER_WINDOW', 12),
      rateLimitWindowMs: integer('WS_RATE_LIMIT_WINDOW_MS', 10_000),
      idleTimeoutMs: integer('WS_IDLE_TIMEOUT_MS', 30 * 60 * 1000),
      loginTimeoutMs: integer('WS_LOGIN_TIMEOUT_MS', 60_000),
      maxConnections: integer('WS_MAX_CONNECTIONS', 100),
      maxConnectionsPerIp: integer('WS_MAX_CONNECTIONS_PER_IP', 5),
      maxPendingOutputBytes: integer('WS_MAX_PENDING_OUTPUT_BYTES', 256 * 1024),
    },
    telnet: {
      enabled: boolean('TELNET_ENABLED', true),
      host: process.env.TELNET_HOST ?? '127.0.0.1',
      port: integer('TELNET_PORT', 3000),
      ansi: boolean('TELNET_ANSI', false),
      maxLineBytes: integer('TELNET_MAX_LINE_BYTES', 4096),
      commandsPerWindow: integer('TELNET_COMMANDS_PER_WINDOW', 12),
      rateLimitWindowMs: integer('TELNET_RATE_LIMIT_WINDOW_MS', 10_000),
      idleTimeoutMs: integer('TELNET_IDLE_TIMEOUT_MS', 30 * 60 * 1000),
      loginTimeoutMs: integer('TELNET_LOGIN_TIMEOUT_MS', 60_000),
      maxConnections: integer('TELNET_MAX_CONNECTIONS', 100),
      maxConnectionsPerIp: integer('TELNET_MAX_CONNECTIONS_PER_IP', 5),
      maxPendingOutputBytes: integer('TELNET_MAX_PENDING_OUTPUT_BYTES', 256 * 1024),
    },
    api: {
      enabled: boolean('API_ENABLED', true),
      host: process.env.API_HOST ?? '127.0.0.1',
      port: integer('API_PORT', 3003),
      allowedOrigins: list('API_ALLOWED_ORIGINS'),
      trustedProxies: list('API_TRUSTED_PROXIES'),
      maxBodyBytes: integer('API_MAX_BODY_BYTES', 1024 * 1024),
      serviceToken: process.env.INTERNAL_SERVICE_TOKEN ?? '',
      bootstrapUsername: process.env.ADMIN_BOOTSTRAP_USERNAME ?? '',
      bootstrapPassword: process.env.ADMIN_BOOTSTRAP_PASSWORD ?? '',
      adminSessionHours: integer('ADMIN_SESSION_HOURS', 12),
    },
    security: {
      authenticationAttemptsPerWindow: integer('AUTH_ATTEMPTS_PER_WINDOW', 10),
      authenticationWindowMs: integer('AUTH_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000),
      registrationsPerIpPerDay: integer('REGISTRATIONS_PER_IP_PER_DAY', 5),
      playerSessionDays: integer('PLAYER_SESSION_DAYS', 30),
      riskHashSalt,
    },
    operations: {
      host: process.env.OPS_HOST ?? '127.0.0.1',
      port: integer('OPS_PORT', 3002),
      serverId,
      stagingDatabase,
      schedulerIntervalMs: integer('OPERATIONS_SCHEDULER_INTERVAL_MS', 15_000, 1_000),
    },
  }
}

import 'dotenv/config'
import { Application } from './bootstrap/application.js'

const application = new Application()
let stopping = false

async function shutdown(signal: string): Promise<void> {
  if (stopping) {
    return
  }
  stopping = true
  console.log(`收到 ${signal}，准备安全退出。`)
  try {
    await application.stop()
    process.exitCode = 0
  } catch (error) {
    console.error('安全退出失败。', error)
    process.exitCode = 1
  }
}

process.once('SIGINT', () => void shutdown('SIGINT'))
process.once('SIGTERM', () => void shutdown('SIGTERM'))

try {
  await application.start()
} catch (error) {
  console.error('服务启动失败。', error)
  process.exitCode = 1
}

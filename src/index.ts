import { createAdaptorServer } from '@hono/node-server'
import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { AppDatabase } from './database.js'

const config = loadConfig()
const database = new AppDatabase(config.databasePath)
const app = createApp({ config, database })
const server = createAdaptorServer({ fetch: app.fetch })

const socketActivated = process.env.LISTEN_FDS === '1' && process.env.LISTEN_PID === String(process.pid)
if (socketActivated) {
  server.listen({ fd: 3 }, () => console.info('Auth service listening on systemd socket fd 3'))
} else {
  const port = Number.parseInt(process.env.PORT ?? '3000', 10)
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535)
    throw new Error('PORT must be between 1 and 65535')
  const hostname = process.env.HOST ?? '::'
  server.listen({ port, host: hostname }, () =>
    console.info(`Auth service listening on http://[${hostname}]:${port}`),
  )
}

const shutdown = (): void => {
  server.close(() => {
    database.close()
    process.exit(0)
  })
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

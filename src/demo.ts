import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createAdaptorServer } from '@hono/node-server'
import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { hashPassword } from './auth.js'
import { AppDatabase } from './database.js'
import { lessonsForWorkspace } from './lessons.js'

const DEMO_ACCOUNT_ID = 'u_000000000001'
const DEMO_USERNAME = 'demo'
const PUBLIC_PORT = 8180
const AUTH_PORT = 3180
const IDE_PORT = 3181

const demoCaddyfile = (): string => `{
  admin off
  auto_https off
}

http://:${PUBLIC_PORT} {
  encode zstd gzip

  handle /login {
    reverse_proxy 127.0.0.1:${AUTH_PORT}
  }

  handle /lessons {
    reverse_proxy 127.0.0.1:${AUTH_PORT}
  }

  handle /brand/logo.png {
    reverse_proxy 127.0.0.1:${AUTH_PORT}
  }

  @code4allBrandAssets {
    path /u/*/_static/src/browser/media/favicon-dark-support.svg /u/*/_static/src/browser/media/favicon.ico /u/*/_static/src/browser/media/pwa-icon-192.png /u/*/_static/src/browser/media/pwa-icon-512.png /u/*/stable-*/static/out/media/letterpress-*.svg
  }
  handle @code4allBrandAssets {
    rewrite * /brand/logo.png
    reverse_proxy 127.0.0.1:${AUTH_PORT}
  }

  handle /logout {
    reverse_proxy 127.0.0.1:${AUTH_PORT}
  }

  redir / /login 303
  redir /u/${DEMO_ACCOUNT_ID} /lessons 303

  handle /u/${DEMO_ACCOUNT_ID}/* {
    route {
      forward_auth 127.0.0.1:${AUTH_PORT} {
        uri /auth/check
      }
      uri strip_prefix /u/${DEMO_ACCOUNT_ID}
      reverse_proxy 127.0.0.1:${IDE_PORT} {
        header_up Host {host}
        stream_timeout 2h
      }
    }
  }

  respond "Not found" 404
}
`

const waitForHttp = async (url: string, child: ChildProcess): Promise<void> => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`code-server exited with status ${child.exitCode}`)
    try {
      const response = await fetch(url)
      if (response.ok || response.status === 302) return
    } catch {
      // still starting
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 500))
  }
  throw new Error('Timed out waiting for code-server')
}

const copyFileIfMissing = (source: string, destination: string): void => {
  if (!existsSync(destination)) copyFileSync(source, destination)
}

const main = async (): Promise<void> => {
  const demoDirectory = resolve('var/demo')
  const workspaceDirectory = resolve(demoDirectory, 'workspace')
  const stateDirectory = resolve(demoDirectory, 'state')
  const demoPythonDirectory = resolve(demoDirectory, 'python/bin')
  const caddyfilePath = resolve(demoDirectory, 'Caddyfile')
  mkdirSync(workspaceDirectory, { recursive: true })
  mkdirSync(stateDirectory, { recursive: true })
  for (const lesson of lessonsForWorkspace(workspaceDirectory)) {
    mkdirSync(lesson.path, { recursive: true })
    copyFileIfMissing(
      resolve(`deploy/lessons/code4all-lesson${lesson.number}/README.md`),
      resolve(lesson.path, 'README.md'),
    )
    const starterFile = lesson.number === 3 ? 'practice.ipynb' : 'practice.py'
    copyFileIfMissing(
      resolve(`deploy/lessons/code4all-lesson${lesson.number}/${starterFile}`),
      resolve(lesson.path, starterFile),
    )
  }

  const userSettingsDirectory = resolve(stateDirectory, 'user-data/User')
  mkdirSync(userSettingsDirectory, { recursive: true })
  copyFileSync(resolve('deploy/code-server-settings.json'), resolve(userSettingsDirectory, 'settings.json'))

  const welcomeFile = resolve(workspaceDirectory, 'README.md')
  if (!existsSync(welcomeFile)) {
    writeFileSync(
      welcomeFile,
      '# Code4All demo workspace\n\nEdits in this directory persist across demo restarts.\n',
    )
  }
  writeFileSync(caddyfilePath, demoCaddyfile())
  const formatting = spawnSync('caddy', ['fmt', '--overwrite', caddyfilePath], { stdio: 'inherit' })
  if (formatting.status !== 0) throw new Error('Demo Caddyfile formatting failed')

  process.env.CODE4ALL_DATABASE = resolve(demoDirectory, 'code4all.sqlite')
  process.env.CODE4ALL_WORKSPACE_PATH = workspaceDirectory
  process.env.CODE4ALL_BRAND_IMAGE ??= resolve(demoDirectory, 'logo.png')
  process.env.CODE4ALL_INSECURE_COOKIE = '1'
  const config = loadConfig()
  const database = new AppDatabase(config.databasePath)
  const password = process.env.CODE4ALL_DEMO_PASSWORD ?? `demo-${randomBytes(12).toString('base64url')}`
  const passwordHash = await hashPassword(password)
  const account = database.findAccountByUsername(DEMO_USERNAME)
  if (account) {
    database.updatePassword('student', account.id, passwordHash, Date.now())
    database.setEnabled('student', account.id, true, Date.now())
  } else {
    const now = Date.now()
    database.createAccount({
      id: DEMO_ACCOUNT_ID,
      username: DEMO_USERNAME,
      passwordHash,
      systemUid: 21_001,
      enabled: true,
      createdAt: now,
      updatedAt: now,
    })
  }

  // CSRF origin check is off so the demo works behind random preview URLs/ports
  const app = createApp({ config, database, csrfProtection: false })
  const authServer = createAdaptorServer({ fetch: app.fetch })
  await new Promise<void>((resolveListening) => {
    authServer.listen({ host: '127.0.0.1', port: AUTH_PORT }, resolveListening)
  })

  const codeServer = spawn(
    'code-server',
    [
      '--bind-addr',
      `127.0.0.1:${IDE_PORT}`,
      '--auth',
      'none',
      '--disable-telemetry',
      '--disable-update-check',
      '--disable-proxy',
      '--app-name',
      'Code4All',
      '--user-data-dir',
      resolve(stateDirectory, 'user-data'),
      '--extensions-dir',
      resolve(stateDirectory, 'extensions'),
    ],
    {
      env: {
        ...process.env,
        PATH: existsSync(resolve(demoPythonDirectory, 'python'))
          ? `${demoPythonDirectory}:${process.env.PATH ?? ''}`
          : process.env.PATH,
      },
      stdio: 'inherit',
    },
  )

  let caddy: ChildProcess | undefined
  let stopping = false
  const stop = (): void => {
    if (stopping) return
    stopping = true
    caddy?.kill('SIGTERM')
    codeServer.kill('SIGTERM')
    authServer.close(() => {
      database.close()
      process.exit(0)
    })
    setTimeout(() => process.exit(1), 5_000).unref()
  }

  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  codeServer.on('exit', (status) => {
    if (!stopping) {
      console.error(`code-server exited unexpectedly with status ${status}`)
      stop()
    }
  })

  await waitForHttp(`http://127.0.0.1:${IDE_PORT}/`, codeServer)
  const validation = spawnSync('caddy', ['validate', '--config', caddyfilePath, '--adapter', 'caddyfile'], {
    stdio: 'inherit',
  })
  if (validation.status !== 0) throw new Error('Demo Caddyfile validation failed')

  caddy = spawn('caddy', ['run', '--config', caddyfilePath, '--adapter', 'caddyfile'], { stdio: 'inherit' })
  caddy.on('exit', (status) => {
    if (!stopping) {
      console.error(`Caddy exited unexpectedly with status ${status}`)
      stop()
    }
  })

  console.info('\nCode4All demo is running:')
  console.info(`  URL:      http://localhost:${PUBLIC_PORT}`)
  console.info(`  Username: ${DEMO_USERNAME}`)
  console.info(`  Password: ${password}\n`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})

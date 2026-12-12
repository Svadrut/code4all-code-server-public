#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { hashPassword } from './auth.js'
import { deployAccountRoutes, renderAccountRoutes, writeAccountRoutes } from './caddy.js'
import { loadConfig } from './config.js'
import { type Account, AppDatabase, type UserKind, assertUsername, newId } from './database.js'

const usage = `Usage:
  code4all account create <username> <system-uid> <password-file>
  code4all account password <username> <password-file>
  code4all account enable|disable <username>
  code4all account show <username> [--id-only]
  code4all account list [--ids-enabled]
  code4all admin create <username> <password-file>
  code4all admin password <username> <password-file>
  code4all admin enable|disable <username>
  code4all admin list
  code4all admin-jobs process
  code4all sessions prune
  code4all caddy render [output-path]
  code4all caddy apply [--reload] [output-path] [caddyfile]

Password files must contain only the password and should be readable by root alone.`

const SCRIPTS = '/opt/code4all-auth/scripts'
const ROUTES_FILE = '/etc/code4all/routes.caddy'
const CADDYFILE = '/etc/caddy/Caddyfile'

const requireRoot = (): void => {
  if (process.getuid?.() !== 0 && process.env.CODE4ALL_ALLOW_UNPRIVILEGED_CLI !== '1') {
    throw new Error('This command must run as root')
  }
}

const readPassword = (path: string | undefined): string => {
  if (!path) throw new Error('A password file is required')
  if (process.getuid?.() === 0 && path !== '/dev/stdin' && (statSync(path).mode & 0o077) !== 0) {
    throw new Error('Password file must not be accessible by group or other users')
  }
  const password = readFileSync(path, 'utf8').replace(/[\r\n]+$/, '')
  if (/[\r\n]/.test(password)) throw new Error('Password file must contain one line')
  return password
}

const run = (script: string, ...args: string[]): void => {
  execFileSync(`${SCRIPTS}/${script}`, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

const main = async (): Promise<void> => {
  const [group, command, ...args] = process.argv.slice(2)
  const database = new AppDatabase(loadConfig().databasePath)

  const findUser = (kind: UserKind, name: string | undefined) => {
    const username = assertUsername(name ?? '')
    const user = kind === 'admin' ? database.findAdminByUsername(username) : database.findAccountByUsername(username)
    if (!user) throw new Error(`${kind === 'admin' ? 'Admin' : 'Account'} ${username} does not exist`)
    return user
  }

  const changePassword = async (kind: UserKind) => {
    requireRoot()
    const user = findUser(kind, args[0])
    database.updatePassword(kind, user.id, await hashPassword(readPassword(args[1])), Date.now())
    console.info(`Changed password and revoked sessions for ${user.username}`)
  }

  const setEnabled = (kind: UserKind) => {
    requireRoot()
    const user = findUser(kind, args[0])
    database.setEnabled(kind, user.id, command === 'enable', Date.now())
    console.info(`${command === 'enable' ? 'Enabled' : 'Disabled'} ${user.username}`)
  }

  const commands: Record<string, () => void | Promise<void>> = {
    'account list': () => {
      if (args[0] === '--ids-enabled') {
        for (const account of database.listAccounts(true)) console.info(account.id)
        return
      }
      console.table(
        database.listAccounts().map((a) => ({ id: a.id, username: a.username, uid: a.systemUid, enabled: a.enabled })),
      )
    },

    'account show': () => {
      const { id, username, systemUid, enabled } = findUser('student', args[0]) as Account
      console.info(args[1] === '--id-only' ? id : JSON.stringify({ id, username, systemUid, enabled }))
    },

    'account create': async () => {
      requireRoot()
      const username = assertUsername(args[0] ?? '')
      const systemUid = Number(args[1])
      if (!Number.isInteger(systemUid) || systemUid < 1000) throw new Error('System UID must be an integer of at least 1000')
      const passwordHash = await hashPassword(readPassword(args[2]))
      const now = Date.now()
      const id = newId('u')
      database.createAccount({ id, username, passwordHash, systemUid, enabled: true, createdAt: now, updatedAt: now })
      console.info(`Created ${username} as ${id} with UID ${systemUid}`)
    },

    'account password': () => changePassword('student'),
    'account enable': () => setEnabled('student'),
    'account disable': () => setEnabled('student'),

    'admin list': () => {
      console.table(database.listAdmins().map(({ id, username, enabled }) => ({ id, username, enabled })))
    },

    'admin create': async () => {
      requireRoot()
      const username = assertUsername(args[0] ?? '')
      const passwordHash = await hashPassword(readPassword(args[1]))
      const now = Date.now()
      const id = newId('a')
      database.createAdmin({ id, username, passwordHash, enabled: true, createdAt: now, updatedAt: now })
      console.info(`Created admin ${username} as ${id}`)
    },

    'admin password': () => changePassword('admin'),
    'admin enable': () => setEnabled('admin'),
    'admin disable': () => setEnabled('admin'),

    // Runs every couple of seconds from code4all-admin-jobs.timer. The web app
    // can't create Linux users itself, so it queues jobs and this does the work.
    'admin-jobs process': () => {
      requireRoot()
      const job = database.nextPendingAdminJob()
      if (!job) return
      database.updateAdminJob(job.id, 'running', null, Date.now())
      try {
        const account = database.findAccountById(job.accountId)
        if (!account) throw new Error(`Account ${job.accountId} does not exist`)
        if (job.type === 'provision_student') {
          run('materialize-account.sh', account.id, String(account.systemUid))
          database.setEnabled('student', account.id, true, Date.now())
        } else {
          database.setEnabled('student', account.id, false, Date.now())
          run('archive-account.sh', account.id)
          database.deleteAccount(account.id)
        }
        deployAccountRoutes(ROUTES_FILE, renderAccountRoutes(database.listAccounts(true)), CADDYFILE, true)
        database.updateAdminJob(job.id, 'completed', null, Date.now())
        console.info(`Completed admin job ${job.id}: ${job.type} ${job.accountId}`)
      } catch (error) {
        const message = (error instanceof Error ? error.message : String(error)).slice(0, 500)
        database.updateAdminJob(job.id, 'failed', message, Date.now())
        console.error(`Admin job ${job.id} failed: ${message}`)
        process.exitCode = 1
      }
    },

    'sessions prune': () => {
      requireRoot()
      console.info(`Deleted ${database.deleteExpiredSessions(Date.now())} expired session(s)`)
    },

    'caddy render': () => {
      const accounts = database.listAccounts(true)
      const output = args[0] ?? 'generated/routes.caddy'
      writeAccountRoutes(output, renderAccountRoutes(accounts))
      console.info(`Wrote ${accounts.length} account route(s) to ${output}`)
    },

    'caddy apply': () => {
      requireRoot()
      const reload = args[0] === '--reload'
      const [output = ROUTES_FILE, caddyfile = CADDYFILE] = reload ? args.slice(1) : args
      const accounts = database.listAccounts(true)
      deployAccountRoutes(output, renderAccountRoutes(accounts), caddyfile, reload)
      console.info(`Wrote ${accounts.length} account route(s) to ${output}`)
    },
  }

  try {
    const handler = commands[`${group} ${command}`]
    if (!handler) throw new Error(usage)
    await handler()
  } finally {
    database.close()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})

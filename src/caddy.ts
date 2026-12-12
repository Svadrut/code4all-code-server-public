import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { assertAccountId, type Account } from './database.js'

export interface CaddyPaths {
  authSocket: string
  ideSocketDirectory: string
}

const assertAbsolutePath = (path: string, name: string): string => {
  if (!/^\/[a-zA-Z0-9._/-]+$/.test(path)) {
    throw new Error(`${name} must be an absolute path containing only path-safe characters`)
  }
  return path
}

export const loadCaddyPaths = (): CaddyPaths => ({
  authSocket: assertAbsolutePath(
    process.env.CODE4ALL_AUTH_SOCKET ?? '/run/code4all/auth.sock',
    'Auth socket',
  ),
  ideSocketDirectory: assertAbsolutePath(
    process.env.CODE4ALL_IDE_SOCKET_DIRECTORY ?? '/srv/code4all/state',
    'IDE socket directory',
  ),
})

export const renderAccountRoutes = (accounts: Account[], paths: CaddyPaths = loadCaddyPaths()): string => {
  const authSocket = assertAbsolutePath(paths.authSocket, 'Auth socket')
  const ideSocketDirectory = assertAbsolutePath(paths.ideSocketDirectory, 'IDE socket directory')
  const routes = accounts.map((account) => {
    const accountId = assertAccountId(account.id)
    return `redir /u/${accountId} /lessons 303

handle /u/${accountId}/* {
  route {
    forward_auth unix/${authSocket} {
      uri /auth/check
    }
    uri strip_prefix /u/${accountId}
    reverse_proxy unix/${ideSocketDirectory}/${accountId}/code-server.sock {
      header_up Host {host}
      stream_timeout 2h
      stream_close_delay 5m
    }
  }
}`
  })

  return `${routes.join('\n\n')}\n`
}

export const writeAccountRoutes = (outputPath: string, contents: string): void => {
  const absolutePath = resolve(outputPath)
  mkdirSync(dirname(absolutePath), { recursive: true, mode: 0o750 })
  const temporaryPath = `${absolutePath}.${process.pid}.tmp`
  // world-readable on purpose: caddy reads this after dropping root, and it has no secrets
  writeFileSync(temporaryPath, contents, { encoding: 'utf8', mode: 0o644 })
  renameSync(temporaryPath, absolutePath)
}

const runCaddy = (args: string[]): void => {
  const result = spawnSync('caddy', args, { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`caddy ${args[0]} failed`)
}

export const validateAndReloadCaddy = (caddyfile: string, reload: boolean): void => {
  runCaddy(['validate', '--config', caddyfile, '--adapter', 'caddyfile'])
  if (reload) runCaddy(['reload', '--config', caddyfile, '--adapter', 'caddyfile'])
}

export const deployAccountRoutes = (
  outputPath: string,
  contents: string,
  caddyfile: string,
  reload: boolean,
): void => {
  const previous = existsSync(outputPath) ? readFileSync(outputPath, 'utf8') : undefined
  writeAccountRoutes(outputPath, contents)
  try {
    validateAndReloadCaddy(caddyfile, reload)
  } catch (error) {
    if (previous === undefined) unlinkSync(outputPath)
    else writeAccountRoutes(outputPath, previous)
    throw error
  }
}

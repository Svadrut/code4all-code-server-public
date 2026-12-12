import { resolve } from 'node:path'

const numberFromEnv = (name: string, fallback: number): number => {
  const value = process.env[name]
  if (value === undefined) return fallback

  const parsed = Number.parseInt(value, 10)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`)
  }
  return parsed
}

export interface AppConfig {
  databasePath: string
  workspacePath: string
  adminWorkspacePath: string
  brandImagePath: string
  sessionIdleMs: number
  sessionAbsoluteMs: number
  loginWindowMs: number
  loginMaxAttempts: number
  loginFailureDelayMs: number
  cookieName: string
  adminCookieName: string
  cookieSecure: boolean
}

export const loadConfig = (): AppConfig => {
  const cookieSecure = process.env.CODE4ALL_INSECURE_COOKIE !== '1'
  const workspacePath = process.env.CODE4ALL_WORKSPACE_PATH ?? '/workspace'
  if (!workspacePath.startsWith('/')) throw new Error('CODE4ALL_WORKSPACE_PATH must be absolute')
  return {
    databasePath: resolve(process.env.CODE4ALL_DATABASE ?? 'var/code4all.sqlite'),
    workspacePath,
    adminWorkspacePath: resolve(process.env.CODE4ALL_ADMIN_WORKSPACE_PATH ?? '/student-workspaces'),
    brandImagePath: resolve(process.env.CODE4ALL_BRAND_IMAGE ?? '/etc/code4all/code4all-logo.png'),
    sessionIdleMs: numberFromEnv('CODE4ALL_SESSION_IDLE_MINUTES', 90) * 60_000,
    sessionAbsoluteMs: numberFromEnv('CODE4ALL_SESSION_ABSOLUTE_MINUTES', 120) * 60_000,
    loginWindowMs: numberFromEnv('CODE4ALL_LOGIN_WINDOW_MINUTES', 15) * 60_000,
    loginMaxAttempts: numberFromEnv('CODE4ALL_LOGIN_MAX_ATTEMPTS', 5),
    loginFailureDelayMs: numberFromEnv('CODE4ALL_LOGIN_FAILURE_DELAY_MS', 500),
    cookieName: cookieSecure ? '__Host-code4all-session' : 'code4all-session',
    adminCookieName: cookieSecure ? '__Host-code4all-admin' : 'code4all-admin',
    cookieSecure,
  }
}

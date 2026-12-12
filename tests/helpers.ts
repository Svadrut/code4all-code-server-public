import type { AppConfig } from '../src/config.js'
import type { Account, Admin, AppDatabase } from '../src/database.js'

// argon2 hash of 'not-a-real-password'
export const PASSWORD_HASH =
  '$argon2id$v=19$m=65536,p=1,t=3$YDes4Yg9mYAD1pD2609Wyg$R3kDcmWaR7TWg61vmSHNeaQkCK+DPPKMflzV78nhZM4'
export const PASSWORD = 'not-a-real-password'

export const testConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  databasePath: ':memory:',
  workspacePath: '/workspace',
  adminWorkspacePath: '/student-workspaces',
  brandImagePath: '/dev/null',
  sessionIdleMs: 90 * 60_000,
  sessionAbsoluteMs: 120 * 60_000,
  loginWindowMs: 15 * 60_000,
  loginMaxAttempts: 5,
  loginFailureDelayMs: 1,
  cookieName: 'code4all-session',
  adminCookieName: 'code4all-admin',
  cookieSecure: false,
  ...overrides,
})

export const addAccount = (database: AppDatabase, overrides: Partial<Account> = {}): Account => {
  const account: Account = {
    id: 'u_123456789abc',
    username: 'alice',
    passwordHash: PASSWORD_HASH,
    systemUid: 21_001,
    enabled: true,
    createdAt: 1_000,
    updatedAt: 1_000,
    ...overrides,
  }
  database.createAccount(account)
  return account
}

export const addAdmin = (database: AppDatabase, overrides: Partial<Admin> = {}): Admin => {
  const admin: Admin = {
    id: 'a_123456789abc',
    username: 'teacher',
    passwordHash: PASSWORD_HASH,
    enabled: true,
    createdAt: 1_000,
    updatedAt: 1_000,
    ...overrides,
  }
  database.createAdmin(admin)
  return admin
}

// Pull the session cookie out of a login response.
export const cookieFrom = (response: Response): string => {
  const cookie = response.headers.get('set-cookie')?.split(';', 1)[0]
  if (!cookie) throw new Error('no cookie set')
  return cookie
}

export const form = (cookie: string | undefined, fields: Record<string, string>): RequestInit => ({
  method: 'POST',
  headers: {
    ...(cookie ? { cookie } : {}),
    'content-type': 'application/x-www-form-urlencoded',
    origin: 'http://localhost',
  },
  body: new URLSearchParams(fields),
})

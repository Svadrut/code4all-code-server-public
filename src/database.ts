import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import Database from 'better-sqlite3'

export interface Account {
  id: string
  username: string
  passwordHash: string
  systemUid: number
  enabled: boolean
  createdAt: number
  updatedAt: number
}

export type Admin = Omit<Account, 'systemUid'>

// Students and admins live in separate tables but work the same way.
export type UserKind = 'student' | 'admin'

export interface Session {
  tokenDigest: string
  ownerId: string
  csrfToken: string
  createdAt: number
  lastSeenAt: number
  expiresAt: number
}

export interface AdminJob {
  id: number
  type: 'provision_student' | 'delete_student'
  accountId: string
  requestedBy: string
  status: 'pending' | 'running' | 'completed' | 'failed'
  error: string | null
  createdAt: number
  updatedAt: number
}

const ACCOUNT_ID = /^u_[a-z0-9]{12}$/
const USERNAME = /^[a-z][a-z0-9_-]{2,31}$/

export const isAccountId = (value: string): boolean => ACCOUNT_ID.test(value)

export const assertAccountId = (value: string): string => {
  if (!isAccountId(value)) throw new Error('Invalid account ID')
  return value
}

export const normalizeUsername = (username: string): string => username.trim().toLowerCase()

export const assertUsername = (username: string): string => {
  const normalized = normalizeUsername(username)
  if (!USERNAME.test(normalized)) {
    throw new Error('Username must be 3-32 lowercase letters, digits, underscores, or hyphens')
  }
  return normalized
}

export const newId = (prefix: 'u' | 'a'): string => `${prefix}_${randomBytes(6).toString('hex')}`

const tables = {
  student: { users: 'accounts', sessions: 'sessions', owner: 'account_id' },
  admin: { users: 'admins', sessions: 'admin_sessions', owner: 'admin_id' },
} as const

// snake_case row -> camelCase object, and sqlite's 0/1 back to a boolean
const fromRow = <T>(row: unknown): T | undefined => {
  if (!row) return undefined
  return Object.fromEntries(
    Object.entries(row as Record<string, unknown>).map(([key, value]) => [
      key.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase()),
      key === 'enabled' ? value === 1 : value,
    ]),
  ) as T
}

export class AppDatabase {
  readonly db: Database.Database

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    this.db = new Database(path)
    if (path !== ':memory:') chmodSync(path, 0o600)
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('foreign_keys = ON')
    this.db.pragma('busy_timeout = 5000')
    this.db.exec(SCHEMA)
  }

  close(): void {
    this.db.close()
  }

  private get<T>(sql: string, ...params: unknown[]): T | undefined {
    return fromRow<T>(this.db.prepare(sql).get(...params))
  }

  private all<T>(sql: string, ...params: unknown[]): T[] {
    return this.db.prepare(sql).all(...params).map((row) => fromRow<T>(row) as T)
  }

  // accounts + admins

  findAccountById(id: string): Account | undefined {
    return this.get('SELECT * FROM accounts WHERE id = ?', id)
  }

  findAccountByUsername(username: string): Account | undefined {
    return this.get('SELECT * FROM accounts WHERE username = ?', username)
  }

  listAccounts(enabledOnly = false): Account[] {
    return enabledOnly
      ? this.all('SELECT * FROM accounts WHERE enabled = 1 ORDER BY id')
      : this.all('SELECT * FROM accounts ORDER BY username')
  }

  createAccount(account: Account): void {
    this.db
      .prepare(`INSERT INTO accounts (id, username, password_hash, system_uid, enabled, created_at, updated_at)
        VALUES (@id, @username, @passwordHash, @systemUid, @enabled, @createdAt, @updatedAt)`)
      .run({ ...account, enabled: Number(account.enabled) })
  }

  deleteAccount(id: string): void {
    this.db.prepare('DELETE FROM accounts WHERE id = ?').run(id)
  }

  nextSystemUid(): number {
    const row = this.db.prepare('SELECT MAX(system_uid) AS uid FROM accounts').get() as { uid: number | null }
    return Math.max(21_001, (row.uid ?? 0) + 1)
  }

  findAdminById(id: string): Admin | undefined {
    return this.get('SELECT * FROM admins WHERE id = ?', id)
  }

  findAdminByUsername(username: string): Admin | undefined {
    return this.get('SELECT * FROM admins WHERE username = ?', username)
  }

  listAdmins(): Admin[] {
    return this.all('SELECT * FROM admins ORDER BY username')
  }

  createAdmin(admin: Admin): void {
    this.db
      .prepare(`INSERT INTO admins (id, username, password_hash, enabled, created_at, updated_at)
        VALUES (@id, @username, @passwordHash, @enabled, @createdAt, @updatedAt)`)
      .run({ ...admin, enabled: Number(admin.enabled) })
  }

  findUser(kind: UserKind, id: string): Admin | undefined {
    return kind === 'student' ? this.findAccountById(id) : this.findAdminById(id)
  }

  // changing a password signs the user out everywhere
  updatePassword(kind: UserKind, id: string, passwordHash: string, now: number): boolean {
    const { users, sessions, owner } = tables[kind]
    return this.db.transaction(() => {
      this.db.prepare(`DELETE FROM ${sessions} WHERE ${owner} = ?`).run(id)
      return this.db
        .prepare(`UPDATE ${users} SET password_hash = ?, updated_at = ? WHERE id = ?`)
        .run(passwordHash, now, id).changes === 1
    })()
  }

  setEnabled(kind: UserKind, id: string, enabled: boolean, now: number): boolean {
    const { users, sessions, owner } = tables[kind]
    return this.db.transaction(() => {
      if (!enabled) this.db.prepare(`DELETE FROM ${sessions} WHERE ${owner} = ?`).run(id)
      return this.db
        .prepare(`UPDATE ${users} SET enabled = ?, updated_at = ? WHERE id = ?`)
        .run(Number(enabled), now, id).changes === 1
    })()
  }

  // sessions

  createSession(kind: UserKind, session: Session): void {
    const { sessions, owner } = tables[kind]
    this.db
      .prepare(`INSERT INTO ${sessions} (token_digest, ${owner}, csrf_token, created_at, last_seen_at, expires_at)
        VALUES (@tokenDigest, @ownerId, @csrfToken, @createdAt, @lastSeenAt, @expiresAt)`)
      .run(session)
  }

  findSession(kind: UserKind, tokenDigest: string): Session | undefined {
    const { sessions, owner } = tables[kind]
    return this.get(`SELECT *, ${owner} AS owner_id FROM ${sessions} WHERE token_digest = ?`, tokenDigest)
  }

  touchSession(kind: UserKind, tokenDigest: string, now: number): void {
    this.db.prepare(`UPDATE ${tables[kind].sessions} SET last_seen_at = ? WHERE token_digest = ?`).run(now, tokenDigest)
  }

  deleteSession(kind: UserKind, tokenDigest: string): void {
    this.db.prepare(`DELETE FROM ${tables[kind].sessions} WHERE token_digest = ?`).run(tokenDigest)
  }

  deleteExpiredSessions(now: number): number {
    return (
      this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now).changes +
      this.db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(now).changes
    )
  }

  // admin jobs, picked up by the root timer (see `admin-jobs process` in cli.ts)

  createAdminJob(type: AdminJob['type'], accountId: string, requestedBy: string, now: number): void {
    this.db
      .prepare(`INSERT INTO admin_jobs (type, account_id, requested_by, status, created_at, updated_at)
        VALUES (?, ?, ?, 'pending', ?, ?)`)
      .run(type, accountId, requestedBy, now, now)
  }

  listAdminJobs(limit = 20): AdminJob[] {
    return this.all('SELECT * FROM admin_jobs ORDER BY id DESC LIMIT ?', limit)
  }

  nextPendingAdminJob(): AdminJob | undefined {
    return this.get("SELECT * FROM admin_jobs WHERE status = 'pending' ORDER BY id LIMIT 1")
  }

  updateAdminJob(id: number, status: AdminJob['status'], error: string | null, now: number): void {
    this.db.prepare('UPDATE admin_jobs SET status = ?, error = ?, updated_at = ? WHERE id = ?').run(status, error, now, id)
  }
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY CHECK (id GLOB 'u_*'),
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    system_uid INTEGER NOT NULL UNIQUE CHECK (system_uid >= 1000),
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS sessions (
    token_digest TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    csrf_token TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS sessions_account_id ON sessions(account_id);
  CREATE INDEX IF NOT EXISTS sessions_expires_at ON sessions(expires_at);

  CREATE TABLE IF NOT EXISTS admins (
    id TEXT PRIMARY KEY CHECK (id GLOB 'a_*'),
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS admin_sessions (
    token_digest TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
    csrf_token TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS admin_sessions_admin_id ON admin_sessions(admin_id);
  CREATE INDEX IF NOT EXISTS admin_sessions_expires_at ON admin_sessions(expires_at);

  CREATE TABLE IF NOT EXISTS admin_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK (type IN ('provision_student', 'delete_student')),
    account_id TEXT NOT NULL,
    requested_by TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    error TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS admin_jobs_status_id ON admin_jobs(status, id);
`

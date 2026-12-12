import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import argon2 from 'argon2'
import type { AppConfig } from './config.js'
import type { AppDatabase, UserKind } from './database.js'
import { isAccountId } from './database.js'
import { isLessonPath } from './lessons.js'

// passwords

export const hashPassword = (password: string): Promise<string> => {
  if (password.length < 12) throw new Error('Password must be at least 12 characters')
  if (password.length > 1024) throw new Error('Password must be at most 1024 characters')
  return argon2.hash(password, { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 1 })
}

export const verifyPassword = async (hash: string, password: string): Promise<boolean> => {
  try {
    return await argon2.verify(hash, password)
  } catch {
    return false
  }
}

// sessions
//
// The cookie holds a random token and the database only stores its sha256, so a
// leaked database can't be used to log in.

export interface Identity {
  id: string
  username: string
  csrfToken: string
}

const sha256 = (token: string): string => createHash('sha256').update(token).digest('hex')
const randomToken = (): string => randomBytes(32).toString('base64url')

export class SessionService {
  constructor(
    private readonly database: AppDatabase,
    private readonly kind: UserKind,
    private readonly config: Pick<AppConfig, 'sessionIdleMs' | 'sessionAbsoluteMs'>,
    private readonly clock: () => number = Date.now,
  ) {}

  create(ownerId: string): { token: string } {
    const now = this.clock()
    const token = randomToken()
    this.database.createSession(this.kind, {
      tokenDigest: sha256(token),
      ownerId,
      csrfToken: randomToken(),
      createdAt: now,
      lastSeenAt: now,
      expiresAt: now + this.config.sessionAbsoluteMs,
    })
    return { token }
  }

  authenticate(token: string | undefined): Identity | undefined {
    if (!token) return undefined
    const digest = sha256(token)
    const session = this.database.findSession(this.kind, digest)
    if (!session) return undefined

    const now = this.clock()
    const user = this.database.findUser(this.kind, session.ownerId)
    const expired = now >= session.expiresAt || now - session.lastSeenAt >= this.config.sessionIdleMs
    if (!user?.enabled || expired) {
      this.database.deleteSession(this.kind, digest)
      return undefined
    }

    // don't write to sqlite on every single request
    if (now - session.lastSeenAt >= Math.min(60_000, this.config.sessionIdleMs / 2)) {
      this.database.touchSession(this.kind, digest, now)
    }
    return { id: user.id, username: user.username, csrfToken: session.csrfToken }
  }

  revoke(token: string | undefined): void {
    if (token) this.database.deleteSession(this.kind, sha256(token))
  }
}

export const csrfMatches = (identity: Identity, submitted: unknown): boolean => {
  if (typeof submitted !== 'string') return false
  const expected = Buffer.from(identity.csrfToken)
  const actual = Buffer.from(submitted)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

// login rate limiting: failures are counted per IP and per username

export class LoginLimiter {
  private readonly failures = new Map<string, number[]>()

  constructor(
    private readonly windowMs: number,
    private readonly maxAttempts: number,
    private readonly clock: () => number = Date.now,
    private readonly maxKeys = 10_000,
  ) {}

  isLimited(ip: string, username: string): boolean {
    return this.count(`ip:${ip}`) >= this.maxAttempts || this.count(`user:${username}`) >= this.maxAttempts
  }

  recordFailure(ip: string, username: string): void {
    for (const key of [`ip:${ip}`, `user:${username}`]) {
      // Map keeps insertion order, so the first key is the oldest one
      if (!this.failures.has(key) && this.failures.size >= this.maxKeys) {
        this.failures.delete(this.failures.keys().next().value as string)
      }
      this.failures.set(key, [...this.recent(key), this.clock()])
    }
  }

  clear(username: string): void {
    this.failures.delete(`user:${username}`)
  }

  private recent(key: string): number[] {
    const cutoff = this.clock() - this.windowMs
    return (this.failures.get(key) ?? []).filter((time) => time > cutoff)
  }

  private count(key: string): number {
    const recent = this.recent(key)
    if (recent.length === 0) this.failures.delete(key)
    else this.failures.set(key, recent)
    return recent.length
  }
}

// Caddy asks /auth/check before proxying /u/<id>/... to code-server.
// Only the session's own account path is allowed, and the student can't use
// query params to open some other folder or file on the box.

const BLOCKED_QUERY_KEYS = new Set(['file', 'file-uri', 'folder-uri', 'payload', 'workspace', 'workspace-uri'])

export type AuthorizationResult =
  | { allowed: true; accountId: string }
  | { allowed: false; reason: 'invalid-path' | 'account-mismatch' | 'folder-selection' }

export const authorizeAccountUri = (
  uri: string,
  sessionAccountId: string,
  workspacePath = '/workspace',
): AuthorizationResult => {
  let url: URL
  try {
    url = new URL(uri, 'https://code4all.invalid')
  } catch {
    return { allowed: false, reason: 'invalid-path' }
  }

  const accountId = /^\/u\/([^/]+)(?:\/|$)/.exec(url.pathname)?.[1]
  if (!accountId || !isAccountId(accountId)) return { allowed: false, reason: 'invalid-path' }
  if (accountId !== sessionAccountId) return { allowed: false, reason: 'account-mismatch' }

  for (const [key, value] of url.searchParams) {
    const name = key.toLowerCase()
    if (BLOCKED_QUERY_KEYS.has(name) || (name === 'folder' && !isLessonPath(workspacePath, value))) {
      return { allowed: false, reason: 'folder-selection' }
    }
  }
  return { allowed: true, accountId }
}

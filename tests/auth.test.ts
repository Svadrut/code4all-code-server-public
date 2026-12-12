import assert from 'node:assert/strict'
import test from 'node:test'
import { LoginLimiter, SessionService, authorizeAccountUri } from '../src/auth.js'
import { AppDatabase } from '../src/database.js'
import { addAccount } from './helpers.js'

const ID = 'u_123456789abc'

test('sessions expire after the idle and absolute limits', () => {
  const database = new AppDatabase(':memory:')
  addAccount(database)
  let now = 1_000
  const sessions = new SessionService(database, 'student', { sessionIdleMs: 100, sessionAbsoluteMs: 500 }, () => now)

  const idle = sessions.create(ID)
  now = 1_101
  assert.equal(sessions.authenticate(idle.token), undefined)

  now = 2_000
  const active = sessions.create(ID)
  now = 2_099
  assert.ok(sessions.authenticate(active.token))
  now = 2_198
  assert.ok(sessions.authenticate(active.token))
  now = 2_500
  assert.equal(sessions.authenticate(active.token), undefined)
  database.close()
})

test('disabling an account kills its sessions', () => {
  const database = new AppDatabase(':memory:')
  addAccount(database)
  const sessions = new SessionService(database, 'student', { sessionIdleMs: 1_000, sessionAbsoluteMs: 2_000 }, () => 1_000)
  const { token } = sessions.create(ID)

  assert.ok(sessions.authenticate(token))
  database.setEnabled('student', ID, false, 1_001)
  assert.equal(sessions.authenticate(token), undefined)
  database.close()
})

test('login limiter counts failures per IP and per username', () => {
  let now = 1_000
  const limiter = new LoginLimiter(10_000, 2, () => now)
  limiter.recordFailure('192.0.2.10', 'alice')
  limiter.recordFailure('192.0.2.10', 'alice')

  assert.equal(limiter.isLimited('192.0.2.10', 'bob'), true)
  assert.equal(limiter.isLimited('192.0.2.11', 'alice'), true)

  now += 10_001
  assert.equal(limiter.isLimited('192.0.2.10', 'alice'), false)
})

test('auth check only allows the session owner', () => {
  assert.deepEqual(authorizeAccountUri(`/u/${ID}/`, ID), { allowed: true, accountId: ID })
  assert.deepEqual(authorizeAccountUri('/u/u_abcdef123456/', ID), { allowed: false, reason: 'account-mismatch' })
})

test('auth check blocks opening other folders or workspaces', () => {
  assert.deepEqual(authorizeAccountUri(`/u/${ID}/?folder=/etc`, ID), { allowed: false, reason: 'folder-selection' })
  assert.deepEqual(authorizeAccountUri(`/u/${ID}/?WORKSPACE=file.code-workspace`, ID), {
    allowed: false,
    reason: 'folder-selection',
  })
  // ...but lesson folders are fine
  assert.deepEqual(authorizeAccountUri(`/u/${ID}/?folder=/workspace/code4all-lesson1`, ID, '/workspace'), {
    allowed: true,
    accountId: ID,
  })
})

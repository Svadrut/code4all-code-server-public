import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { SessionService } from '../src/auth.js'
import { AppDatabase } from '../src/database.js'
import { listLessonFiles, readLessonFile } from '../src/lessons.js'
import { PASSWORD, addAccount, addAdmin, cookieFrom, form, testConfig } from './helpers.js'

const ID = 'u_123456789abc'

// A database with alice (student) and teacher (admin), and one lesson file on disk.
const setup = () => {
  const workspaces = mkdtempSync(join(tmpdir(), 'code4all-test-'))
  const lessonDirectory = join(workspaces, ID, 'code4all-lesson1')
  mkdirSync(lessonDirectory, { recursive: true })
  writeFileSync(join(lessonDirectory, 'practice.py'), 'print("hello")\n')
  writeFileSync(join(lessonDirectory, 'ignored.exe'), 'nope')

  const config = testConfig({ adminWorkspacePath: workspaces })
  const database = new AppDatabase(':memory:')
  addAccount(database)
  addAdmin(database)
  const app = createApp({ config, database, sleep: async () => undefined })
  const students = new SessionService(database, 'student', config)

  const cleanup = () => {
    database.close()
    rmSync(workspaces, { recursive: true })
  }
  return { app, database, students, workspaces, lessonDirectory, cleanup }
}

const adminLogin = async (app: ReturnType<typeof createApp>) => {
  const response = await app.request('/admin/login', form(undefined, { username: 'teacher', password: PASSWORD }))
  assert.equal(response.status, 303)
  assert.equal(response.headers.get('location'), '/admin/students')
  const cookie = cookieFrom(response)
  const page = await (await app.request('/admin/students', { headers: { cookie } })).text()
  const csrfToken = page.match(/name="csrfToken" value="([^"]+)"/)?.[1]
  assert.ok(csrfToken)
  return { cookie, csrfToken }
}

test('student login only gets access to their own IDE', async () => {
  const { app, cleanup } = setup()
  try {
    const login = await app.request('/login', form(undefined, { username: 'Alice', password: PASSWORD }))
    assert.equal(login.status, 303)
    assert.equal(login.headers.get('location'), '/lessons')
    const cookie = cookieFrom(login)

    const lessons = await app.request('/lessons', { headers: { cookie } })
    assert.equal((await lessons.text()).match(/class="panel lesson"/g)?.length, 12)

    const check = (uri: string) => app.request('/auth/check', { headers: { cookie, 'x-forwarded-uri': uri } })
    assert.equal((await check(`/u/${ID}/`)).status, 200)
    assert.equal((await check('/u/u_abcdef123456/')).status, 403)
    const wrongFolder = await check(`/u/${ID}/?folder=/etc`)
    assert.equal(wrongFolder.status, 403)
    assert.match(await wrongFolder.text(), /Page not found/)
  } finally {
    cleanup()
  }
})

test('login rejects a cross-origin form post', async () => {
  const { app, cleanup } = setup()
  try {
    const request = form(undefined, { username: 'alice', password: PASSWORD })
    request.headers = { ...request.headers, origin: 'https://attacker.example' }
    assert.equal((await app.request('/login', request)).status, 403)
  } finally {
    cleanup()
  }
})

test('admin can browse and live-view lesson files', async () => {
  const { app, cleanup } = setup()
  try {
    const { cookie } = await adminLogin(app)
    const get = (path: string) => app.request(path, { headers: { cookie } })

    assert.equal((await get('/admin')).headers.get('location'), '/admin/students')
    assert.match(await (await get('/admin/live')).text(), /Live lesson viewer/)
    assert.deepEqual(await (await get(`/admin/api/files?accountId=${ID}&lesson=1`)).json(), { files: ['practice.py'] })
    assert.deepEqual(await (await get('/admin/api/class-files?lesson=1')).json(), { files: ['practice.py'] })

    const live = await get(`/admin/api/live?accountId=${ID}&lesson=1&file=practice.py`)
    assert.match(live.headers.get('content-type') ?? '', /text\/event-stream/)
    const reader = live.body!.getReader()
    assert.match(new TextDecoder().decode((await reader.read()).value), /print\(\\"hello\\"\)/)
    await reader.cancel()

    const liveClass = await get('/admin/api/live-class?lesson=1&file=practice.py')
    const classReader = liveClass.body!.getReader()
    const update = new TextDecoder().decode((await classReader.read()).value)
    assert.match(update, /event: class-files/)
    assert.match(update, /alice/)
    assert.match(update, /print\(\\"hello\\"\)/)
    await classReader.cancel()

    // admin cookie isn't a student session
    assert.equal((await get('/lessons')).headers.get('location'), '/login')
  } finally {
    cleanup()
  }
})

test('admin password reset logs the student out', async () => {
  const { app, students, cleanup } = setup()
  try {
    const studentSession = students.create(ID)
    const { cookie, csrfToken } = await adminLogin(app)

    const response = await app.request(
      `/admin/students/${ID}/password`,
      form(cookie, { csrfToken, password: 'a-new-student-password' }),
    )
    assert.equal(response.status, 303)
    assert.equal(students.authenticate(studentSession.token), undefined)
  } finally {
    cleanup()
  }
})

test('admin POSTs without the csrf token are rejected', async () => {
  const { app, cleanup } = setup()
  try {
    const { cookie } = await adminLogin(app)
    const response = await app.request(`/admin/students/${ID}/disable`, form(cookie, { csrfToken: 'wrong' }))
    assert.equal(response.status, 403)
  } finally {
    cleanup()
  }
})

test('new students are created disabled and queued for provisioning', async () => {
  const { app, database, cleanup } = setup()
  try {
    const { cookie, csrfToken } = await adminLogin(app)
    const response = await app.request(
      '/admin/students',
      form(cookie, { csrfToken, username: 'bob', password: 'a-secure-demo-password' }),
    )
    assert.equal(response.status, 303)

    const bob = database.findAccountByUsername('bob')
    assert.ok(bob)
    assert.equal(bob.enabled, false)
    const [job] = database.listAdminJobs()
    assert.deepEqual([job?.type, job?.accountId, job?.status], ['provision_student', bob.id, 'pending'])
  } finally {
    cleanup()
  }
})

test('live file reader refuses traversal, odd file types and symlinks', () => {
  const { workspaces, lessonDirectory, cleanup } = setup()
  try {
    assert.deepEqual(listLessonFiles(workspaces, ID, 1), ['practice.py'])
    assert.equal(readLessonFile(workspaces, ID, 1, 'practice.py').content, 'print("hello")\n')
    assert.throws(() => readLessonFile(workspaces, ID, 1, '../practice.py'))
    assert.throws(() => readLessonFile(workspaces, ID, 1, 'ignored.exe'))
    symlinkSync('/etc/passwd', join(lessonDirectory, 'escape.txt'))
    assert.throws(() => readLessonFile(workspaces, ID, 1, 'escape.txt'))
  } finally {
    cleanup()
  }
})

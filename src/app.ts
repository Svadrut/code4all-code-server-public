import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { streamSSE } from 'hono/streaming'
import { validator } from 'hono/validator'
import {
  LoginLimiter,
  SessionService,
  authorizeAccountUri,
  csrfMatches,
  hashPassword,
  verifyPassword,
  type Identity,
} from './auth.js'
import type { AppConfig } from './config.js'
import { type AppDatabase, type UserKind, assertUsername, isAccountId, newId, normalizeUsername } from './database.js'
import { listLessonFiles, parseLessonNumber, readLessonFile } from './lessons.js'
import {
  adminAppScript,
  adminLivePage,
  adminLoginPage,
  adminStudentsPage,
  lessonsPage,
  loginPage,
  logoutPage,
  wrongPage,
} from './pages.js'

// Hash of a throwaway password. Unknown usernames are verified against it so a
// failed login takes the same time whether or not the user exists.
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,p=1,t=3$YDes4Yg9mYAD1pD2609Wyg$R3kDcmWaR7TWg61vmSHNeaQkCK+DPPKMflzV78nhZM4'

const LOGIN_ERROR = 'Invalid username or password.'
const PASSWORD_LENGTH_ERROR = 'Passwords must contain 12–1024 characters.'

interface AppDependencies {
  config: AppConfig
  database: AppDatabase
  limiter?: LoginLimiter
  csrfProtection?: boolean
  sleep?: (ms: number) => Promise<void>
}

type Env = { Variables: { admin: Identity } }

const audit = (event: string, fields: Record<string, string | number>): void => {
  console.info(JSON.stringify({ at: new Date().toISOString(), event, ...fields }))
}

const clientIp = (c: Context): string => c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'

const loginForm = validator('form', (value) => {
  const { username, password } = value
  if (typeof username !== 'string' || username.length > 32 || typeof password !== 'string' || password.length > 1024) {
    return new Response(loginPage(LOGIN_ERROR), { status: 400, headers: { 'content-type': 'text/html; charset=UTF-8' } })
  }
  return { username, password }
})

export const createApp = ({
  config,
  database,
  limiter = new LoginLimiter(config.loginWindowMs, config.loginMaxAttempts),
  csrfProtection = true,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: AppDependencies) => {
  const app = new Hono<Env>()
  const students = new SessionService(database, 'student', config)
  const admins = new SessionService(database, 'admin', config)
  const cookieOptions = {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'Lax' as const,
    path: '/',
    maxAge: Math.floor(config.sessionAbsoluteMs / 1000),
  }

  // --- middleware

  app.use(
    '*',
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'none'"],
        styleSrc: ["'unsafe-inline'"],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    }),
  )

  // Caddy sets X-Forwarded-Proto/Host, so compare the Origin against those.
  const sameOrigin = csrf({
    origin: (origin, c) => {
      const url = new URL(c.req.url)
      const protocol = c.req.header('x-forwarded-proto') ?? url.protocol.replace(':', '')
      const host = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? url.host
      return origin === `${protocol}://${host}`
    },
  })
  for (const path of ['/login', '/logout', '/admin/login', '/admin/logout', '/admin/students', '/admin/students/*']) {
    if (csrfProtection) app.use(path, sameOrigin)
    app.use(path, bodyLimit({ maxSize: 4 * 1024 }))
  }

  // Everything under /admin needs an admin session, and every admin POST
  // needs the session's CSRF token on top of the same-origin check.
  app.use('/admin*', async (c, next) => {
    c.header('Cache-Control', 'no-store')
    if (c.req.path === '/admin/login' || c.req.path === '/admin/app.js') return next()

    const admin = admins.authenticate(getCookie(c, config.adminCookieName))
    if (!admin) {
      return c.req.path.startsWith('/admin/api/')
        ? c.json({ error: 'Unauthorized' }, 401)
        : c.redirect('/admin/login', 303)
    }
    if (c.req.method === 'POST' && !csrfMatches(admin, (await c.req.parseBody()).csrfToken)) {
      return c.html(wrongPage(), 403)
    }
    c.set('admin', admin)
    await next()
  })

  // --- login, shared by students and admins

  const login = async (kind: UserKind, form: { username: string; password: string }, ip: string) => {
    const username = normalizeUsername(form.username)
    const limiterKey = kind === 'admin' ? `admin:${username}` : username
    const eventPrefix = kind === 'admin' ? 'admin_' : ''

    if (limiter.isLimited(ip, limiterKey)) {
      await sleep(config.loginFailureDelayMs)
      audit(`${eventPrefix}login_rejected`, { username, ip, reason: 'rate_limit' })
      return { status: 429 as const }
    }

    const user = kind === 'admin' ? database.findAdminByUsername(username) : database.findAccountByUsername(username)
    const valid = await verifyPassword(user?.passwordHash ?? DUMMY_PASSWORD_HASH, form.password)
    if (!user?.enabled || !valid) {
      limiter.recordFailure(ip, limiterKey)
      await sleep(config.loginFailureDelayMs)
      audit(`${eventPrefix}login_rejected`, { username, ip, reason: 'credentials' })
      return { status: 401 as const }
    }

    limiter.clear(limiterKey)
    audit(`${eventPrefix}login_succeeded`, { [kind === 'admin' ? 'adminId' : 'accountId']: user.id, ip })
    return { token: (kind === 'admin' ? admins : students).create(user.id).token }
  }

  // --- student pages

  app.get('/health', (c) => c.json({ status: 'ok' }))

  app.get('/brand/logo.png', (c) => {
    try {
      return c.body(readFileSync(config.brandImagePath), 200, {
        'Cache-Control': 'public, max-age=3600',
        'Content-Type': 'image/png',
      })
    } catch {
      return c.notFound()
    }
  })

  app.get('/login', (c) =>
    students.authenticate(getCookie(c, config.cookieName)) ? c.redirect('/lessons', 303) : c.html(loginPage()),
  )

  app.post('/login', loginForm, async (c) => {
    const result = await login('student', c.req.valid('form'), clientIp(c))
    if (!('token' in result)) return c.html(loginPage(LOGIN_ERROR), result.status)
    setCookie(c, config.cookieName, result.token, cookieOptions)
    return c.redirect('/lessons', 303)
  })

  app.get('/lessons', (c) => {
    const student = students.authenticate(getCookie(c, config.cookieName))
    return student ? c.html(lessonsPage(student.id, config.workspacePath)) : c.redirect('/login', 303)
  })

  app.get('/logout', (c) => {
    const student = students.authenticate(getCookie(c, config.cookieName))
    return student ? c.html(logoutPage(student.csrfToken)) : c.redirect('/login', 303)
  })

  app.post('/logout', async (c) => {
    const token = getCookie(c, config.cookieName)
    const student = students.authenticate(token)
    if (!student || !csrfMatches(student, (await c.req.parseBody()).csrfToken)) return c.html(wrongPage(), 403)

    students.revoke(token)
    deleteCookie(c, config.cookieName, { path: '/', secure: config.cookieSecure })
    audit('logout', { accountId: student.id })
    return c.redirect('/login', 303)
  })

  // Caddy's forward_auth target, called before every request to a code-server.
  app.get('/auth/check', (c) => {
    const student = students.authenticate(getCookie(c, config.cookieName))
    if (!student) return c.redirect('/login', 303)

    const uri = c.req.header('x-forwarded-uri')
    if (!uri) return c.html(wrongPage(), 403)

    const result = authorizeAccountUri(uri, student.id, config.workspacePath)
    if (!result.allowed) {
      audit('authorization_rejected', { accountId: student.id, reason: result.reason })
      return c.html(wrongPage(), 403)
    }
    c.header('X-Code4All-Account', student.id)
    return c.body(null, 200)
  })

  // --- admin pages

  const studentsPage = (c: Context<Env>, message?: string, status: 200 | 400 | 409 = 200) => {
    const admin = c.get('admin')
    return c.html(adminStudentsPage(database.listAccounts(), admin.username, admin.csrfToken, message), status)
  }
  const backToStudents = (c: Context, message: string) =>
    c.redirect(`/admin/students?message=${encodeURIComponent(message)}`, 303)
  const findStudent = (id: string) => (isAccountId(id) ? database.findAccountById(id) : undefined)

  app.get('/admin/app.js', (c) =>
    c.body(adminAppScript(), 200, {
      'Cache-Control': 'public, max-age=3600',
      'Content-Type': 'text/javascript; charset=UTF-8',
    }),
  )

  app.get('/admin/login', (c) =>
    admins.authenticate(getCookie(c, config.adminCookieName))
      ? c.redirect('/admin/students', 303)
      : c.html(adminLoginPage()),
  )

  app.post('/admin/login', loginForm, async (c) => {
    const result = await login('admin', c.req.valid('form'), clientIp(c))
    if (!('token' in result)) return c.html(adminLoginPage(LOGIN_ERROR), result.status)
    setCookie(c, config.adminCookieName, result.token, cookieOptions)
    return c.redirect('/admin/students', 303)
  })

  app.post('/admin/logout', (c) => {
    admins.revoke(getCookie(c, config.adminCookieName))
    deleteCookie(c, config.adminCookieName, { path: '/', secure: config.cookieSecure })
    audit('admin_logout', { adminId: c.get('admin').id })
    return c.redirect('/admin/login', 303)
  })

  app.get('/admin', (c) => c.redirect('/admin/students', 303))
  app.get('/admin/students', (c) => studentsPage(c, c.req.query('message')))
  app.get('/admin/live', (c) => c.html(adminLivePage(c.get('admin').username, c.get('admin').csrfToken)))

  // New students start disabled. The root timer creates their Linux user and
  // workspace and then enables them (see `admin-jobs process` in cli.ts).
  app.post('/admin/students', async (c) => {
    const body = await c.req.parseBody()
    const password = String(body.password ?? '')
    let username: string
    try {
      username = assertUsername(String(body.username ?? ''))
    } catch {
      return studentsPage(c, 'Username must be 3–32 letters, digits, underscores, or hyphens.', 400)
    }
    if (password.length < 12 || password.length > 1024) return studentsPage(c, PASSWORD_LENGTH_ERROR, 400)
    if (database.findAccountByUsername(username)) return studentsPage(c, 'That username already exists.', 409)

    const now = Date.now()
    const id = newId('u')
    database.createAccount({
      id,
      username,
      passwordHash: await hashPassword(password),
      systemUid: database.nextSystemUid(),
      enabled: false,
      createdAt: now,
      updatedAt: now,
    })
    database.createAdminJob('provision_student', id, c.get('admin').id, now)
    audit('admin_student_provision_requested', { adminId: c.get('admin').id, accountId: id })
    return backToStudents(c, `${username} is being created and will enable automatically.`)
  })

  app.post('/admin/students/:accountId/:action', async (c) => {
    const student = findStudent(c.req.param('accountId'))
    if (!student) return c.html(wrongPage(), 404)
    const adminId = c.get('admin').id
    const body = await c.req.parseBody()

    const action = c.req.param('action')
    switch (action) {
      case 'password': {
        const password = String(body.password ?? '')
        if (password.length < 12 || password.length > 1024) return studentsPage(c, PASSWORD_LENGTH_ERROR, 400)
        database.updatePassword('student', student.id, await hashPassword(password), Date.now())
        audit('admin_student_password_changed', { adminId, accountId: student.id })
        return backToStudents(c, `Password changed for ${student.username}; existing student sessions were revoked.`)
      }
      case 'enable':
      case 'disable': {
        if (action === 'enable' && !existsSync(join(config.adminWorkspacePath, student.id))) {
          return backToStudents(c, 'The student workspace is not ready yet.')
        }
        database.setEnabled('student', student.id, action === 'enable', Date.now())
        audit('admin_student_access_changed', { adminId, accountId: student.id, action })
        return backToStudents(c, `${student.username} was ${action}d.`)
      }
      case 'delete': {
        if (body.confirm !== 'delete') break
        const alreadyQueued = database
          .listAdminJobs()
          .some((job) => job.accountId === student.id && job.type === 'delete_student' && ['pending', 'running'].includes(job.status))
        if (alreadyQueued) return backToStudents(c, `${student.username} is already being archived.`)

        database.setEnabled('student', student.id, false, Date.now())
        database.createAdminJob('delete_student', student.id, adminId, Date.now())
        audit('admin_student_deletion_requested', { adminId, accountId: student.id })
        return backToStudents(c, `${student.username} was disabled; their workspace is being archived.`)
      }
    }
    return c.html(wrongPage(), 400)
  })

  // --- admin live view
  //
  // Polls the file(s) twice a second and pushes them over SSE when they change.
  // Re-checks the admin session every 30s so a revoked session stops the stream.

  const liveStream = (c: Context<Env>, read: () => { event: string; version: string; data: unknown }) => {
    const token = getCookie(c, config.adminCookieName)
    c.header('X-Accel-Buffering', 'no')
    return streamSSE(c, async (stream) => {
      let lastVersion = ''
      let lastWrite = Date.now()
      let lastAuth = Date.now()
      while (!stream.aborted) {
        if (Date.now() - lastAuth >= 30_000) {
          if (!admins.authenticate(token)) break
          lastAuth = Date.now()
        }
        let update
        try {
          update = read()
        } catch {
          await stream.writeSSE({ event: 'viewer-error', data: JSON.stringify({ message: 'File is unavailable.' }) })
          break
        }
        if (update.version !== lastVersion) {
          await stream.writeSSE({ event: update.event, data: JSON.stringify(update.data) })
          lastVersion = update.version
          lastWrite = Date.now()
        } else if (Date.now() - lastWrite >= 15_000) {
          await stream.writeSSE({ event: 'keepalive', data: '{}' })
          lastWrite = Date.now()
        }
        await stream.sleep(500)
      }
    })
  }

  // files for a lesson that the student hasn't been provisioned yet just don't exist
  const filesOrNothing = (accountId: string, lesson: number): string[] => {
    try {
      return listLessonFiles(config.adminWorkspacePath, accountId, lesson)
    } catch {
      return []
    }
  }

  app.get('/admin/api/files', (c) => {
    const student = findStudent(c.req.query('accountId') ?? '')
    if (!student) return c.json({ error: 'Student not found' }, 404)
    try {
      const lesson = parseLessonNumber(c.req.query('lesson'))
      return c.json({ files: listLessonFiles(config.adminWorkspacePath, student.id, lesson) })
    } catch {
      return c.json({ error: 'Invalid lesson or student' }, 400)
    }
  })

  app.get('/admin/api/class-files', (c) => {
    let lesson: number
    try {
      lesson = parseLessonNumber(c.req.query('lesson'))
    } catch {
      return c.json({ error: 'Invalid lesson' }, 400)
    }
    const files = new Set(database.listAccounts().flatMap((account) => filesOrNothing(account.id, lesson)))
    return c.json({ files: [...files].sort() })
  })

  app.get('/admin/api/live', (c) => {
    const student = findStudent(c.req.query('accountId') ?? '')
    const file = c.req.query('file') ?? ''
    let lesson: number
    try {
      lesson = parseLessonNumber(c.req.query('lesson'))
      if (!student) throw new Error('Student not found')
      readLessonFile(config.adminWorkspacePath, student.id, lesson, file)
    } catch {
      return c.json({ error: 'Invalid or unavailable file' }, 400)
    }

    audit('admin_live_view_started', { adminId: c.get('admin').id, accountId: student.id, lesson, file })
    return liveStream(c, () => {
      const current = readLessonFile(config.adminWorkspacePath, student.id, lesson, file)
      return { event: 'file', version: `${current.modifiedAt}:${current.size}`, data: current }
    })
  })

  app.get('/admin/api/live-class', (c) => {
    const file = c.req.query('file') ?? ''
    let lesson: number
    try {
      lesson = parseLessonNumber(c.req.query('lesson'))
    } catch {
      return c.json({ error: 'Invalid or unavailable file' }, 400)
    }
    if (!database.listAccounts().some((account) => filesOrNothing(account.id, lesson).includes(file))) {
      return c.json({ error: 'Invalid or unavailable file' }, 400)
    }

    audit('admin_class_view_started', { adminId: c.get('admin').id, lesson, file })
    return liveStream(c, () => {
      const students = database.listAccounts().map((account) => {
        try {
          return { username: account.username, available: true, ...readLessonFile(config.adminWorkspacePath, account.id, lesson, file) }
        } catch {
          return { username: account.username, available: false, content: '', modifiedAt: 0, size: 0 }
        }
      })
      const version = students.map((s) => `${s.username}:${s.modifiedAt}:${s.size}:${s.available}`).join('|')
      return { event: 'class-files', version, data: { students } }
    })
  })

  app.notFound((c) => c.html(wrongPage(), 404))
  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse()
    console.error(error)
    return c.text('Internal server error', 500)
  })
  return app
}

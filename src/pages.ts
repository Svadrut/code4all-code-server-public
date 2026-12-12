import { lessonsForWorkspace } from './lessons.js'
import type { Account } from './database.js'

export const escapeHtml = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

const page = (title: string, content: string, pageClass: string): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#030509">
    <link rel="icon" type="image/png" href="/brand/logo.png">
    <title>${escapeHtml(title)} | Code4All</title>
    <style>
      :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, sans-serif; background: #030509; color: #f8fafc; }
      * { box-sizing: border-box; }
      body { min-height: 100vh; margin: 0; background: radial-gradient(circle at 15% 10%, rgba(56,189,248,.15), transparent 30rem), radial-gradient(circle at 85% 85%, rgba(56,189,248,.08), transparent 28rem), #030509; }
      body::before { position: fixed; inset: 0; pointer-events: none; opacity: .3; background-image: linear-gradient(rgba(255,255,255,.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.025) 1px, transparent 1px); background-size: 44px 44px; content: ""; mask-image: linear-gradient(to bottom, black, transparent 85%); }
      a { color: inherit; }
      .shell { position: relative; z-index: 1; width: min(1120px, calc(100% - 2rem)); margin: 0 auto; padding: 2rem 0 4rem; }
      .brand { display: inline-flex; align-items: center; gap: .8rem; text-decoration: none; }
      .brand img { width: 2.75rem; height: 2.75rem; object-fit: contain; filter: drop-shadow(0 0 12px rgba(56,189,248,.3)); }
      .brand span { font-size: 1.25rem; font-weight: 800; letter-spacing: -.04em; }
      .brand b { color: #38bdf8; }
      .login-logo { display: block; width: min(24rem, 80vw); margin: auto; filter: drop-shadow(0 0 28px rgba(56,189,248,.2)); }
      .panel { border: 1px solid rgba(255,255,255,.11); border-radius: 1.5rem; background: rgba(11,18,33,.86); box-shadow: 0 24px 80px rgba(0,0,0,.45); backdrop-filter: blur(18px); }
      h1 { margin: 0; font-size: clamp(2rem, 5vw, 3.6rem); line-height: 1.02; letter-spacing: -.055em; }
      .button { display: inline-flex; min-height: 2.8rem; align-items: center; justify-content: center; gap: .5rem; padding: .7rem 1.1rem; color: #031019; border: 0; border-radius: 999px; background: #38bdf8; font: inherit; font-size: .9rem; font-weight: 800; text-decoration: none; cursor: pointer; transition: transform .16s ease, background .16s ease; }
      .button:hover { background: #7dd3fc; transform: translateY(-1px); }
      .button.secondary { color: #e6edf8; border: 1px solid rgba(255,255,255,.15); background: rgba(255,255,255,.05); }
      .button.secondary:hover { background: rgba(255,255,255,.1); }
      .auth-layout { display: grid; min-height: calc(100vh - 6rem); grid-template-columns: 1.15fr .85fr; align-items: center; gap: 4rem; }
      .auth-card { padding: clamp(1.5rem, 4vw, 2.5rem); }
      label { display: block; margin-top: 1.15rem; color: #dbe5f4; font-size: .84rem; font-weight: 700; }
      input { width: 100%; margin-top: .45rem; padding: .85rem 1rem; color: #f8fafc; border: 1px solid #35425a; border-radius: .75rem; outline: none; background: #080d17; font: inherit; }
      input:focus { border-color: #38bdf8; box-shadow: 0 0 0 3px rgba(56,189,248,.14); }
      select { width: 100%; margin-top: .45rem; padding: .75rem .85rem; color: #f8fafc; border: 1px solid #35425a; border-radius: .75rem; outline: none; background: #080d17; font: inherit; }
      form .button { width: 100%; margin-top: 1.35rem; }
      .error { margin: 1rem 0 0; padding: .8rem 1rem; color: #fecaca; border: 1px solid rgba(248,113,113,.35); border-radius: .75rem; background: rgba(127,29,29,.24); font-size: .88rem; }
      .topbar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
      .lesson-hero { padding: 5rem 0 2.25rem; }
      .lesson-grid { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 1rem; }
      .lesson { display: flex; min-height: 11rem; flex-direction: column; padding: 1.3rem; }
      .lesson-number { display: grid; width: 2.15rem; height: 2.15rem; place-items: center; color: #38bdf8; border: 1px solid rgba(56,189,248,.35); border-radius: 50%; background: rgba(56,189,248,.08); font-size: .75rem; font-weight: 800; }
      .lesson h2 { margin: 1.15rem 0 .3rem; font-size: 1.1rem; letter-spacing: -.025em; }
      .lesson .button { width: 100%; margin-top: auto; }
      .message { display: grid; min-height: calc(100vh - 6rem); place-items: center; }
      .message .panel { width: min(34rem, 100%); padding: clamp(1.7rem, 5vw, 3rem); text-align: center; }
      .message .brand { margin-bottom: 2rem; }
      .message h1 { font-size: clamp(2rem, 8vw, 3.25rem); }
      .message .lede { margin-right: auto; margin-left: auto; }
      .message-actions { display: flex; justify-content: center; gap: .75rem; margin-top: 1.6rem; }
      .student-management { margin-top: 2rem; }
      .admin-card { padding: 1.25rem; }
      .admin-card h2 { margin: 0 0 1rem; font-size: 1.1rem; }
      .student-list { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: .75rem; }
      .student-row { padding: 1rem; border: 1px solid rgba(255,255,255,.09); border-radius: 1rem; background: rgba(255,255,255,.025); }
      .student-head { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
      .student-name { font-weight: 800; }
      .muted { color: #94a3b8; font-size: .82rem; }
      .status { padding: .2rem .55rem; border-radius: 999px; color: #86efac; background: rgba(22,101,52,.32); font-size: .7rem; font-weight: 800; text-transform: uppercase; }
      .status.disabled { color: #fca5a5; background: rgba(127,29,29,.32); }
      .inline-form { display: grid; grid-template-columns: 1fr auto; gap: .5rem; margin-top: .8rem; }
      .inline-form input, .inline-form .button { min-height: 2.5rem; margin: 0; }
      .viewer-controls { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: .75rem; }
      .viewer-controls label { margin: 0; }
      .viewer-status { min-height: 1.4rem; margin: .8rem 0; color: #94a3b8; font-size: .8rem; }
      .live-code { min-height: 32rem; max-height: 65vh; overflow: auto; margin: 0; padding: 1rem; border: 1px solid #29354a; border-radius: 1rem; background: #050810; color: #dbeafe; font: 13px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; white-space: pre-wrap; tab-size: 4; }
      .notice { margin: 1rem 0; padding: .8rem 1rem; color: #bae6fd; border: 1px solid rgba(56,189,248,.3); border-radius: .75rem; background: rgba(12,74,110,.2); }
      .admin-nav { display: flex; align-items: center; gap: .5rem; margin: 1.5rem 0; }
      .admin-nav a { padding: .55rem .85rem; border: 1px solid rgba(255,255,255,.12); border-radius: .65rem; color: #cbd5e1; text-decoration: none; }
      .admin-nav a.active { color: #fff; border-color: #3994bc; background: rgba(57,148,188,.14); }
      .student-actions { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; margin-top: .8rem; }
      .student-actions form { margin: 0; }
      .student-actions .button { width: 100%; min-height: 2.5rem; margin: 0; }
      .button.danger { color: #fee2e2; border: 1px solid rgba(248,113,113,.5); background: rgba(127,29,29,.28); }
      .create-form { display: grid; grid-template-columns: 1fr 1fr auto; align-items: end; gap: .75rem; }
      .create-form label { margin: 0; }
      .create-form .button { min-height: 2.7rem; margin: 0; }
      .class-viewer { margin-top: 1rem; }
      .class-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 1rem; }
      .student-file { min-width: 0; overflow: hidden; }
      .student-file header { display: flex; justify-content: space-between; gap: .5rem; padding: .7rem .9rem; border-bottom: 1px solid rgba(255,255,255,.09); }
      .student-file pre { min-height: 20rem; max-height: 34rem; margin: 0; overflow: auto; padding: .9rem; color: #dbeafe; background: #050810; font: 12px/1.5 ui-monospace, monospace; white-space: pre-wrap; }
      @media (max-width: 820px) { .auth-layout, .class-grid, .student-list { grid-template-columns: 1fr; gap: 2rem; padding: 4rem 0; } .student-list { gap: .75rem; padding: 0; } .lesson-grid { grid-template-columns: repeat(2,minmax(0,1fr)); } .lesson-hero { padding-top: 3.5rem; } .viewer-controls, .create-form { grid-template-columns: 1fr; } }
      @media (max-width: 540px) { .shell { width: min(100% - 1rem,1120px); padding-top: .75rem; } .lesson-grid { grid-template-columns: 1fr; } .topbar { align-items: flex-start; } .brand span { display: none; } .message-actions { flex-direction: column; } }
    </style>
  </head>
  <body class="${pageClass}">
    <main class="shell">${content}</main>
  </body>
</html>`

const brand = (): string => `<a class="brand" href="/lessons" aria-label="Code4All lessons">
  <img src="/brand/logo.png" alt="">
  <span>Code<b>4</b>All</span>
</a>`

export const loginPage = (error?: string): string => page(
  'Sign in',
  `<div class="auth-layout">
    <section aria-label="Code4All">
      <img class="login-logo" src="/brand/logo.png" alt="Code4All">
    </section>
    <section class="panel auth-card">
      <h1 style="font-size:2rem">Sign in</h1>
      ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
      <form method="post" action="/login">
        <label>Username<input name="username" autocomplete="username" required maxlength="32"></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" required maxlength="1024"></label>
        <button class="button" type="submit">Sign in</button>
      </form>
    </section>
  </div>`,
  'auth-page',
)

export const adminLoginPage = (error?: string): string => page(
  'Admin sign in',
  `<div class="auth-layout">
    <section aria-label="Code4All administration">
      <img class="login-logo" src="/brand/logo.png" alt="Code4All">
    </section>
    <section class="panel auth-card">
      <p class="muted">ADMINISTRATION</p>
      <h1 style="font-size:2rem">Admin sign in</h1>
      ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
      <form method="post" action="/admin/login">
        <label>Admin username<input name="username" autocomplete="username" required maxlength="32"></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" required maxlength="1024"></label>
        <button class="button" type="submit">Sign in</button>
      </form>
    </section>
  </div>`,
  'auth-page',
)

const adminHeader = (adminUsername: string, csrfToken: string, active: 'students' | 'live'): string => `<header class="topbar">
  <div>${brand()}<div class="muted">Signed in as ${escapeHtml(adminUsername)}</div></div>
  <form method="post" action="/admin/logout" style="margin:0">
    <input type="hidden" name="csrfToken" value="${escapeHtml(csrfToken)}">
    <button class="button secondary" type="submit" style="margin:0">Sign out</button>
  </form>
</header>
<nav class="admin-nav" aria-label="Administration">
  <a href="/admin/students" class="${active === 'students' ? 'active' : ''}">Students</a>
  <a href="/admin/live" class="${active === 'live' ? 'active' : ''}">Live lesson</a>
</nav>`

export const adminStudentsPage = (
  accounts: Account[],
  adminUsername: string,
  csrfToken: string,
  message?: string,
): string => {
  const studentRows = accounts.map((account) => `<article class="student-row">
    <div class="student-head">
      <div><div class="student-name">${escapeHtml(account.username)}</div><div class="muted">${escapeHtml(account.id)}</div></div>
      <span class="status${account.enabled ? '' : ' disabled'}">${account.enabled ? 'enabled' : 'disabled'}</span>
    </div>
    <form class="inline-form" method="post" action="/admin/students/${encodeURIComponent(account.id)}/password">
      <input type="hidden" name="csrfToken" value="${escapeHtml(csrfToken)}">
      <input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="1024" placeholder="New password (12+ characters)" required aria-label="New password for ${escapeHtml(account.username)}">
      <button class="button" type="submit">Change</button>
    </form>
    <div class="student-actions">
      <form method="post" action="/admin/students/${encodeURIComponent(account.id)}/${account.enabled ? 'disable' : 'enable'}">
        <input type="hidden" name="csrfToken" value="${escapeHtml(csrfToken)}">
        <button class="button secondary" type="submit">${account.enabled ? 'Disable' : 'Enable'}</button>
      </form>
      <form method="post" action="/admin/students/${encodeURIComponent(account.id)}/delete" data-delete-student="${escapeHtml(account.username)}">
        <input type="hidden" name="csrfToken" value="${escapeHtml(csrfToken)}">
        <input type="hidden" name="confirm" value="delete">
        <button class="button danger" type="submit">Delete &amp; archive</button>
      </form>
    </div>
  </article>`).join('')
  return page(
    'Manage students',
    `${adminHeader(adminUsername, csrfToken, 'students')}
    ${message ? `<p class="notice" role="status">${escapeHtml(message)}</p>` : ''}
    <section class="panel admin-card">
      <h2>Create student</h2>
      <form class="create-form" method="post" action="/admin/students">
        <input type="hidden" name="csrfToken" value="${escapeHtml(csrfToken)}">
        <label>Username<input name="username" required minlength="3" maxlength="32" pattern="[a-zA-Z][a-zA-Z0-9_-]{2,31}"></label>
        <label>Initial password<input name="password" type="password" required minlength="12" maxlength="1024" autocomplete="new-password"></label>
        <button class="button" type="submit">Create</button>
      </form>
    </section>
    <section class="panel admin-card student-management">
      <h2>Students</h2><div class="student-list">${studentRows || '<p class="muted">No student accounts.</p>'}</div>
    </section>
    <script src="/admin/app.js" defer></script>`,
    'admin-page',
  )
}

export const adminLivePage = (adminUsername: string, csrfToken: string): string => {
  const lessonOptions = Array.from({ length: 12 }, (_, index) => `<option value="${index + 1}">Lesson ${index + 1}</option>`).join('')
  return page(
    'Live lesson',
    `${adminHeader(adminUsername, csrfToken, 'live')}
    <section class="panel admin-card">
      <h2>Live lesson viewer</h2>
      <div class="viewer-controls">
        <label>Lesson<select id="viewer-lesson">${lessonOptions}</select></label>
        <label>File<select id="viewer-file" disabled><option>Loading…</option></select></label>
      </div>
      <p id="viewer-status" class="viewer-status" role="status">Loading lesson files…</p>
    </section>
    <section id="class-grid" class="class-grid class-viewer" aria-live="polite"></section>
    <script src="/admin/app.js" defer></script>`,
    'admin-page',
  )
}

export const adminAppScript = (): string => `(() => {
  for (const form of document.querySelectorAll('[data-delete-student]')) {
    form.addEventListener('submit', (event) => {
      const username = form.dataset.deleteStudent;
      if (!window.confirm('Disable ' + username + ' and archive all of their files?')) event.preventDefault();
    });
  }
  const lesson = document.querySelector('#viewer-lesson');
  const file = document.querySelector('#viewer-file');
  const status = document.querySelector('#viewer-status');
  const grid = document.querySelector('#class-grid');
  if (!lesson || !file || !status || !grid) return;
  let events;

  const stop = () => { if (events) { events.close(); events = undefined; } };
  const showError = (message) => { stop(); status.textContent = message; grid.textContent = ''; };

  const watch = () => {
    stop();
    if (!file.value) return;
    const query = new URLSearchParams({ lesson: lesson.value, file: file.value });
    status.textContent = 'Connecting…';
    events = new EventSource('/admin/api/live-class?' + query);
    events.addEventListener('class-files', (event) => {
      const update = JSON.parse(event.data);
      grid.textContent = '';
      for (const student of update.students) {
        const card = document.createElement('article'); card.className = 'panel student-file';
        const header = document.createElement('header');
        const name = document.createElement('b'); name.textContent = student.username;
        const stamp = document.createElement('span'); stamp.className = 'muted'; stamp.textContent = student.available ? new Date(student.modifiedAt).toLocaleTimeString() : 'File unavailable';
        const code = document.createElement('pre'); code.textContent = student.available ? student.content : 'This student does not have this file.';
        header.append(name, stamp); card.append(header, code); grid.append(card);
      }
      status.textContent = 'Live · ' + update.students.length + ' students';
    });
    events.addEventListener('error', () => { status.textContent = 'Connection interrupted; retrying…'; });
    events.addEventListener('viewer-error', (event) => {
      const update = JSON.parse(event.data); showError(update.message || 'File is unavailable.');
    });
  };

  const loadFiles = async () => {
    stop();
    file.disabled = true;
    file.innerHTML = '<option>Loading…</option>';
    grid.textContent = '';
    const query = new URLSearchParams({ lesson: lesson.value });
    try {
      const response = await fetch('/admin/api/class-files?' + query, { headers: { accept: 'application/json' } });
      if (!response.ok) throw new Error('Unable to list files');
      const data = await response.json();
      file.innerHTML = '';
      for (const name of data.files) {
        const option = document.createElement('option'); option.value = name; option.textContent = name; file.append(option);
      }
      file.disabled = data.files.length === 0;
      if (data.files.length) {
        if (data.files.includes('practice.py')) file.value = 'practice.py';
        else if (data.files.includes('practice.ipynb')) file.value = 'practice.ipynb';
        watch();
      } else showError('No viewable files in this lesson.');
    } catch { showError('Unable to load this lesson.'); }
  };

  lesson.addEventListener('change', loadFiles);
  file.addEventListener('change', watch);
  window.addEventListener('beforeunload', stop);
  loadFiles();
})();`

export const lessonsPage = (accountId: string, workspacePath: string): string => {
  const lessons = lessonsForWorkspace(workspacePath)
  const lessonCards = lessons.map((lesson) => {
    const href = `/u/${accountId}/?folder=${encodeURIComponent(lesson.path)}`
    return `<article class="panel lesson">
      <span class="lesson-number">${String(lesson.number).padStart(2, '0')}</span>
      <h2>${lesson.name}</h2>
      <a class="button" href="${href}">Open</a>
    </article>`
  }).join('')

  return page(
    'Lessons',
    `<header class="topbar">${brand()}<a class="button secondary" href="/logout">Sign out</a></header>
    <section class="lesson-hero">
      <h1>Choose a lesson</h1>
    </section>
    <section class="lesson-grid" aria-label="Course lessons">${lessonCards}</section>`,
    'lessons-page',
  )
}

export const wrongPage = (): string => page(
  'Wrong turn',
  `<section class="message">
    <div class="panel">
      ${brand()}
      <h1>Page not found</h1>
      <div class="message-actions"><a class="button" href="/lessons">Go back</a></div>
    </div>
  </section>`,
  'message-page',
)

export const logoutPage = (csrfToken: string): string => page(
  'Sign out',
  `<section class="message">
    <div class="panel">
      ${brand()}
      <h1>Sign out?</h1>
      <div class="message-actions">
        <a class="button secondary" href="/lessons">Cancel</a>
        <form method="post" action="/logout" style="margin:0">
          <input type="hidden" name="csrfToken" value="${escapeHtml(csrfToken)}">
          <button class="button" type="submit" style="margin:0">Sign out</button>
        </form>
      </div>
    </div>
  </section>`,
  'message-page',
)

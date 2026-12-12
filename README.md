# Code4All code-server host

Runs a browser-based VS Code ([code-server](https://github.com/coder/code-server)) for a class of ~15–30 students on a single Linux VPS. Each student gets their own Linux user, a sandboxed code-server process, and 12 lesson folders. Teachers get an admin page for managing students and watching their code live.

No Docker. It's just Caddy, a small Hono app, SQLite and systemd.

## How it works

```
browser ──https──> Caddy ──forward_auth──> Hono app (/auth/check)
                     │
                     └──unix socket──> code-server for that student
```

1. Caddy handles TLS and is the only thing listening publicly.
2. For any `/u/<account-id>/...` request, Caddy first asks the Hono app if the session cookie belongs to that account.
3. If it does, Caddy strips the prefix and proxies to that student's code-server socket.

The Hono app never proxies editor traffic. It only handles login, the lessons page, the admin pages, and yes/no auth checks. The account → socket mapping comes from a generated Caddy routes file, never from request headers.

## Layout

| Path              | What's in it                                                        |
| ----------------- | ------------------------------------------------------------------- |
| `src/app.ts`      | all HTTP routes (student login/lessons, auth check, admin)          |
| `src/auth.ts`     | password hashing, sessions, login rate limiting, path authorization |
| `src/database.ts` | SQLite schema and queries                                           |
| `src/lessons.ts`  | lesson paths, and safe reading of student files for the live view   |
| `src/pages.ts`    | HTML for every page                                                 |
| `src/caddy.ts`    | renders per-account Caddy routes                                    |
| `src/cli.ts`      | root-only admin CLI                                                 |
| `src/demo.ts`     | local demo with real Caddy and code-server                          |
| `deploy/`         | systemd units, env examples, code-server settings, lesson files     |
| `scripts/`        | host install, provisioning, backup/restore, building the rootfs     |

## Development

```sh
bun install
bun run typecheck
bun run test
bun run dev        # http://localhost:3000
```

On NixOS, `better-sqlite3` needs libstdc++:

```sh
LD_LIBRARY_PATH="$(nix build 'nixpkgs#stdenv.cc.cc.lib' --no-link --print-out-paths)/lib" bun run test
```

For a full local demo with Caddy and code-server (prints a login on startup, serves on port 8180, keeps state in `var/demo`):

```sh
nix shell nixpkgs#caddy nixpkgs#code-server -c bun run demo
```

To try the CLI without root, set `CODE4ALL_ALLOW_UNPRIVILEGED_CLI=1` and point `CODE4ALL_DATABASE` at a throwaway file.

## Deploying

Targets Debian/Ubuntu with systemd. You'll need Node 22+, Bun, Caddy, debootstrap, curl and restic. Build on the server itself so the native modules match.

```sh
bun install --frozen-lockfile
bun run test
sudo CODE4ALL_BRAND_SOURCE=/path/to/logo.png scripts/install-host.sh   # logo is optional
```

Then set your domain in `/etc/code4all/caddy.env` and check `/etc/code4all/code4all.env`.

Students' code-server runs inside a shared read-only Debian root. Build it with a pinned code-server release (4.115.0 or newer):

```sh
sudo env CODE_SERVER_VERSION=4.x.y CODE_SERVER_SHA256='<sha256 of the .deb>' \
  scripts/build-rootfs.sh /srv/code4all/rootfs-4.x.y
sudo ln -s /srv/code4all/rootfs-4.x.y /srv/code4all/rootfs
sudo systemctl restart caddy
```

To upgrade later, build a new rootfs next to the old one and switch the symlink. The old one stays around for rollback.

## Managing students

The easiest way is the admin page at `/admin/login`. Create the first admin from the CLI:

```sh
sudo node /opt/code4all-auth/dist/src/cli.js admin create teacher /root/teacher-password
```

From the admin page you can create, enable/disable, reset passwords for, and delete students. The web app runs unprivileged, so creating and deleting are queued and done by a root timer (`code4all-admin-jobs.timer`) a couple of seconds later. Deleted students' files get moved to `/srv/code4all/deleted/`.

The **Live lesson** view shows every student's copy of a file side by side and updates as they type.

The same things can be done from a shell:

```sh
sudo scripts/provision.sh alice 21001     # prompts for a password
sudo scripts/disable.sh alice
sudo node /opt/code4all-auth/dist/src/cli.js account list
sudo node /opt/code4all-auth/dist/src/cli.js account password alice /root/alice-password
```

Password files should be a single line with mode `0600`. Run the CLI with no arguments to see every command.

Because teachers can read student work, mention that in your privacy notice and keep admin accounts to staff.

## Day to day

- **Prewarm:** `code4all-prewarm.timer` starts everyone's IDE before class. Set its time to just before your class starts, then enable it.
- **Backups:** set `RESTIC_REPOSITORY` and `RESTIC_PASSWORD_FILE` and run `scripts/backup.sh` after class. It briefly stops the auth service so the SQLite file is consistent.
- **Restore:** `scripts/restore.sh <new-empty-dir>` restores to a staging directory. Check the UIDs match before copying anything back.

## Security notes

Each code-server runs as `code4all-<account-id>` in a read-only root, with only `/workspace` and `/state` writable. The systemd unit drops all capabilities, blocks privilege escalation and new namespaces, hides other processes and home directories, and caps memory, CPU, tasks and runtime.

It's still process isolation on a shared kernel, not a VM, so keep the host and code-server patched. Before using it with a real class, check that one student can't see another's files and load test with a full class's worth of sessions.

#!/usr/bin/env bash
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run this command as root." >&2
  exit 1
fi

project_root=$(cd "$(dirname "$0")/.." && pwd)
if [[ ! -f $project_root/dist/src/index.js || ! -d $project_root/node_modules ]]; then
  echo "Run bun install and bun run build in the project before installing." >&2
  exit 1
fi
for command in caddy node setfacl systemctl useradd; do
  if ! command -v "$command" >/dev/null; then
    echo "Required command not found: $command" >&2
    exit 1
  fi
done
if ! getent passwd caddy >/dev/null; then
  echo "Install Caddy's system package before running this script." >&2
  exit 1
fi

if ! getent passwd code4all-auth >/dev/null; then
  useradd --system --home-dir /var/lib/code4all-auth --shell /usr/sbin/nologin code4all-auth
fi

install -d -m 0755 /opt/code4all-auth
install -d -m 0755 /opt/code4all-auth/dist /opt/code4all-auth/node_modules /opt/code4all-auth/scripts /opt/code4all-auth/deploy
install -d -m 0755 /opt/code4all-auth/deploy/lessons
cp -a "$project_root/dist/." /opt/code4all-auth/dist/
cp -a "$project_root/node_modules/." /opt/code4all-auth/node_modules/
install -m 0644 "$project_root/package.json" /opt/code4all-auth/package.json
install -m 0755 "$project_root"/scripts/*.sh /opt/code4all-auth/scripts/
install -m 0644 "$project_root/deploy/code-server-settings.json" /opt/code4all-auth/deploy/code-server-settings.json
cp -a "$project_root/deploy/lessons/." /opt/code4all-auth/deploy/lessons/
chown -R root:root /opt/code4all-auth

install -d -m 0755 /etc/code4all
if [[ ! -f /etc/code4all/code4all.env ]]; then
  install -m 0640 "$project_root/deploy/code4all.env.example" /etc/code4all/code4all.env
fi
if [[ ! -f /etc/code4all/caddy.env ]]; then
  install -m 0640 "$project_root/deploy/caddy.env.example" /etc/code4all/caddy.env
fi
# optional: a PNG logo shown on the login page and in the editor
if [[ -n ${CODE4ALL_BRAND_SOURCE:-} ]]; then
  install -m 0644 "$CODE4ALL_BRAND_SOURCE" /etc/code4all/code4all-logo.png
fi
install -d -m 0700 -o code4all-auth -g code4all-auth /var/lib/code4all-auth
install -d -m 0711 /srv/code4all /srv/code4all/workspaces /srv/code4all/state

# Re-running the installer adds any lesson files missing from existing
# workspaces, without touching what students already wrote.
CODE4ALL_APP_DIR=/opt/code4all-auth
# shellcheck source=common.sh
source "$project_root/scripts/common.sh"
for workspace in /srv/code4all/workspaces/*/; do
  [[ -d $workspace ]] && copy_lessons "${workspace%/}" "$(stat -c '%u' "$workspace")" --keep-existing
done

install -m 0644 "$project_root"/deploy/systemd/code4all-* /etc/systemd/system/
install -d -m 0755 /etc/systemd/system/caddy.service.d
install -m 0644 "$project_root/deploy/systemd/caddy-code4all.conf" /etc/systemd/system/caddy.service.d/code4all.conf
install --backup=numbered -m 0644 "$project_root/Caddyfile" /etc/caddy/Caddyfile

set -a
# shellcheck disable=SC1091
source /etc/code4all/code4all.env
set +a
runuser -u code4all-auth -- env CODE4ALL_DATABASE="$CODE4ALL_DATABASE" /usr/bin/node /opt/code4all-auth/dist/src/cli.js account list >/dev/null
/usr/bin/node /opt/code4all-auth/dist/src/cli.js caddy render /etc/code4all/routes.caddy

systemctl daemon-reload
systemctl enable --now code4all-auth.socket code4all-admin-jobs.timer code4all-cleanup.timer
if [[ -f /etc/code4all/caddy.env ]]; then
  set -a
  # shellcheck disable=SC1091
  source /etc/code4all/caddy.env
  set +a
fi
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
echo "Installed the services. Set the real domain in /etc/code4all/caddy.env, then reload Caddy."

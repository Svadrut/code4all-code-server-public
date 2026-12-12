#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=common.sh
source "$(dirname "$0")/common.sh"

: "${RESTIC_REPOSITORY:?Set RESTIC_REPOSITORY to an off-host repository}"
: "${RESTIC_PASSWORD_FILE:?Set RESTIC_PASSWORD_FILE to a root-readable password file}"

systemctl stop code4all-auth.socket code4all-auth.service
trap 'systemctl start code4all-auth.socket' EXIT
restic backup \
  /etc/code4all \
  /etc/caddy/Caddyfile \
  /var/lib/code4all-auth \
  /srv/code4all/workspaces \
  /srv/code4all/state
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune

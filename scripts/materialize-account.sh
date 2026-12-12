#!/usr/bin/env bash
# Creates the Linux user, workspace and IDE service for an account that
# already exists in the database. Called by `code4all admin-jobs process`
# and by provision.sh.
set -euo pipefail
# shellcheck source=common.sh
source "$(dirname "$0")/common.sh"

account_id=${1:-}
uid=${2:-}
if [[ ! $account_id =~ ^u_[a-z0-9]{12}$ || ! $uid =~ ^[0-9]+$ ]] || (( uid < 1000 )); then
  echo "Usage: $0 <account-id> <uid>" >&2
  exit 1
fi

user="code4all-$account_id"
taken() { getent "$1" "$2" >/dev/null; }
if taken passwd "$user" || taken group "$user" || taken passwd "$uid" || taken group "$uid"; then
  echo "Linux user, group, UID or GID is already taken." >&2
  exit 1
fi

groupadd --gid "$uid" "$user"
useradd --uid "$uid" --gid "$uid" --no-create-home --home-dir /workspace --shell /usr/sbin/nologin "$user"

workspace=/srv/code4all/workspaces/$account_id
state=/srv/code4all/state/$account_id
install -d -m 0700 -o "$uid" -g "$uid" "$workspace"
install -d -m 0711 -o "$uid" -g "$uid" "$state"
install -d -m 0700 -o "$uid" -g "$uid" "$state/user-data" "$state/user-data/User" "$state/extensions"

if [[ -n ${CODE4ALL_EXTENSION_TEMPLATE:-} ]]; then
  cp -a "$CODE4ALL_EXTENSION_TEMPLATE/." "$state/extensions/"
  chown -R "$uid:$uid" "$state/extensions"
fi
install -m 0600 -o "$uid" -g "$uid" "$CODE4ALL_APP_DIR/deploy/code-server-settings.json" "$state/user-data/User/settings.json"

copy_lessons "$workspace" "$uid"
systemctl enable --now "code4all-ide@$account_id.service"

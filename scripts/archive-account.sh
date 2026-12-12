#!/usr/bin/env bash
set -euo pipefail

if [[ ${EUID} -ne 0 || $# -ne 1 || ! $1 =~ ^u_[a-z0-9]{12}$ ]]; then
  echo "Usage: $0 <account-id>" >&2
  exit 1
fi
account_id=$1
system_name="code4all-$account_id"
archive_directory="/srv/code4all/deleted/$(date -u +%Y%m%dT%H%M%SZ)-$account_id"

systemctl disable --now "code4all-ide@$account_id.service" 2>/dev/null || true
install -d -m 0700 "$archive_directory"
if [[ -d /srv/code4all/workspaces/$account_id ]]; then
  mv "/srv/code4all/workspaces/$account_id" "$archive_directory/workspace"
fi
if [[ -d /srv/code4all/state/$account_id ]]; then
  mv "/srv/code4all/state/$account_id" "$archive_directory/state"
fi
getent passwd "$system_name" >/dev/null && userdel "$system_name"
getent group "$system_name" >/dev/null && groupdel "$system_name"
echo "Archived $account_id to $archive_directory"

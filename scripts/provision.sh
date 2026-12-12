#!/usr/bin/env bash
# Create a student from the command line. (The admin page does the same thing
# through the admin-jobs queue.)
set -euo pipefail
# shellcheck source=common.sh
source "$(dirname "$0")/common.sh"

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <username> <uid>" >&2
  exit 1
fi
username=$1
uid=$2
if getent passwd "$uid" >/dev/null || getent group "$uid" >/dev/null; then
  echo "UID/GID $uid is already in use." >&2
  exit 1
fi

password_file=$(mktemp)
trap 'shred -u "$password_file" 2>/dev/null || rm -f "$password_file"' EXIT
read -r -s -p "Initial password: " password
echo
printf '%s' "$password" > "$password_file"
unset password

"${CODE4ALL_CLI[@]}" account create "$username" "$uid" "$password_file"
account_id=$("${CODE4ALL_CLI[@]}" account show "$username" --id-only)
"$(dirname "$0")/materialize-account.sh" "$account_id" "$uid"
"${CODE4ALL_CLI[@]}" caddy apply --reload
echo "Provisioned $username."

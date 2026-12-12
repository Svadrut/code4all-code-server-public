#!/usr/bin/env bash
# Disable a student. Their Linux user and files are kept.
set -euo pipefail
# shellcheck source=common.sh
source "$(dirname "$0")/common.sh"

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 <username>" >&2
  exit 1
fi
account_id=$("${CODE4ALL_CLI[@]}" account show "$1" --id-only)
"${CODE4ALL_CLI[@]}" account disable "$1"
systemctl disable --now "code4all-ide@$account_id.service"
"${CODE4ALL_CLI[@]}" caddy apply --reload
echo "Disabled $1."

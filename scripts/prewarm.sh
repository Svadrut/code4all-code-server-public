#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=common.sh
source "$(dirname "$0")/common.sh"

mapfile -t account_ids < <("${CODE4ALL_CLI[@]}" account list --ids-enabled 2>/dev/null)
for account_id in "${account_ids[@]}"; do
  systemctl start "code4all-ide@$account_id.service"
  sleep 5
done

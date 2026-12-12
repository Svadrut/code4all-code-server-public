#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=common.sh
source "$(dirname "$0")/common.sh"

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 <empty-restore-directory>" >&2
  exit 1
fi

restore_directory=$1
if [[ $restore_directory != /* || -e $restore_directory ]]; then
  echo "Restore target must be an absolute path that does not exist." >&2
  exit 1
fi
: "${RESTIC_REPOSITORY:?Set RESTIC_REPOSITORY to the backup repository}"
: "${RESTIC_PASSWORD_FILE:?Set RESTIC_PASSWORD_FILE to its password file}"

install -d -m 0700 "$restore_directory"
restic restore latest --target "$restore_directory"
echo "Restore staged in $restore_directory. Compare the UID map before copying files into place."

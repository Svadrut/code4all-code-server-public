#!/usr/bin/env bash
# Sourced by the other scripts. Loads the deployment env and some helpers.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run this as root." >&2
  exit 1
fi

CODE4ALL_APP_DIR=${CODE4ALL_APP_DIR:-/opt/code4all-auth}
# shellcheck disable=SC2034 # used by the scripts that source this
CODE4ALL_CLI=(/usr/bin/node "$CODE4ALL_APP_DIR/dist/src/cli.js")

# caddy.env is needed too since account changes regenerate and reload Caddy routes
for env_file in "${CODE4ALL_ENV_FILE:-/etc/code4all/code4all.env}" "${CODE4ALL_CADDY_ENV_FILE:-/etc/code4all/caddy.env}"; do
  if [[ -f $env_file ]]; then
    set -a
    # shellcheck disable=SC1090
    source "$env_file"
    set +a
  fi
done

# copy_lessons <workspace-dir> <uid> [--keep-existing]
# Copies each lesson's README and starter file into the workspace. With
# --keep-existing, files the student already has are left alone.
copy_lessons() {
  local workspace=$1 owner=$2 keep=${3:-}
  local lesson dir file
  for lesson in {1..12}; do
    dir="$workspace/code4all-lesson$lesson"
    install -d -m 0700 -o "$owner" -g "$owner" "$dir"
    for file in README.md practice.py practice.ipynb; do
      local source="$CODE4ALL_APP_DIR/deploy/lessons/code4all-lesson$lesson/$file"
      [[ -f $source ]] || continue
      [[ $keep == --keep-existing && -e $dir/$file ]] && continue
      install -m 0644 -o "$owner" -g "$owner" "$source" "$dir/$file"
    done
  done

  # the auth service needs read access for the admin live view
  setfacl -R -m u:code4all-auth:rX "$workspace"
  find "$workspace" -type d -exec setfacl -m d:u:code4all-auth:rX {} +
}

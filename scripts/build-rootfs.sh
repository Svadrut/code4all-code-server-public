#!/usr/bin/env bash
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run this command as root." >&2
  exit 1
fi
if [[ $# -ne 1 ]]; then
  echo "Usage: CODE_SERVER_VERSION=<version> CODE_SERVER_SHA256=<sha256> $0 <new-rootfs-path>" >&2
  exit 1
fi
: "${CODE_SERVER_VERSION:?Set a pinned code-server version such as 4.100.3}"
: "${CODE_SERVER_SHA256:?Set the SHA-256 for the release package}"

target=$1
if [[ $target != /srv/code4all/rootfs* || -e $target ]]; then
  echo "The new root must be a nonexistent path under /srv/code4all/rootfs." >&2
  exit 1
fi
extension_template="/srv/code4all/extension-template-${CODE_SERVER_VERSION}"
if [[ -e $extension_template ]]; then
  echo "The extension template already exists: $extension_template" >&2
  exit 1
fi

case $(dpkg --print-architecture) in
  amd64) release_arch=amd64 ;;
  arm64) release_arch=arm64 ;;
  *) echo "Only amd64 and arm64 hosts are supported." >&2; exit 1 ;;
esac

package_file=$(mktemp --suffix=.deb)
trap 'rm -f "$package_file"' EXIT
release_url="https://github.com/coder/code-server/releases/download/v${CODE_SERVER_VERSION}/code-server_${CODE_SERVER_VERSION}_${release_arch}.deb"
curl --fail --location --output "$package_file" "$release_url"
printf '%s  %s\n' "$CODE_SERVER_SHA256" "$package_file" | sha256sum --check --status

debootstrap --variant=minbase --include=ca-certificates,bash,git,curl,build-essential,locales,python3,python3-pip bookworm "$target" https://deb.debian.org/debian
install -d "$target/workspace" "$target/state"
install -m 0644 "$package_file" "$target/tmp/code-server.deb"
chroot "$target" /bin/bash -c 'dpkg -i /tmp/code-server.deb || apt-get -y -f install'
rm -f "$target/tmp/code-server.deb"
chroot "$target" /usr/bin/apt-get update
chroot "$target" /usr/bin/apt-get install -y --no-install-recommends python3-ipykernel
chroot "$target" /usr/bin/python3 -m pip install --break-system-packages --no-cache-dir ColabTurtlePlus==2.0.2
patch --directory="$target" --strip=1 --forward \
  < "$(dirname "$0")/../deploy/code-server-workbench.patch"
for extension in \
  ms-python.python@2026.4.0 \
  ms-python.debugpy@2026.6.0 \
  ms-python.vscode-python-envs@1.36.0 \
  ms-toolsai.jupyter@2025.9.1; do
  chroot "$target" /usr/bin/code-server \
    --extensions-dir /tmp/code4all-extension-template \
    --install-extension "$extension" --force
done
sed -i 's#/tmp/code4all-extension-template#/extension-template#g' \
  "$target/tmp/code4all-extension-template/extensions.json"
mv "$target/tmp/code4all-extension-template" "$extension_template"
chown -R root:root "$extension_template"
chroot "$target" /usr/bin/code-server --version
echo "Built $target and $extension_template. Review them, then switch the rootfs symlink and CODE4ALL_EXTENSION_TEMPLATE during maintenance."

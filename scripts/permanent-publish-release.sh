#!/usr/bin/env bash
# Sends the release files to the private download server. update.json goes last,
# so nobody is offered a version whose files are still on their way.
set -euo pipefail

target="${1:-aarch64-apple-darwin}"
server="${PERMANENT_SHARE_DOWNLOADS:?Set it to user@host:/path/to/files}"
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
from="${2:-$repo_root/apps/desktop-gpui/target/$target/release/bundle/permanent}"

rsync --archive --chmod=F644 --include='*.dmg' --include='*.app.tar.gz' --exclude='*' "$from/" "$server/"
rsync --chmod=F644 "$from/update.json" "$server/update.json"

#!/usr/bin/env bash
set -euo pipefail

target="${1:-aarch64-apple-darwin}"
signing_dir="${PERMANENT_SIGNING_DIR:-$HOME/permanent-share/signing}"
identity="${PERMANENT_SIGNING_IDENTITY:-Permanent Share Signing}"
keychain="$signing_dir/permanent-share.keychain-db"
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
entitlements="$repo_root/apps/desktop-gpui/packaging/macos/Entitlements.plist"
app="$repo_root/apps/desktop-gpui/target/$target/release/bundle/macos/Permanent Share.app"

cd "$repo_root"
for name in PERMANENT_SHARE_SITE PERMANENT_SHARE_SOURCE; do
	value="${!name:?Set $name for the build and for this script}"
	grep -qF "$value" "apps/desktop-gpui/target/$target/release/cap-gpui" \
		|| { echo "error: the app was built without $name" >&2; exit 1; }
done
if git diff --quiet HEAD -- apps/desktop-gpui/icons; then
	echo "error: the app icons are not in place" >&2
	exit 1
fi
node scripts/bundle-gpui.mjs "$target" --skip-build --bundles app \
	--config '{"bundle":{"createUpdaterArtifacts":false}}'

keychains=()
while IFS= read -r entry; do keychains+=("$entry"); done \
	< <(security list-keychains -d user | sed -E 's/^ *"(.*)"$/\1/')
trap 'security list-keychains -d user -s "${keychains[@]}"' EXIT
security unlock-keychain -p "$(cat "$signing_dir/keychain-password.txt")" "$keychain"
security list-keychains -d user -s "${keychains[@]}" "$keychain"

sign() { codesign --force --timestamp=none --options runtime --keychain "$keychain" --sign "$identity" "$@"; }

while IFS= read -r -d '' library; do sign "$library"; done \
	< <(find "$app/Contents" -type f -name '*.dylib' -print0)
while IFS= read -r -d '' framework; do sign "$framework"; done \
	< <(find "$app/Contents/Frameworks" -maxdepth 1 -name '*.framework' -print0)
for helper in "$app/Contents/MacOS/"*; do
	[[ "$(basename "$helper")" == "Cap" ]] || sign --entitlements "$entitlements" "$helper"
done
sign --entitlements "$entitlements" "$app"
codesign --verify --deep --strict "$app"
codesign -d -r- "$app" 2>&1 | tail -1
echo "Signed $app"

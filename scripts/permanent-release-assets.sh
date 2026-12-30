#!/usr/bin/env bash
# Makes the files of a GitHub Release from the signed app: the first-install
# .dmg, the updater archive with its signature, and the update.json our site reads.
set -euo pipefail

target="${1:-aarch64-apple-darwin}"
notes_file="${2:-}"
signing_dir="${PERMANENT_SIGNING_DIR:-$HOME/permanent-share/signing}"
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
bundle="$repo_root/apps/desktop-gpui/target/$target/release/bundle"
app="$bundle/macos/Permanent Share.app"
out="$bundle/permanent"
repository="https://github.com/p3rmanent/permanent-share"

[[ -z "$notes_file" ]] || notes_file="$(cd "$(dirname "$notes_file")" && pwd)/$(basename "$notes_file")"
cd "$repo_root/apps/desktop-gpui"
codesign --verify --deep --strict "$app"
version="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist")"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "error: bad version $version" >&2; exit 1; }

rm -rf "$out"
mkdir -p "$out/dmg"
archive="$out/Permanent-Share-$version.app.tar.gz"
dmg="$out/Permanent-Share-$version.dmg"

COPYFILE_DISABLE=1 tar -C "$bundle/macos" -czf "$archive" "Permanent Share.app"
TAURI_SIGNING_PRIVATE_KEY="$(cat "$signing_dir/updater.key")" \
	TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(cat "$signing_dir/updater-password.txt")" \
	bunx tauri signer sign "$archive" > /dev/null

ditto "$app" "$out/dmg/Permanent Share.app"
ln -s /Applications "$out/dmg/Applications"
hdiutil create -quiet -volname "Permanent Share" -srcfolder "$out/dmg" -format UDZO "$dmg"
rm -rf "$out/dmg"

VERSION="$version" ARCHIVE="$archive" NOTES_FILE="$notes_file" REPOSITORY="$repository" \
	node -e '
const fs = require("node:fs");
const path = require("node:path");
const { VERSION, ARCHIVE, NOTES_FILE, REPOSITORY } = process.env;
const release = {
	version: VERSION,
	url: `${REPOSITORY}/releases/download/v${VERSION}/${path.basename(ARCHIVE)}`,
	signature: fs.readFileSync(`${ARCHIVE}.sig`, "utf8").trim(),
	notes: NOTES_FILE ? fs.readFileSync(NOTES_FILE, "utf8").trim() : "",
};
fs.writeFileSync(path.join(path.dirname(ARCHIVE), "update.json"), `${JSON.stringify(release, null, "\t")}\n`);
'
ls -l "$out"

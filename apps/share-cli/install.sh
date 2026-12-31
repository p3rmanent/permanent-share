#!/bin/bash
set -euo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
home="${PERMANENT_SHARE_HOME:-$HOME/.permanent-share}"
links="${PERMANENT_SHARE_BIN:-$HOME/.local/bin}"
app="$home/app"
libraries="Frameworks/Spacedrive.framework/Libraries"

if [ "$(uname)" != "Darwin" ]; then
	echo "This installer is for macOS." >&2
	exit 1
fi
if [ -z "${PERMANENT_SHARE_SITE:-}" ]; then
	echo "Set PERMANENT_SHARE_SITE to the address of your site first." >&2
	exit 1
fi
if [ ! -d "$repo/target/native-deps" ] || [ ! -d "$repo/target/$libraries" ]; then
	echo "The video libraries are missing. Run 'bun install && bun run cap-setup' in $repo first." >&2
	exit 1
fi

for name in permanent-share pshare; do
	link="$links/$name"
	if [ -e "$link" ] && [ "$(readlink "$link" || true)" != "$app/bin/permanent-share" ]; then
		echo "$link already exists and is something else. Nothing was changed." >&2
		exit 1
	fi
done

(cd "$repo" && cargo build --release -p permanent-share-cli)

mkdir -p "$links"
mkdir -p -m 700 "$home"
new="$(mktemp -d "$home/app.XXXXXX")"
trap 'rm -rf "$new"' EXIT
mkdir -p "$new/bin" "$new/$libraries"
cp "$repo/target/release/permanent-share" "$new/bin/"

copy_libraries() {
	local name
	otool -L "$1" | sed -nE 's#^[[:space:]]+@(executable_path|loader_path)/([^ ]*/)?([^ /]+) .*#\3#p' | while read -r name; do
		if [ ! -e "$new/$libraries/$name" ]; then
			cp -L "$repo/target/$libraries/$name" "$new/$libraries/$name"
			copy_libraries "$new/$libraries/$name"
		fi
	done
}
copy_libraries "$new/bin/permanent-share"
"$new/bin/permanent-share" --version

rm -rf "$app"
mv "$new" "$app"
trap - EXIT
ln -sfn "$app/bin/permanent-share" "$links/permanent-share"
ln -sfn "$app/bin/permanent-share" "$links/pshare"
echo "Installed permanent-share and pshare in $links"
case ":$PATH:" in
	*":$links:"*) ;;
	*) echo "Add $links to your PATH to use them." ;;
esac

#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
if [[ -n "$(git status --porcelain -- .)" ]]; then
	echo "Commit your changes first: the public repo must match what is running." >&2
	exit 1
fi
git fetch -q origin permanent
if [[ "$(git rev-parse HEAD)" != "$(git rev-parse origin/permanent)" ]]; then
	echo "Deploy only from the latest pushed commit on the permanent branch." >&2
	exit 1
fi
vercel deploy --prod --yes --scope permanent-dev

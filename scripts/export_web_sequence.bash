#!/usr/bin/env bash
# Exports the Sequence of Play reference card to the web game.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
typst compile --root . --ppi 480 typst/outputs/sequence-of-play.typ "$tmp/sequence.png"
cwebp -quiet -q 90 "$tmp/sequence.png" -o web/public/cards/sequence-of-play.webp

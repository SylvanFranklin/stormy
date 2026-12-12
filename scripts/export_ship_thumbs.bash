#!/usr/bin/env bash
# Mono ship sheets (ship.typ style=mono): gray page, no ship art, gray ship at top left, monospace.
# Usage: scripts/export_ship_thumbs.bash OUT_DIR   (writes ship-thumb-N.svg and .png, one per hero)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:?usage: export_ship_thumbs.bash OUT_DIR}"
mkdir -p "$OUT"
MONO="$ROOT/output/ship-mono.png"
trap 'rm -f "$MONO"' EXIT
magick "$ROOT/typst/assets/art/ship-gray.png" -channel RGB -colorspace Gray +level 45%,80% "$MONO"
cp "$MONO" "$OUT/ship-mono.png"
for fmt in svg png; do
  typst compile --root "$ROOT" --input web=true --input style=mono --ppi 120 "$ROOT/typst/outputs/ship.typ" "$OUT/ship-thumb-{p}.$fmt"
done

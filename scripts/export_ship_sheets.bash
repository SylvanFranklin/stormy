#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT
OUT="$ROOT/web/public/assets/ship-sheets"
mkdir -p "$OUT"
typst compile --root "$ROOT" --input web=true --ppi 120 "$ROOT/typst/outputs/ship.typ" "$TEMP_DIR/sheet-{p}.png"
# Keep this order in sync with typst/lib/heroes.typ.
colors=(red green blue yellow purple olive wine)
for i in "${!colors[@]}"; do
  cwebp -quiet -q 85 "$TEMP_DIR/sheet-$((i + 1)).png" -o "$OUT/${colors[$i]}.webp"
done
# The last page is the gray ship with an empty sail, for "Random hero" on the hero selection.
cwebp -quiet -q 85 "$TEMP_DIR/sheet-$((${#colors[@]} + 1)).png" -o "$OUT/random.webp"

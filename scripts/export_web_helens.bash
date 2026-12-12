#!/usr/bin/env bash
# Export the distinct reverse sides of the Helen and princess tokens, and the shared face-down token.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT
OUT="$ROOT/web/public/assets/tokens"
mkdir -p "$OUT"
typst compile --root "$ROOT" --ppi 240 "$ROOT/typst/outputs/helen-backs-web.typ" "$TEMP_DIR/helen-{p}.png"
names=(illusion helen princess-1 princess-2 princess-3 princess-4)
pages=(1 6 7 8 9 10)
for i in "${!names[@]}"; do
  cwebp -quiet -q 85 "$TEMP_DIR/helen-${pages[$i]}.png" -o "$OUT/helen-${names[$i]}.webp"
done
# The face-down Helen token shown on the board, palace, and ships.
typst compile --root "$ROOT" --ppi 160 "$ROOT/typst/outputs/helen-web.typ" "$TEMP_DIR/helen-back.png"
cwebp -quiet -q 85 "$TEMP_DIR/helen-back.png" -o "$OUT/helen-back.webp"

#!/usr/bin/env bash
# Export player ships, storm, and individual player markers from Typst.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT
OUT="$ROOT/web/public/assets/tokens"
mkdir -p "$OUT"
typst compile --root "$ROOT" --input export=true --ppi 120 "$ROOT/typst/outputs/tokens.typ" "$TEMP_DIR/token-{p}.png"
# Use larger images for player tokens so they stay clear when the game enlarges them.
typst compile --root "$ROOT" --input export=true --ppi 360 "$ROOT/typst/outputs/tokens.typ" "$TEMP_DIR/large-{p}.png"
# Keep this order in sync with the playable heroes in typst/lib/heroes.typ.
colors=(red green blue yellow purple olive wine)
names=()
for kind in ship ally sacked fame; do for color in "${colors[@]}"; do names+=("$kind-$color"); done; done
names+=(storm hidden-square storm-no-direction)
# The hero emblems (fame tokens without the label) for the hero selection; "random" is the gray one.
for color in "${colors[@]}" random; do names+=("emblem-$color"); done
for i in "${!names[@]}"; do
  case "${names[$i]}" in
    storm|storm-no-direction|hidden-square) source=token ;;
    *) source=large ;;
  esac
  cwebp -quiet -q 85 "$TEMP_DIR/$source-$((i + 1)).png" -o "$OUT/${names[$i]}.webp"
done

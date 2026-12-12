#!/usr/bin/env bash
# Tray cards display at up to 90 CSS pixels. Allow three image pixels per CSS pixel.
set -euo pipefail
cd "$(dirname "$0")/../web/public"
for card in cards/{combat,helen-year,hospitality,theme}/back.webp cards/voyage/back-{winter,spring,summer,autumn}.webp cards/sequence-of-play.webp; do
  target="tray/${card#cards/}"
  mkdir -p "$(dirname "$target")"
  cwebp -quiet -resize 270 0 -q 85 "$card" -o "$target"
done

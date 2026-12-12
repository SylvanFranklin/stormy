#!/usr/bin/env bash
# Exports the Delay card face and its Delay II back to the web game, at the size of the Voyage card images.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
typst compile --root . --input delay-mode=card --ppi 200 typst/outputs/delay.typ "$tmp/delay.png"
cwebp -quiet -q 90 "$tmp/delay.png" -o web/public/cards/voyage/delay.webp
typst compile --root . --input delay-mode=card-back --ppi 200 typst/outputs/delay.typ "$tmp/delay-back.png"
cwebp -quiet -q 90 "$tmp/delay-back.png" -o web/public/cards/voyage/delay-back.webp

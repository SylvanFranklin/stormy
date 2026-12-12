#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p web/public/card-previews
for deck in theme voyage hospitality; do
  typst compile --root . --input "$deck-mode=grid" "typst/outputs/$deck.typ" "web/public/card-previews/$deck.pdf"
done

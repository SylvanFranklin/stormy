#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT
OUT="$ROOT/web/public/assets/tokens"
mkdir -p "$OUT"

# Keep the existing URLs for live games; export the other weights for later use.
for name in swept heavy medium light; do
  case "$name" in
    heavy) output=damage ;;
    swept) output=swept ;;
    *) output="damage-$name" ;;
  esac
  typst compile --root "$ROOT" --ppi 240 --input damage-mode=web --input "damage-name=$name" \
    "$ROOT/typst/outputs/damage-tokens.typ" "$TEMP_DIR/$name.png"
  cwebp -quiet -q 85 "$TEMP_DIR/$name.png" -o "$OUT/$output.webp"
done

# The web game draws damage weights from the same bowl quantities as the physical game.
python3 - "$ROOT/data/damage-tokens.csv" "$ROOT/web/src/damage-tokens.json" "$ROOT/web/src/damage-pairs.json" <<'PY'
import csv, json, sys
from collections import Counter
from pathlib import Path
source, target, pairs_target = map(Path, sys.argv[1:])
images = {'heavy': '/assets/tokens/damage.webp', 'medium': '/assets/tokens/damage-medium.webp', 'light': '/assets/tokens/damage-light.webp'}
with source.open(newline='', encoding='utf-8-sig') as f:
    rows = [{k.strip(): (v or '').strip() for k, v in row.items()} for row in csv.DictReader(f)]
counts = Counter()
for row in rows:
    front, back = row['Front'].lower(), row['Back'].lower()
    quantity = int(row['Quantity'])
    for weight in {front, back} - {'swept'}:
        counts[weight] += quantity
bowl = [{'weight': weight, 'quantity': counts[weight], 'image': images[weight]}
        for weight in ('heavy', 'medium', 'light') if counts[weight] > 0]
if not bowl:
    raise SystemExit('data/damage-tokens.csv has no damage tokens')
target.write_text(json.dumps(bowl, indent=2) + '\n')
pairs = [{'front': row['Front'].lower(), 'back': row['Back'].lower(), 'quantity': int(row['Quantity'])}
         for row in rows]
pairs_target.write_text(json.dumps(pairs, indent=2) + '\n')
PY

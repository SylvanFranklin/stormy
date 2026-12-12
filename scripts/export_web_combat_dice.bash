#!/usr/bin/env bash
# Export each combat die face as a PNG for the web, plus a catalog of the faces.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT
SOURCE="$ROOT/typst/outputs/combat-dice.typ"
OUT="$ROOT/web/public/assets/combat-dice"
rm -rf "$OUT"
mkdir -p "$OUT"
typst compile --root "$ROOT" --input layout=faces --ppi 240 "$SOURCE" "$TEMP_DIR/face-{0p}.png"
typst query --root "$ROOT" --input layout=faces "$SOURCE" "<die-face>" --field value > "$TEMP_DIR/faces.json"
python3 - "$TEMP_DIR" "$OUT" "$ROOT/web/src/combat-dice.json" <<'PYCODE'
import json, shutil, sys
from pathlib import Path
temp, out, catalog = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
faces = json.loads((temp / 'faces.json').read_text())
pages = sorted(temp.glob('face-*.png'))
assert len(pages) == len(faces), f'{len(pages)} pages for {len(faces)} faces'
for page, face in zip(pages, faces):
    name = f"die-{face['die']}-{face['color'].replace(' ', '-')}-{face['face'].lower()}.png"
    shutil.copy(page, out / name)
    face['path'] = f'/assets/combat-dice/{name}'
catalog.write_text(json.dumps(faces, indent=2) + '\n')
PYCODE

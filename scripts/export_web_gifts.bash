#!/usr/bin/env bash
# Export both sides of each paired gift token.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT
mkdir -p "$ROOT/web/public/gifts-v2"
typst compile --root "$ROOT" --ppi 240 "$ROOT/typst/outputs/gift-web.typ" "$TEMP_DIR/gift-{p}.png"
python3 - "$TEMP_DIR" "$ROOT" <<'PY'
import subprocess, sys
from pathlib import Path
source, root = map(Path, sys.argv[1:])
pages = sorted(source.glob('gift-*.png'), key=lambda p: int(p.stem.split('-')[-1]))
if len(pages) % 2:
    raise SystemExit('Gift export must have paired front and back pages')
for i in range(len(pages) // 2):
    for side, image in zip(('front', 'back'), pages[i * 2:i * 2 + 2]):
        name = f'{i + 1:03}-{side}.webp'
        subprocess.run(['cwebp', '-quiet', '-q', '85', str(image), '-o', str(root / 'web/public/gifts-v2' / name)], check=True)
PY
python3 "$ROOT/scripts/export_web_gift_catalog.py"
python3 "$ROOT/scripts/export_web_gift_stacks.py"

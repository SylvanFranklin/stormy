#!/usr/bin/env python3
"""Render every scalable gift's highlighted scoring levels for live play."""
import json
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    catalog = json.loads((ROOT / 'web/gifts.json').read_text())
    faces = {face['key']: face for gift in catalog for face in gift['stacking'].values() if face}
    with tempfile.TemporaryDirectory() as temporary:
        for face in faces.values():
            for count, path in enumerate(face['images'], 1):
                image = Path(temporary) / 'gift.png'
                output = ROOT / 'web/public' / path.lstrip('/')
                output.parent.mkdir(parents=True, exist_ok=True)
                subprocess.run([
                    'typst', 'compile', '--root', str(ROOT), '--ppi', '240',
                    '--input', 'gift-mode=web', '--input', f"gift-slug={face['key']}",
                    '--input', f'gift-stack-count={count}',
                    str(ROOT / 'typst/outputs/gift.typ'), str(image),
                ], check=True)
                subprocess.run(['cwebp', '-quiet', '-q', '85', str(image), '-o', str(output)], check=True)


if __name__ == '__main__':
    main()

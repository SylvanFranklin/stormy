#!/usr/bin/env python3
"""Compile expert tokens and export the catalog used by hospitality encounters."""
import csv
import json
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    with (ROOT / 'data/experts.csv').open(newline='', encoding='utf-8-sig') as source:
        experts = [row for row in csv.DictReader(source) if row['NAME'].strip()]
    destination = ROOT / 'web/public/experts'
    destination.mkdir(parents=True, exist_ok=True)
    catalog = []
    with tempfile.TemporaryDirectory() as temporary:
        subprocess.run(['typst', 'compile', '--root', str(ROOT), '--ppi', '240',
                        str(ROOT / 'typst/outputs/experts-web.typ'),
                        str(Path(temporary) / 'expert-{p}.png')], check=True)
        for index, row in enumerate(experts, 1):
            name = row['NAME'].strip()
            slug = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')
            filename = f'{slug}.webp'
            subprocess.run(['cwebp', '-quiet', '-q', '85',
                            str(Path(temporary) / f'expert-{index}.png'),
                            '-o', str(destination / filename)], check=True)
            image = f'/experts/{filename}'
            catalog.append({'name': name, 'kind': 'expert', 'front': image, 'back': image,
                            'weights': {'front': 'medium', 'back': 'medium'},
                            'fame': {'front': 0, 'back': 0},
                            'themeFame': {'front': 0, 'back': 0}})
    (ROOT / 'web/experts.json').write_text(json.dumps(catalog, indent=2) + '\n')


if __name__ == '__main__':
    main()

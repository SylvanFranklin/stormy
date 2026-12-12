#!/usr/bin/env python3
"""Refresh web theme images and schedule metadata from the Typst source data."""
import csv
import json
import subprocess
import tempfile
from pathlib import Path
from export_card_pngs import ROOT, export_deck, parse_count, slug

with tempfile.TemporaryDirectory(prefix='stormy-web-themes-') as tmp:
    directory = Path(tmp)
    export_deck('theme', directory, 240)
    output = ROOT / 'web/public/cards/theme'
    output.mkdir(parents=True, exist_ok=True)
    for old in output.glob('*.webp'):
        old.unlink()
    for image in (directory / 'theme').glob('*.png'):
        subprocess.run(['cwebp', '-quiet', '-q', '85', str(image), '-o', str(output / (image.stem + '.webp'))], check=True)

cards = {}
with (ROOT / 'data/themes.csv').open(newline='', encoding='utf-8-sig') as source:
    for row in csv.DictReader(source):
        name = row['NAME'].strip()
        if name in {'OUTTAKES', 'GRAND TOTAL'}:
            break
        for _ in range(parse_count(row['COUNT'])):
            path = f'/cards/theme/{len(cards)+1:03d}-{slug(name)}.webp'
            cards[path] = list(dict.fromkeys(
                value.strip().lower().replace(' ', '-')
                for value in (row['SCHEDULE'], row['SCHEDULE-2']) if value.strip()
            ))
catalog_path = ROOT / 'web/cards.json'
catalog = json.loads(catalog_path.read_text())
catalog['theme'] = list(cards)
catalog_path.write_text(json.dumps(catalog, indent=2) + '\n')
(ROOT / 'web/src/theme-schedules.json').write_text(json.dumps(cards, indent=2) + '\n')

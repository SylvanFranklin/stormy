#!/usr/bin/env python3
"""Refresh web hospitality cards, catalog, and rules from the Typst data."""
import json
import subprocess
import tempfile
from pathlib import Path

from export_card_pngs import ROOT, export_deck

with tempfile.TemporaryDirectory(prefix='stormy-web-hospitality-') as tmp:
    directory = Path(tmp)
    export_deck('hospitality', directory, 240)
    images = sorted((directory / 'hospitality').glob('*.png'))
    output = ROOT / 'web/public/cards/hospitality'
    output.mkdir(parents=True, exist_ok=True)
    converted = directory / 'webp'
    converted.mkdir()
    for image in images:
        subprocess.run(['cwebp', '-quiet', '-q', '85', str(image), '-o', str(converted / (image.stem + '.webp'))], check=True)
    for old in output.glob('*.webp'):
        old.unlink()
    for image in converted.glob('*.webp'):
        image.replace(output / image.name)

catalog_path = ROOT / 'web/cards.json'
catalog = json.loads(catalog_path.read_text())
catalog['hospitality'] = [f'/cards/hospitality/{image.stem}.webp' for image in images if image.stem != 'back']
catalog_path.write_text(json.dumps(catalog, indent=2) + '\n')
subprocess.run(['python3', str(ROOT / 'scripts/export_hospitality_data.py')], check=True)

#!/usr/bin/env python3
"""Refresh the Helen Year card images and web catalog."""
import json
import subprocess
import tempfile
from pathlib import Path
from export_card_pngs import ROOT, export_deck

with tempfile.TemporaryDirectory(prefix='stormy-web-helen-year-') as tmp:
    directory = Path(tmp)
    export_deck('helen-year', directory, 240)
    output = ROOT / 'web/public/cards/helen-year'
    output.mkdir(parents=True, exist_ok=True)
    for old in output.glob('*.webp'):
        old.unlink()
    for image in (directory / 'helen-year').glob('*.png'):
        subprocess.run(['cwebp', '-quiet', '-q', '85', str(image), '-o', str(output / (image.stem + '.webp'))], check=True)
    catalog_path = ROOT / 'web/cards.json'
    catalog = json.loads(catalog_path.read_text())
    catalog['helen-year'] = [f'/cards/helen-year/{image.stem}.webp' for image in sorted((directory / 'helen-year').glob('[0-9]*.png'))]
    catalog_path.write_text(json.dumps(catalog, indent=2) + '\n')

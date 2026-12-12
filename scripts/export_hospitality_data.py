#!/usr/bin/env python3
"""Export hospitality rules alongside the previously exported card images."""
import csv
import json
import re
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
catalog = json.loads((ROOT / 'web/cards.json').read_text())['hospitality']
rows = []
with (ROOT / 'data/hospitality.csv').open(encoding='utf-8-sig', newline='') as source:
    for row in csv.DictReader(source):
        if not row['body-text'].strip():
            continue
        for _ in range(int(float(row.get('count') or '0'))):
            card = {'name': row['name'].strip(), 'gifts': row['gifts'].strip(), 'text': row['body-text'].strip()}
            if row['kind'].strip().lower() == 'expert':
                card['expert'] = card['name']
            rows.append(card)
if len(rows) != len(catalog):
    raise ValueError('Hospitality source rows do not match the card exports; regenerate cards first')
for path, row in zip(catalog, rows):
    slug = re.sub(r'[^a-z0-9]+', '-', row['name'].lower()).strip('-')
    if not Path(path).stem.endswith('-' + slug):
        raise ValueError(f"Card image does not match source row: {path} / {row['name']}")
output = {path: row for path, row in zip(catalog, rows)}
(ROOT / 'web/src/hospitality-data.json').write_text(json.dumps(output, indent=2) + '\n')

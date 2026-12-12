#!/usr/bin/env python3
"""Export the hero catalog for the web hero selection screen."""
import csv
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
ENTRY = re.compile(r'\(name: "([^"]+)", key: "([^"]+)", color: "([^"]+)".*playable: (true|false)\)')
web = {name: (key, color, playable == 'true') for name, key, color, playable in ENTRY.findall((ROOT / 'typst/lib/heroes.typ').read_text())}
heroes = []
with open(ROOT / 'data/heros.csv', newline='', encoding='utf-8-sig') as source:
    for row in csv.DictReader(source):
        key, color, playable = web[row['name']]
        heroes.append({
            'name': row['name'], 'key': key, 'color': color, 'playable': playable, 'title': row['title'],
            'diplomacy': int(row['diplomacy'] or 0), 'sack': int(row['sack-palace'] or 0),
            'diplomacyGifts': int(row['diplomacy-gifts'] or 0), 'hospitalityGifts': int(row['hospitality-gifts'] or 0),
            'sackGifts': int(row['sack-gifts'] or 0), 'ability': row['custom-ability'],
        })
(ROOT / 'web/src/heroes.json').write_text(json.dumps(heroes, indent=2, ensure_ascii=False) + '\n')

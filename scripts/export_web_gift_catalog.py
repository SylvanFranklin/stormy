#!/usr/bin/env python3
"""Export gift image paths and the printed weight and fame of each side."""
import csv
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
with (root / 'data/gifts.csv').open(newline='', encoding='utf-8') as source:
    rows = [row for row in csv.DictReader(source) if row['Gift/Commod'] in ('G', 'U', 'C', 'O') or row['name'].strip().upper() == 'BABOON']
by_name = {row['name'].strip().lower(): row for row in rows}

def weight(name):
    row = by_name[name.strip().lower()]
    code = 'L' if name.strip().lower() == 'cat' else 'M' if name.strip().lower() == 'baboon' else row['cargo-type'].strip()[-1:]
    return {'H': 'heavy', 'M': 'medium', 'L': 'light'}[code]

def fame(name):
    value = by_name[name.strip().lower()]['fame 1'].strip().rstrip('*')
    return float(value) if value and '/' not in value else 0

def combat_role(name):
    # The sub-ring column marks weapons (w) and armor (a, or r for shields) used in trial combat.
    row = by_name.get(name.strip().lower())
    code = row['sub-ring'].strip().lower() if row else ''
    return 'weapon' if code == 'w' else 'armor' if code in ('a', 'r') else None

def stacking(name):
    row = by_name[name.strip().lower()]
    if not row['fame 2'].strip():
        return None
    values = [float(row[f'fame {count}']) for count in range(1, 5) if row[f'fame {count}'].strip()]
    if len(values) < 2:
        return None
    slug = name.strip().lower().replace(' ', '-')
    return {'key': slug, 'name': name.strip().title(), 'values': values,
            'images': [f'/assets/gift-stacks/{slug}-{count}.webp' for count in range(1, len(values) + 1)]}

with (root / 'data/gift-pairs.csv').open(newline='', encoding='utf-8') as source:
    pairs = list(csv.DictReader(source))
gifts = []
for index, pair in enumerate(pairs, 1):
    kind = pair['back-kind']
    known_back = kind in ('gift', 'self') or kind == 'art' and pair['back-name'].strip().lower() in by_name
    back_weight = weight(pair['back-name']) if known_back else 'heavy' if kind in ('soldier', 'art') else None
    back_fame = fame(pair['back-name']) if known_back else 2 if kind == 'soldier' else 0
    gifts.append({'front': f'/gifts-v2/{index:03}-front.webp', 'back': f'/gifts-v2/{index:03}-back.webp',
                  'names': {'front': pair['front-name'].title(), 'back': pair['back-name'].title()},
                  'stacking': {'front': stacking(pair['front-name']), 'back': stacking(pair['back-name']) if kind in ('gift', 'self') else None},
                  'allianceCategories': {'front': by_name[pair['front-name'].strip().lower()]['alliance categ'].strip(), 'back': by_name[pair['back-name'].strip().lower()]['alliance categ'].strip() if kind in ('gift', 'self') else ''},
                  'weights': {'front': weight(pair['front-name']), 'back': back_weight},
                  'combatRoles': {'front': combat_role(pair['front-name']), 'back': combat_role(pair['back-name']) if kind in ('gift', 'self') else None},
                  'fame': {'front': fame(pair['front-name']), 'back': back_fame},
                  'themeFame': {'front': 3 if pair['front-name'].strip().upper() == 'GOAT' else fame(pair['front-name']), 'back': 3 if kind in ('gift', 'self') and pair['back-name'].strip().upper() == 'GOAT' else back_fame}})
(root / 'web/gifts.json').write_text(json.dumps(gifts, indent=2) + '\n')

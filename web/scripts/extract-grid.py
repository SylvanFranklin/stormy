#!/usr/bin/env python3
"""Infer the board's circular lattice and navigable connections from the raster artwork.

Requires Pillow and numpy. Re-run after updating the board or palace marker layer.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
img = np.asarray(Image.open(ROOT / 'public/assets/board.png').convert('RGB')).astype(float)
h, w = img.shape[:2]
sites = json.loads((ROOT / 'src/board-sites.json').read_text())
if (w, h) != (sites['width'], sites['height']):
    raise ValueError('Board and site layers must have matching dimensions')
# Blue sea, including pale coastal shallows; excludes cream land and dark text.
water = (img[:, :, 2] > img[:, :, 0] * 1.05) & (img[:, :, 2] > img[:, :, 1] * 1.02) & (img[:, :, 1] > img[:, :, 0] * 1.08)
Y, X = np.ogrid[-16:17, -16:17]
disk = X * X + Y * Y < 16 * 16
nodes = {}
for row in range(15):
    for col in range(22):
        x = 34.4059 + 83.6207 * col - .1866 * row
        y = 50.4467 - .1404 * col + 84.1434 * row
        if not (20 <= x < w - 20 and 20 <= y < h - 20):
            continue
        ix, iy = round(x), round(y)
        sea = water[iy-16:iy+17, ix-16:ix+17][disk].mean() >= .5
        palace = any((p['x'] - x)**2 + (p['y'] - y)**2 < 30**2 for p in sites['layers']['palace']) or (col, row) == (12, 13)
        if sea or palace or (col, row) in {(0, 3), (0, 4), (5, 11)}:
            nodes[(col, row)] = {'id': f'{col},{row}', 'col': col, 'row': row, 'x': round(x, 2), 'y': round(y, 2), 'palace': palace}

def water_patch(x, y):
    x, y = round(x), round(y)
    return water[y-4:y+5, x-4:x+5].mean()

edges = []
for (col, row), a in nodes.items():
    for dx, dy in [(1, 0), (0, 1), (1, 1), (-1, 1)]:
        b = nodes.get((col+dx, row+dy))
        if not b:
            continue
        # Ignore the quarter next to a palace; the printed icon covers that part of the sea.
        samples = [t for t in (.2, .4, .6, .8) if not (a['palace'] and t < .3) and not (b['palace'] and t > .7)]
        if all(water_patch(a['x']+(b['x']-a['x'])*t, a['y']+(b['y']-a['y'])*t) >= .32 for t in samples):
            edges.append([a['id'], b['id']])
# Icons and the sea boundary obscure these printed connections in the raster.
for edge in [['1,10', '1,11'], ['4,10', '5,11'], ['5,10', '5,11'], ['18,4', '19,3'], ['18,7', '19,7'], ['18,7', '18,8']]:
    if edge not in edges and edge[::-1] not in edges:
        edges.append(edge)
# The Thebes destination is the winged circle above its palace.
# Nerabos sits just across the coastline from its neighboring sea circle.
# The palace illustration obscures that coastal connection in the raster.
if (19, 1) in nodes and (20, 1) in nodes and ['19,1', '20,1'] not in edges:
    edges.append(['19,1', '20,1'])
output = {'width': w, 'height': h, 'nodes': list(nodes.values()), 'edges': edges}
(ROOT / 'src/board-grid.json').write_text(json.dumps(output, separators=(',', ':')) + '\n')
print(f"{len(nodes)} circles, {len(edges)} navigable connections")

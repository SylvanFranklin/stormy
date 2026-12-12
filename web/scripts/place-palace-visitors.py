#!/usr/bin/env python3
"""Choose where each palace's visited cubes sit: on blank parchment, clear of labels and other palaces."""
import json, math
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

root = Path(__file__).resolve().parents[1]
a = np.asarray(Image.open(root / 'public/assets/board.png').convert('RGB')).astype(int)
h, w = a.shape[:2]
parchment = (a[:,:,0] > 200) & (a[:,:,1] > 185) & (a[:,:,0] > a[:,:,2] * 1.06) & (a[:,:,1] > a[:,:,2] * 1.03)
# Matches extract-land.py: land includes printed labels and art drawn on it.
land = ndi.binary_fill_holes(ndi.binary_closing(parchment, iterations=9, border_value=1))
# Thin label strokes are widened so cubes keep a little clearance from them.
blank = parchment & ~ndi.binary_dilation(~parchment, iterations=3)
palaces = json.loads((root / 'src/palaces.json').read_text())

# Keep in sync with PalaceStack.svelte: stacks are 4% of the board width,
# a cube is a quarter of a 5% ship, and cubes sit in a 2x2 cluster.
stack = w * .04; cube = w * .05 / 4; gap = stack * .06; size = cube * 2 + gap; margin = 2
taken = [(p['x'], p['y'], stack / 2 + margin) for p in palaces]

def samples(p, angle, distance):
    r = math.radians(angle); t = (math.cos(r), math.sin(r)); n = (-math.sin(r), math.cos(r))
    half = size / 2 + margin
    for u in np.linspace(-half, half, 30):
        for v in np.linspace(distance - margin, distance + size + margin, 30):
            yield p['x'] + t[0] * u + n[0] * v, p['y'] + t[1] * u + n[1] * v

def center(p, angle, distance):
    r = math.radians(angle)
    return p['x'] - math.sin(r) * (distance + size / 2), p['y'] + math.cos(r) * (distance + size / 2)

def score(p, angle, distance):
    # Cubes must read as belonging to their own palace rather than a neighbor.
    cx, cy = center(p, angle, distance); own = math.hypot(cx - p['x'], cy - p['y'])
    if any(math.hypot(cx - o['x'], cy - o['y']) < own * 1.3 for o in palaces if o is not p): return None
    clear = 0; points = list(samples(p, angle, distance))
    for x, y in points:
        xi, yi = int(round(x)), int(round(y))
        if not (0 <= xi < w and 0 <= yi < h) or not land[yi, xi]: return None
        if any(math.hypot(x - cx, y - cy) < cr for cx, cy, cr in taken): return None
        clear += blank[yi, xi]
    return clear / len(points)

distances = (stack * .5, stack * .55, stack * .65, stack * .8, stack * .95)
options = lambda p: [(angle, distance) for distance in distances for angle in range(-180, 180, 5)]
# Cramped palaces choose first so roomier neighbors cannot crowd them out.
order = sorted(palaces, key=lambda p: sum(score(p, *option) is not None for option in options(p)))
result = {}
for p in order:
    best = None
    for angle, distance in options(p):
        s = score(p, angle, distance)
        # Prefer blank parchment (in 2% steps), then cubes close to and below the palace.
        key = None if s is None else (round(s * 50), -distance, -abs(angle))
        if key and (best is None or key > best[0]): best = (key, angle, distance)
    if best is None: raise ValueError(f'No land beside {p["id"]} for visited cubes')
    _, angle, distance = best
    result[p['id']] = {'angle': angle, 'distance': round(distance, 1)}
    taken.append((*center(p, angle, distance), size * .75))
    print(p['id'], angle, round(distance, 1), best[0][0])
(root / 'src/palace-visitors.json').write_text(json.dumps({p['id']: result[p['id']] for p in palaces}, indent=2) + '\n')

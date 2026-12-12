#!/usr/bin/env python3
"""Extract named sea masks and classify lattice nodes by the board's three blue inks."""
import json, os, re
from pathlib import Path
os.environ.setdefault('MPLCONFIGDIR', '/tmp/stormy-matplotlib')
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from matplotlib.figure import Figure

root = Path(__file__).resolve().parents[1]
image = np.asarray(Image.open(root/'public/assets/board.png').convert('RGB')).astype(int)
h, w = image.shape[:2]
land = json.loads((root/'src/board-land.json').read_text())
grid = json.loads((root/'src/board-grid.json').read_text())
storm_sites = json.loads((root/'src/board-sites.json').read_text())['layers']['storm']
# Trace water as the complement of the reviewed land outlines. Include Proteus' island.
water_image = Image.new('1', (w, h), 1)
draw = ImageDraw.Draw(water_image)
for region in land['regions']:
    points = [(float(x), float(y)) for x,y in re.findall(r'(-?[\d.]+),(-?[\d.]+)', region['path'])]
    draw.polygon(points, fill=0)
draw.ellipse((920, 943, 986, 1002), fill=0)
# Close the narrow gaps left between adjacent traced land regions.
water_image = Image.fromarray(ndi.binary_opening(np.pad(np.asarray(water_image), 8, mode='edge'), iterations=5)[8:-8,8:-8])
# The title ship in the top-left corner is not water: cut out its hull and sail,
# but not the thin oar or wave lines. The water enclosed between sail and hull
# becomes a separate fill-only path for Lykion Pelagos below.
r, g, b = image[...,0], image[...,1], image[...,2]
corner = np.zeros((h, w), bool); corner[:300, :300] = True
raw_art = corner & ~((b > r + 40) & (b >= g - 10))
art = ndi.binary_closing(raw_art, iterations=2)
ship_labels, _ = ndi.label(art); ship_art = ship_labels == ship_labels[150, 100]
ship_outline = ndi.binary_opening(ndi.binary_fill_holes(ship_art), iterations=3)
ship_labels, _ = ndi.label(ship_outline); ship_outline = ship_labels == ship_labels[150, 100]
water_image = Image.fromarray(np.asarray(water_image) & ~ship_outline)
draw = ImageDraw.Draw(water_image)
# Bridge printed dashed sea boundaries, extending each into land or to the image edge.
dividers = [ [(870,230),(870,540)], [(0,555),(820,555)], [(452,555),(452,1040)],
             [(1460,300),(1627,131),(1680,131)], [(1065,665),(1465,1060)] ]
for line in dividers: draw.line(line, fill=0, width=3)
water = np.asarray(water_image)
labels, _ = ndi.label(water)
# Water glimpsed inside the ship, clear of the lettering's antialiased edges,
# blurred slightly so its traced outline is smooth rather than pixel-stepped.
enclosed, _ = ndi.label(ship_outline & ~ndi.binary_dilation(raw_art, iterations=1))
sizes = ndi.sum(np.ones_like(enclosed), enclosed, range(1, enclosed.max() + 1))
ship_water = np.isin(enclosed, [index for index, size in enumerate(sizes, 1) if size > 30])
seeds = {'lykion-pelagos': (500, 380), 'issikon-pelagos': (1100, 300),
         'libykon-pelagos': (200, 740), 'aigyption-pelagos': (700, 800),
         'pelagos-tyron': (1450, 650)}
fig = Figure(); ax = fig.subplots(); regions = []; used = set()
def simplify(p, eps=1.5):
    if len(p)<3: return p
    v=p[-1]-p[0]; length=np.hypot(*v); q=p-p[0]
    d=np.hypot(*q.T) if length == 0 else np.abs(v[0]*q[:,1]-v[1]*q[:,0])/length
    i=int(np.argmax(d))
    if d[i] <= eps: return np.array([p[0],p[-1]])
    return np.vstack((simplify(p[:i+1],eps)[:-1],simplify(p[i:],eps)))
for name, (x,y) in seeds.items():
    label = labels[y,x]
    if not label or label in used: raise ValueError(f'Invalid or duplicate sea component for {name}: {label}, previous {used}; check divider endpoints')
    used.add(label)
    cs = ax.contour(np.pad((labels == label).astype(float), 1), levels=[.5])
    parts=[]
    for contour in cs.allsegs[0]:
        if len(contour)<10: continue
        path=simplify(contour-1)
        parts.append('M'+' L'.join(f'{px:.1f},{py:.1f}' for px,py in path)+' Z')
    region = {'id':name, 'x':x, 'y':y, 'path':' '.join(parts)}
    if name == 'lykion-pelagos':
        ax.clear(); cs = ax.contour(np.pad(ndi.gaussian_filter(ship_water.astype(float), 1), 1), levels=[.5])
        region['fillPath'] = ' '.join('M'+' L'.join(f'{px:.1f},{py:.1f}' for px,py in simplify(contour-1, .5))+' Z' for contour in cs.allsegs[0] if len(contour) >= 10)
    regions.append(region)
    print(name, int((labels == label).sum()), len(parts))
    ax.clear()

# Use nearby blue pixels rather than the printed white circle, text, or palace icon.
# A null classification means the art obscures too much of the node to call reliably.
palette = np.array([[149,221,236], [83,186,208], [69,157,176]])
shade_names = ['light', 'medium', 'dark']
overrides = json.loads((root/'src/board-sea-overrides.json').read_text())
node_data = {}
for node in grid['nodes']:
    x,y=round(node['x']),round(node['y']); radius=15
    x0,x1=max(0,x-radius),min(w,x+radius+1); y0,y1=max(0,y-radius),min(h,y+radius+1)
    patch=image[y0:y1,x0:x1]; yy,xx=np.ogrid[y0:y1,x0:x1]
    pixels=patch[(xx-x)**2+(yy-y)**2 <= radius**2]
    distance=((pixels[:,None,:]-palette[None,:,:])**2).sum(axis=2)
    closest=distance.argmin(axis=1); valid=distance.min(axis=1)<18**2
    counts=np.bincount(closest[valid],minlength=3); total=int(counts.sum())
    best=int(counts.argmax()); confidence=round(float(counts[best]/total),2) if total else 0
    shade=shade_names[best] if total>=30 and confidence>=.6 else None
    # Palace icons can obscure the exact water position; don't claim certainty.
    if node['palace'] or node['id'] == '5,11' or any((node['x']-site['x'])**2 + (node['y']-site['y'])**2 < 35**2 for site in storm_sites): shade=None
    component=labels[min(h-1,max(0,y)),min(w-1,max(0,x))]
    sea=next((name for name,seed in seeds.items() if labels[seed[1],seed[0]] == component),None)
    entry={'sea':sea,'shade':shade, 'confidence':confidence}
    override = overrides.get(node['id'], {})
    if 'shade' in override and override['shade'] not in (None, *shade_names): raise ValueError(f"Invalid shade override: {node['id']}")
    if 'sea' in override and override['sea'] not in (None, *seeds): raise ValueError(f"Invalid sea override: {node['id']}")
    entry.update(override)
    node_data[node['id']]=entry
output={'width':w,'height':h,'regions':regions,'nodes':node_data}
(root/'src/board-seas.json').write_text(json.dumps(output,separators=(',',':'))+'\n')
print('unknown shade:', sum(v['shade'] is None for v in node_data.values()), 'unknown sea:',sum(v['sea'] is None for v in node_data.values()))

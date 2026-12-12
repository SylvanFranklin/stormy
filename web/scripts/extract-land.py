#!/usr/bin/env python3
"""Trace cream land from board.png; edit the divider polylines and seeds below to correct regions."""
import json, os
os.environ.setdefault('MPLCONFIGDIR', '/tmp/stormy-matplotlib')
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from matplotlib.figure import Figure

root = Path(__file__).resolve().parents[1]
a = np.asarray(Image.open(root / 'public/assets/board.png').convert('RGB')).astype(int)
h, w = a.shape[:2]
# The parchment is nearly uniform; closing joins it across printed labels and mountains.
land = (a[:,:,0] > 200) & (a[:,:,1] > 185) & (a[:,:,0] > a[:,:,2] * 1.06) & (a[:,:,1] > a[:,:,2] * 1.03)
land = ndi.binary_closing(land, iterations=9, border_value=1)
land = ndi.binary_fill_holes(land)
# Palace towers and oracle birds sit on the coast; their feathers and
# crenellations are not parchment-colored and would be traced pixel by pixel.
# Treat everything that is not blue water around each icon as land, then round
# it into a smooth silhouette: a closing fills between feathers, small blue
# details become holes to fill, and a blur removes the remaining pixel steps.
sites = json.loads((root / 'src/board-sites.json').read_text())['layers']
yy, xx = np.mgrid[:h, :w]
near_icon = np.zeros_like(land)
for site in sites['palace'] + sites['oracle']:
    near_icon |= (xx - site['x'])**2 + (yy - (site['y'] - 30))**2 <= 80**2
water_ink = (a[:,:,2] > a[:,:,0] + 25) & (a[:,:,2] >= a[:,:,1] - 10)
icons = near_icon & ~water_ink
icon_labels, _ = ndi.label(icons)
icons = np.isin(icon_labels, np.unique(icon_labels[ndi.binary_dilation(land, iterations=2) & icons]))
disk = lambda r: np.hypot(*np.mgrid[-r:r+1, -r:r+1]) <= r
smooth = ndi.binary_fill_holes(ndi.binary_closing(np.pad(land | icons, 12, mode='edge'), disk(6))[12:-12, 12:-12])
smooth = ndi.gaussian_filter(smooth.astype(float), 3) > .5
land = np.where(near_icon, smooth, land)
# Dashed boundaries need to be bridged. Coordinates are in original board pixels.
dividers = [ [(624,0),(624,125)], [(1684,0),(1635,100)], [(1600,483),(1828,421)],
 [(1500,773),(1828,738)], [(450,983),(470,1007),(466,1035),(447,1071),(445,1100),(460,1132),(485,1165),(488,1224)],
 [(1332,1102),(1531,1224)], [(945,472),(1014,486),(1051,483),(1096,497),(1140,494),(1180,484),(1220,496),(1320,502)] ]
barrier = Image.new('1', (w,h)); draw = ImageDraw.Draw(barrier)
for line in dividers: draw.line(line, fill=1, width=7)
labels, _ = ndi.label(land & ~np.asarray(barrier))
seeds = {'lukka':(380,120), 'hatti':(950,100), 'syria':(1770,250), 'phoenicia':(1760,600), 'philistia':(1750,1000), 'libya':(200,1100), 'egypt':(700,1100), 'cyprus-north':(1100,465), 'cyprus-south':(1060,580)}
fig = Figure(); ax = fig.subplots()
regions=[]
used_labels = set()
for name, (x,y) in seeds.items():
    label=labels[y,x]
    if not label: raise ValueError(f'Seed {name} is not on land')
    if label in used_labels: raise ValueError(f'Divider failed: {name} shares a region with another seed')
    used_labels.add(label)
    mask=labels == label
    # Contours are reduced to keep the data practical while preserving coastline detail.
    cs=ax.contour(np.pad(mask.astype(float), 1), levels=[.5])
    paths=cs.allsegs[0]
    paths=[p for p in paths if len(p)>10]
    if not paths: raise ValueError(f'No contour for {name}')
    path=max(paths, key=len) - 1
    # Simplify with a distance-based Ramer-Douglas-Peucker pass.
    def simplify(p, eps=1.5):
        if len(p)<3: return p
        v=p[-1]-p[0]; length=np.hypot(*v)
        d=np.hypot(*(p-p[0]).T) if length == 0 else np.abs(v[0]*(p-p[0])[:,1] - v[1]*(p-p[0])[:,0])/length
        i=int(np.argmax(d))
        if d[i] <= eps: return np.array([p[0],p[-1]])
        return np.vstack((simplify(p[:i+1],eps)[:-1],simplify(p[i:],eps)))
    path=simplify(path)
    d='M'+' L'.join(f'{px:.1f},{py:.1f}' for px,py in path)+' Z'
    regions.append({'id':name,'label':name.replace('-', ' ').title(),'x':x,'y':y,'path':d})
    print(name, int(mask.sum()), len(path))
    ax.clear()
(root/'src/board-land.json').write_text(json.dumps({'width':w,'height':h,'regions':regions}, separators=(',',':'))+'\n')

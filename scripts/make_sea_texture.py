# Build web/public/assets/sea-texture.webp, a seamless tile of the voyage card back.
# Usage: python3 scripts/make_sea_texture.py art/voyage-back.png web/public/assets/sea-texture.webp PREVIEW.png [OVERLAP]
# It finds the crop whose right edge best matches the art left of it, then stitches the two along a minimum-error path.
import sys
from PIL import Image
import numpy as np
im=np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(float)[1:1042]
H,W,_=im.shape
g=im.mean(2)
ov=int(sys.argv[4]) if len(sys.argv)>4 else 160
best=None
for p in range(420,W-ov):
  for x0 in range(ov, W-p+1, 2):
    A=g[:,x0+p-ov:x0+p]; B=g[:,x0-ov:x0]
    d=((A-B)**2).mean()
    if best is None or d<best[0]: best=(d,p,x0)
print('pick',best)
d,p,x0=best
A=im[:,x0+p-ov:x0+p]; B=im[:,x0-ov:x0]
E=((A-B)**2).sum(2)
# DP min vertical path with top col == bottom col (vertical wrap)
bestpath=None
for s in range(0,ov,3):
  cost=np.full(ov,np.inf); cost[s]=E[0,s]
  back=np.zeros((H,ov),int)
  for y in range(1,H):
    l=np.r_[np.inf,cost[:-1]]; r=np.r_[cost[1:],np.inf]
    st=np.stack([l,cost,r]); i=st.argmin(0)
    back[y]=np.arange(ov)+i-1
    cost=st.min(0)+E[y]
  for e in range(max(0,s-1),min(ov,s+2)):
    if bestpath is None or cost[e]<bestpath[0]: bestpath=(cost[e],s,e,back.copy())
c,s,e,back=bestpath
path=np.zeros(H,int); path[-1]=e
for y in range(H-1,0,-1): path[y-1]=back[y,path[y]]
tile=im[:,x0:x0+p].copy()
cols=np.arange(ov)
for y in range(H):
  w=np.clip((cols-path[y]+2)/4,0,1)[:,None]  # 0 left of path (A), 1 right (B)
  tile[y,p-ov:]=A[y]*(1-w)+B[y]*w
out=Image.fromarray(tile.clip(0,255).astype('uint8'))
out.save(sys.argv[2], quality=92)
prev=Image.new('RGB',(p*3,H*2))
for i in range(3):
  for j in range(2): prev.paste(out,(i*p,j*H))
prev.save(sys.argv[3]); print(out.size)

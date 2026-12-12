import type { Position } from '../contracts.ts';
import { seaRegions } from './sea-data.ts';
import { boardSize } from './board-sites.ts';

type Point = [number, number];
const parsed = new Map<string, Point[][]>();
// Region paths are fixed, so each is parsed once.
function polygons(path: string): Point[][] {
  let result = parsed.get(path);
  if (!result) parsed.set(path, result = path.split(/(?=M)/).map(part =>
    [...part.matchAll(/[ML]\s*(-?[\d.]+),\s*(-?[\d.]+)/g)].map((m): Point => [Number(m[1]), Number(m[2])])));
  return result;
}

// Sea paths consist of closed polygons, including holes (even-odd fill).
function contains(path: string, x: number, y: number) {
  let inside = false;
  for (const points of polygons(path)) {
    for (let i=0, j=points.length-1; i<points.length; j=i++) {
      const [xi,yi]=points[i], [xj,yj]=points[j];
      if ((yi>y)!==(yj>y) && x < (xj-xi)*(y-yi)/(yj-yi)+xi) inside=!inside;
    }
  }
  return inside;
}
// Ships and storms stand on a small set of places, so each place's sea is found once.
const seaCache = new Map<string, string | null>();
export function seaAt(position: Position | null | undefined): string | null {
  if (!position) return null;
  const key=position.x+','+position.y;
  let sea=seaCache.get(key);
  if (sea === undefined) {
    const x=position.x*boardSize.width, y=position.y*boardSize.height;
    sea=seaRegions.find(region => contains(region.path,x,y) || (region.fillPath && contains(region.fillPath,x,y)))?.id ?? null;
    if (seaCache.size < 20_000) seaCache.set(key,sea);
  }
  return sea;
}

// A ship occupies the whole printed sea circle, including any part across a
// region boundary. Coordinates and the radius are in the board image's pixels.
const regionEdges = new Map(seaRegions.map(region => [region.id,
  polygons(region.path).flatMap(points => points.map((point,i): [Point, Point] => [point,points[(i+1)%points.length]]))
]));
export function seaIntersectsCircle(position: Position | null | undefined, sea: string, radius=19) {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return false;
  const region=seaRegions.find(item=>item.id===sea);
  if (!region) return false;
  const x=position.x*boardSize.width, y=position.y*boardSize.height;
  if (contains(region.path,x,y)) return true;
  return regionEdges.get(sea).some(([[ax,ay],[bx,by]])=>{
    const dx=bx-ax, dy=by-ay, length=dx*dx+dy*dy;
    const t=length ? Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/length)) : 0;
    return (x-(ax+t*dx))**2+(y-(ay+t*dy))**2 <= radius*radius;
  });
}

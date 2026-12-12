import type { Position } from '../contracts.ts';
import { stormSites, boardSize, nearestSite, normalized } from './board-sites.ts';

// In image coordinates Y increases downwards, so decreasing angle is counterclockwise.
const center = stormSites.reduce((sum, p) => ({x:sum.x+p.x/stormSites.length, y:sum.y+p.y/stormSites.length}), {x:0,y:0});
export const stormCycle = [...stormSites].sort((a,b) => Math.atan2(b.y-center.y,b.x-center.x) - Math.atan2(a.y-center.y,a.x-center.x));
export function nextStormSite(position: Position, reversed = false) {
  const current = nearestSite(position, stormSites);
  const index = stormCycle.findIndex(site => site.x/boardSize.width === current.x && site.y/boardSize.height === current.y);
  return normalized(stormCycle[(index + (reversed ? -1 : 1) + stormCycle.length) % stormCycle.length]);
}

// The token's printed arrow points right (0 degrees) in image coordinates.
export function stormDirectionAngle(position: Position, reversed = false) {
  const current = nearestSite(position, stormSites);
  const next = nextStormSite(current, reversed);
  return Math.atan2((next.y-current.y)*boardSize.height, (next.x-current.x)*boardSize.width)*180/Math.PI;
}

/** Visual path through the storm circles, with a detour around Cyprus's eastern tip. */
export function stormAnimationPath(from: Position, to: Position, reversed = false): Position[] {
  const start=nearestSite(from,stormSites), end=nearestSite(to,stormSites);
  let index=stormCycle.findIndex(site=>site.x/boardSize.width===start.x && site.y/boardSize.height===start.y);
  const target=stormCycle.findIndex(site=>site.x/boardSize.width===end.x && site.y/boardSize.height===end.y);
  if (index<0 || target<0 || index===target) return [to];
  const result: Position[]=[];
  while (index!==target) {
    const next=(index+(reversed ? -1 : 1)+stormCycle.length)%stormCycle.length;
    const a=stormCycle[index], b=stormCycle[next];
    // These are the Issikon and Pelagos Tyron circles, on opposite sides of Cyprus.
    if ((a.x===1204 && b.x===1372) || (a.x===1372 && b.x===1204)) {
      const detour=[{x:1540,y:270},{x:1540,y:390}];
      result.push(...(a.x===1204 ? detour : detour.reverse()).map(normalized));
    }
    result.push(normalized(b)); index=next;
  }
  return result;
}

/** The shorter way round the storm cycle, for history scrubbing rather than rules movement. */
export function shortestStormPath(from: Position, to: Position): Position[] {
  const forward=stormAnimationPath(from,to,false), backward=stormAnimationPath(from,to,true);
  const sites=(path: Position[]) => path.filter(p => stormCycle.some(site => site.x/boardSize.width===p.x && site.y/boardSize.height===p.y)).length;
  return sites(backward) < sites(forward) ? backward : forward;
}

/** Position and travel heading (degrees, image space) a fraction of the way along a polyline. */
export function pointAlongRoute(points: Position[], fraction: number): { position: Position; heading: number; index: number } {
  const px=(p: Position) => ({x:p.x*boardSize.width, y:p.y*boardSize.height});
  const lengths=points.slice(1).map((p,i) => Math.hypot(px(p).x-px(points[i]).x, px(p).y-px(points[i]).y));
  const total=lengths.reduce((a,b) => a+b, 0);
  let distance=Math.min(1,Math.max(0,fraction))*total, i=0;
  while (i<lengths.length-1 && distance>lengths[i]) { distance-=lengths[i]; i++; }
  const a=points[i], b=points[Math.min(i+1,points.length-1)], t=lengths[i] ? distance/lengths[i] : 1;
  return {
    position:{x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t},
    heading:Math.atan2((b.y-a.y)*boardSize.height,(b.x-a.x)*boardSize.width)*180/Math.PI,
    index:i,
  };
}

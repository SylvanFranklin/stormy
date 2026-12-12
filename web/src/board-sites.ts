import type { Position } from '../contracts.ts';
import boardSites from './board-sites.json' with { type: 'json' };

// Board sites are in board-image pixels; room positions are normalized to 0..1.
// Oracle markers are a subset of the palace layer, so each location appears once.
export const snapSites: Position[] = boardSites.layers.palace;
export const oracleSites: Position[] = boardSites.layers.oracle;
export const stormSites: Position[] = boardSites.layers.storm;
// Shipwreck symbols measured from the board artwork, one per sea.
export const wreckSites: Record<string, Position> = {
  'lykion-pelagos':{x:625,y:74}, 'issikon-pelagos':{x:963,y:223},
  'libykon-pelagos':{x:285,y:1063}, 'aigyption-pelagos':{x:1374,y:1130},
  'pelagos-tyron':{x:1554,y:805}
};
export const startSites: Position[] = boardSites.layers.start;
export const entryNodeId: string = boardSites.entryNode;
export const boardSize = {width: boardSites.width, height: boardSites.height};

/** Convert a board-pixel site to a normalized room position. */
export const normalized = (site: Position): Position => ({x:site.x / boardSize.width, y:site.y / boardSize.height});
/** Convert a normalized room position to board pixels. */
export const pixels = (position: Position): Position => ({x:position.x * boardSize.width, y:position.y * boardSize.height});
/** Pixel distance between a normalized position and a board-pixel site. */
export const pixelDistance = (position: Position, site: Position) => Math.hypot(position.x * boardSize.width - site.x, position.y * boardSize.height - site.y);
/** True when a normalized position sits on a board-pixel site (within a pixel). */
export function occupies(position: Position, site: Position) {
  // Most occupancy tests compare distant pieces. Keep the exact circular test at the boundary.
  const dx=position.x * boardSize.width - site.x;
  if (Math.abs(dx) >= 1) return false;
  const dy=position.y * boardSize.height - site.y;
  return Math.abs(dy) < 1 && Math.hypot(dx,dy) < 1;
}
export const atStartSite = (position: Position) => startSites.some(site => occupies(position, site));

/** The first site with the smallest squared distance to a board-pixel point. */
export function nearestTo<T extends Position>(sites: T[], point: Position): T | null {
  let best: T | null = null, distance = Infinity;
  for (const site of sites) {
    const d = (site.x - point.x) ** 2 + (site.y - point.y) ** 2;
    if (d < distance) { distance = d; best = site; }
  }
  return best;
}

export function nearestSite(pos: Position, sites: Position[] = snapSites): Position {
  return normalized(nearestTo(sites, pixels(pos)) ?? sites[0]);
}

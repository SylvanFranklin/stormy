import type { Position, Room, SiteKind } from '../contracts.ts';
import oldSites from './board-previous-sites.json' with { type: 'json' };
import newSites from './board-sites.json' with { type: 'json' };
import grid from './board-grid.json' with { type: 'json' };

export const boardVersion = 2;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const normalized = (p: Position) => ({x: p.x / newSites.width, y: p.y / newSites.height});
function oldDistance(position: Position, site: Position) {
  return (position.x * oldSites.width - site.x) ** 2 + (position.y * oldSites.height - site.y) ** 2;
}
function matchSite(position: Position, kind: SiteKind, maxDistance = Infinity) {
  const sites = oldSites.layers[kind];
  const index = sites.reduce((best, site, i) => oldDistance(position, site) < oldDistance(position, sites[best]) ? i : best, 0);
  return oldDistance(position, sites[index]) <= maxDistance ** 2 ? normalized(newSites.layers[kind][index]) : null;
}
function transform(position: Position) {
  // Convert the old fitted lattice to the new one, retaining free-positioned tokens.
  const x = position.x * oldSites.width, y = position.y * oldSites.height;
  const col = ((x - 29.729) * 84.5967 + .1229 * (y - 45.2834)) / (83.9328 * 84.5967 - .1229 * .1481);
  const row = ((y - 45.2834) + .1481 * col) / 84.5967;
  return {x:clamp((34.4059 + 83.6207 * col - .1866 * row) / newSites.width),
          y:clamp((50.4467 - .1404 * col + 84.1434 * row) / newSites.height)};
}
function shipPosition(position: Position) {
  const x=position.x*oldSites.width, y=position.y*oldSites.height;
  const col=Math.round((x-29.729)/83.9328), row=Math.round((y-45.2834+.1481*col)/84.5967);
  const oldX=29.729+83.9328*col-.1229*row, oldY=45.2834-.1481*col+84.5967*row;
  const node=grid.nodes.find(n => n.id === `${col},${row}`);
  return node && Math.hypot(x-oldX,y-oldY)<15 ? normalized(node) : transform(position);
}
export function migrateBoard(room: Room) {
  if (room.boardVersion === boardVersion) return;
  for (const [color, pos] of Object.entries(room.pieces || {})) room.pieces[color] = shipPosition(pos);
  if (room.storm) room.storm = matchSite(room.storm, 'storm');
  for (const gift of Object.values(room.boardGifts || {})) Object.assign(gift, matchSite(gift, 'palace', 3) || transform(gift));
  for (const token of room.game?.helens || []) Object.assign(token, matchSite(token as Position, 'oracle', 3) || transform(token as Position));
  room.boardVersion = boardVersion;
}

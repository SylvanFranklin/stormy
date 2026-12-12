import { landRegions } from './board-geometry.ts';

// The two Cyprus regions do not share vertices: a gap of about 6 px runs between them.
// The outline of the whole island keeps the coast of each half and drops the points
// that lie on that divider, so it has no line across the island.
type Point = [number, number];
const DIVIDER_GAP = 10;

const points = (path: string): Point[] =>
  [...path.matchAll(/[ML]\s*(-?[\d.]+),(-?[\d.]+)/g)].map(match => [Number(match[1]), Number(match[2])]);

function distanceToOutline(point: Point, outline: Point[]) {
  let best = Infinity;
  outline.forEach((a, index) => {
    const b = outline[(index + 1) % outline.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy));
  });
  return best;
}

/** The points of one outline that are not on the divider, in order, starting just after the divider. */
function coast(outline: Point[], other: Point[]) {
  const divider = outline.map(point => distanceToOutline(point, other) < DIVIDER_GAP);
  const start = divider.findIndex((on, index) => on && !divider[(index + 1) % divider.length]) + 1;
  const result: Point[] = [];
  for (let step = 0; step < outline.length; step++) {
    const index = (start + step) % outline.length;
    if (divider[index]) break;
    result.push(outline[index]);
  }
  return result;
}

function wholeIsland() {
  const north = points(landRegions.find(region => region.id === 'cyprus-north')?.path ?? '');
  const south = points(landRegions.find(region => region.id === 'cyprus-south')?.path ?? '');
  if (!north.length || !south.length) return '';
  const northCoast = coast(north, south), southCoast = coast(south, north);
  const end = northCoast.at(-1)!;
  const distance = (point: Point) => Math.hypot(point[0] - end[0], point[1] - end[1]);
  if (distance(southCoast.at(-1)!) < distance(southCoast[0])) southCoast.reverse();
  return 'M' + [...northCoast, ...southCoast].map(point => point.join(',')).join(' L') + ' Z';
}

/** SVG path of all of Cyprus, for when the host counts Cyprus as one region. */
export const cyprusOutline = wholeIsland();

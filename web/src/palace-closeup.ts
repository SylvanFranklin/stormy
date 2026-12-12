import type { Position } from '../contracts.ts';
import { boardSize } from './board-sites.ts';
import { palaces } from './palaces.ts';

const width=360, height=240;
const markerRadius=boardSize.width * .02;
export function palaceCloseupBounds(center: Position) {
  return {x:Math.max(0,Math.min(boardSize.width-width,center.x-width/2)),
    y:Math.max(0,Math.min(boardSize.height-height,center.y-height/2)),width,height};
}
/** Include markers that overlap the view, even if their centers are outside it. */
export function visiblePalaceMarker(center: Position, bounds: ReturnType<typeof palaceCloseupBounds>) {
  return center.x + markerRadius >= bounds.x && center.x - markerRadius <= bounds.x + bounds.width &&
    center.y + markerRadius >= bounds.y && center.y - markerRadius <= bounds.y + bounds.height;
}
// The board and palace locations are fixed; preserve their drawing order.
export const closeupPalaces = new Map(palaces.map(palace => {
  const bounds=palaceCloseupBounds(palace);
  return [palace.id,palaces.filter(site=>visiblePalaceMarker(site,bounds))];
}));

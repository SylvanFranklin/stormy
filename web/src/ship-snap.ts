import type { Position } from '../contracts.ts';
import { nearestSite, snapSites, startSites, wreckSites } from './board-sites.ts';
import { gridNodes } from './voyage.ts';

// Palace artwork, sailing circles, shipwrecks, and the departure box are valid ship locations.
const shipSites = [...snapSites, ...gridNodes, ...Object.values(wreckSites), ...startSites];
export function nearestShipSite(position: Position) {
  return nearestSite(position, shipSites);
}

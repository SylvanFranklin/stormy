import type { Game, GridNode, Position, ReachableNode, RoomState, Season, VoyageCard } from '../contracts.ts';
import grid from './board-grid.json' with { type: 'json' };
import cards from './voyage-data.json' with { type: 'json' };
import { startSites, boardSize, entryNodeId, wreckSites, occupies } from './board-sites.ts';
import { seaDataForNode } from './sea-data.ts';
import { palaces, isClosedTo, occupiedByOther } from './palaces.ts';

export const voyageCards: VoyageCard[] = cards.map(card => ({...card, season: card.season as Season, id: `${card.season}-${card.priority}`}));
const cardsById = new Map(voyageCards.map(card => [card.id, card]));
export const voyageCardById = (id: string | null | undefined) => cardsById.get(id);
export function voyageCardPriority(path: string | null | undefined, player?: {masterShipwork?: string}): number | undefined {
  if (!path) return undefined;
  if (player?.masterShipwork) return 0;
  const match = path.match(/\/(?:\d+)-(winter|spring|summer|autumn)-(\d+)\.webp$/);
  return match ? voyageCardById(`${match[1]}-${Number(match[2])}`)?.priority : undefined;
}
export const exitNodes = new Set(['0,3', '0,4']);
export const gridNodes: GridNode[] = grid.nodes;
const byId = new Map(gridNodes.map(n => [n.id, n]));
export const gridNodeById = (id: string | null | undefined) => id == null ? undefined : byId.get(id);
const edges = new Set(grid.edges.flatMap(([a,b]) => [`${a}|${b}`, `${b}|${a}`]));
const neighbors = new Map(gridNodes.map(node => [node.id, [] as string[]]));
for (const [a, b] of grid.edges) { neighbors.get(a).push(b); neighbors.get(b).push(a); }
const thebesNode = '12,13', thebesApproaches = new Set(['11,12','12,12','13,12']);
// These palaces also occupy shallow-water circles that ships may sail through.
const passablePalaces = new Set(['17,1', '19,4', '10,12']);
const waterShade = (id: string) => passablePalaces.has(id) ? 'light' : seaDataForNode(id)?.shade;

// Ships stand on a small set of places, so each place's nearest node is found once.
const nearestCache = new Map<string, GridNode | null>();
export function nearestGridNode(position: Position): GridNode | null {
  const key = position.x + ',' + position.y;
  let node = nearestCache.get(key);
  if (node === undefined) {
    node = findNearestGridNode(position);
    if (nearestCache.size < 10_000) nearestCache.set(key, node);
  }
  return node;
}
function findNearestGridNode(position: Position): GridNode | null {
  const start = startSites[0];
  if (Math.abs(position.x - start.x/boardSize.width) < 1e-8 && Math.abs(position.y - start.y/boardSize.height) < 1e-8) return byId.get(entryNodeId);
  let best = null, distance = Infinity;
  for (const n of gridNodes) {
    const d = (n.x-position.x*grid.width)**2 + (n.y-position.y*grid.height)**2;
    if (d < distance) { best = n; distance = d; }
  }
  return best;
}

// A bot and the rules usually ask about the same move. Cache the geometry only. Ownership,
// closures, occupied palaces and exit restrictions can all change between requests.
const palaceAt = new Map(palaces.map(p => [p.node, p]));
const routes = new Map<string, ReachableNode[]>();
const wreckPositions = Object.values(wreckSites);
export function reachableNodes(position: Position | null | undefined, cardId: string | null | undefined, sackedPalaces: Game['sackedPalaces'] = {}, doldrums = false, voyageBonus = 0, shiftingWind = false, hiddenPalaces: Game['hiddenPalaces'] = {}, color: string | null = null, rotation: -90 | 0 | 90 = 0): ReachableNode[] {
  const card = voyageCardById(cardId);
  if (!position || !card) return [];
  const origin = nearestGridNode(position), wreck = wreckPositions.find(site => occupies(position, site));
  const key = origin.id + '|' + (wreck ? wreckPositions.indexOf(wreck) : '') + '|' +
    (doldrums ? 'calm' : card.winds.join(',') + '|' + voyageBonus + '|' + Number(shiftingWind) + '|' + rotation);
  let nodes = routes.get(key);
  if (!nodes) {
    nodes = sailFrom(origin, wreck, card, doldrums, voyageBonus, shiftingWind, rotation);
    if (routes.size >= 512) routes.delete(routes.keys().next().value!);
    routes.set(key, nodes);
  }
  const status = {sackedPalaces, hiddenPalaces}, open: ReachableNode[] = [];
  for (const node of nodes) {
    const palace = palaceAt.get(node.id);
    if (!palace || !isClosedTo(status, palace.id, color)) open.push({...node, route:node.route.slice()});
  }
  return open;
}

// Entering a dark node costs two points. Unknown shades cost one. Palace artwork may obscure an endpoint's shade.
function sailFrom(origin: GridNode, wreck: Position | undefined, card: VoyageCard, doldrums: boolean,
    voyageBonus: number, shiftingWind: boolean, rotation: -90 | 0 | 90) {
  const results = new Map<string, ReachableNode>();
  function record(node: GridNode, distance: number, cost: number, route: string[]) {
    // Thebes may only be entered from or exited to its three adjacent sea circles.
    if (node.id === thebesNode && !thebesApproaches.has(origin.id)) return;
    if (origin.id === thebesNode && !thebesApproaches.has(node.id)) return;
    const previous = results.get(node.id);
    if (!previous || cost < previous.cost) results.set(node.id, {...node, distance, cost, route});
  }
  // A wreck marker is outside the movement lattice even when its nearest
  // circle is used as the origin for onward routes. Entering that circle is
  // still a move; repeat its ID so the server visits it and checks encounters.
  if (wreck) {
    const dx = Math.abs(origin.x - wreck.x) < 42 ? 0 : Math.sign(origin.x - wreck.x);
    const dy = Math.abs(origin.y - wreck.y) < 42 ? 0 : Math.sign(origin.y - wreck.y);
    const [rx, ry] = rotation === 90 ? [dy, -dx] : rotation === -90 ? [-dy, dx] : [dx, dy];
    const limit = doldrums ? 2 : card.winds[(1-(shiftingWind ? -ry : ry))*3 + (shiftingWind ? -rx : rx)+1] + voyageBonus;
    const cost = waterShade(origin.id) === 'dark' ? 2 : 1;
    if ((dx || dy) && cost <= limit) record(origin, 1, cost, [origin.id, origin.id]);
  }
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    // CeTZ uses upward-positive Y, whereas image coordinates increase downwards.
    // Inverse rotation maps a board direction back to the printed card.
    const [rx, ry] = rotation === 90 ? [dy, -dx] : rotation === -90 ? [-dy, dx] : [dx, dy];
    const limit = doldrums ? 2 : card.winds[(1-(shiftingWind ? -ry : ry))*3 + (shiftingWind ? -rx : rx)+1] + voyageBonus;
    let prev = origin, cost = 0, route = [origin.id];
    for (let distance = 1; distance <= limit; distance++) {
      const node = byId.get(`${origin.col+distance*dx},${origin.row+distance*dy}`);
      if (!node || !edges.has(`${prev.id}|${node.id}`)) break;
      cost += waterShade(node.id) === 'dark' ? 2 : 1;
      if (cost > limit) break;
      route = [...route,node.id];
      record(node, distance, cost, route);
      if (node.palace && !passablePalaces.has(node.id)) break;
      prev = node;
    }
  }
  // A palace may start a light-water route when its artwork hides the water.
  // Breadth-first search finds the fewest points without crossing other palaces.
  const originShade = waterShade(origin.id);
  if (originShade === 'light' || (origin.palace && originShade === null)) {
    const limit = doldrums ? 2 : Math.max(...card.winds) + voyageBonus;
    const visited = new Set([origin.id]);
    const queue = [{node: origin, distance: 0, route:[origin.id]}];
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i];
      if (current.distance >= limit || (current.node.palace && current.distance && !passablePalaces.has(current.node.id))) continue;
      for (const id of neighbors.get(current.node.id)) {
        const node = byId.get(id), shade = waterShade(id);
        // Palace artwork hides coastal water; accept an unknown-shade palace as
        // the final step from light water, but never route through it.
        if (visited.has(id) || (shade !== 'light' && !(node.palace && shade === null))) continue;
        visited.add(id);
        const distance = current.distance + 1;
        const route=[...current.route,node.id];
        record(node, distance, distance, route);
        queue.push({node, distance, route});
      }
    }
  }
  return [...results.values()];
}
export function normalizedNode(node: Position) { return {x:node.x/grid.width,y:node.y/grid.height}; }
/** In the first turn of the game heroes at sea must sail their voyage cards; they may skip one with nowhere to go, ships still in the starting box may skip and stay there, and docked ships still burn theirs. */
export function voyageSkipBlocked(state: Pick<RoomState, 'pieces' | 'voyages' | 'game'>, color: string) {
  const game = state.game, piece = state.pieces?.[color];
  if (!piece || startSites.some(site => occupies(piece, site))) return false;
  return game?.turn === 1 && !game.players?.[color]?.encounterPalace && reachableFor(state, color).length > 0;
}
/** Destinations for a ship's selected voyage card under the current turn's effects. */
export function reachableFor(state: Pick<RoomState, 'pieces' | 'voyages' | 'game'>, color: string) {
  const game = state.game;
  if (game?.players?.[color]?.exitedBoard) return [];
  return reachableNodes(state.pieces?.[color], state.voyages?.[color], game?.sackedPalaces, !!game?.doldrums, game?.players?.[color]?.voyageBonus || 0, !!game?.shiftingWind, game?.hiddenPalaces, color, game?.players?.[color]?.voyageRotation || 0)
    .filter(node => {
      if (exitNodes.has(node.id) && (game?.turn ?? 0) < 10) return false;
      for (let i = 1; i < node.route.length-1; i++) if (exitNodes.has(node.route[i])) return false;
      // A hero must visit a different palace before returning to their last arrival.
      const palace = palaceAt.get(node.id);
      return !palace || (palace.id !== game?.players?.[color]?.lastPalace && !occupiedByOther(state, palace, color));
    });
}

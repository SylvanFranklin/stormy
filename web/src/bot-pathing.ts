/**
 * Bot pathing (feature "pathing" in src/bot-config.ts).
 * Level 0: sail toward the nearest palace the hero has not visited, choosing the voyage card whose
 * best destination ends nearest one.
 * Level 1: plan over every order of the voyage cards in hand (and passing a card) and take the plan
 * that reaches a target palace in the fewest cards; else end the voyage the fewest sea steps from one.
 * Level 2: as level 1, but value palaces by rank, Helen hopes and rivals nearby, avoid the storm's
 * sea, and sail off the board late in the game when doubling fame is worth more than staying.
 */
import type { Palace, PlayerColor, Position, Room, RoomAction } from '../contracts.ts';
import grid from './board-grid.json' with { type: 'json' };
import { exitNodes, gridNodeById, nearestGridNode, normalizedNode, reachableFor, voyageCardById, voyageCardPriority } from './voyage.ts';
import { isAllied, isClosedTo, isSacked, palaces } from './palaces.ts';
import { seaDataForNode } from './sea-data.ts';
import { seaAt } from './sea-geometry.ts';
import { nextStormSite } from './storm-cycle.ts';
import { playerFame } from './fame.ts';
import { helenTargets } from './bot-helen.ts';

export type Node = { id: string; x: number; y: number; cost?: number };

export const cardId = (path: string) => { const m = path.match(/\/(?:\d+)-(winter|spring|summer|autumn)-(\d+)\.webp$/); return m ? `${m[1]}-${Number(m[2])}` : null; };
export const distance = (a: Node, b: Node) => Math.hypot(a.x - b.x, a.y - b.y);
export const palaceNode = (palace: Palace) => gridNodeById(palace.node) as Node | undefined;

/** Palaces worth sailing to: not visited by this hero, not closed to it, and not its current harbor. */
export function botTargets(room: Room, color: PlayerColor): Node[] {
  const game = room.game!, player = game.players[color], here = shipNode(room, color);
  const open = palaces.filter(palace => !isSacked(game, palace.id) && !isClosedTo(game, palace.id, color) && palaceNode(palace) && palaceNode(palace)!.id !== here?.id);
  const fresh = open.filter(palace => !player.visitedPalaces?.includes(palace.id) && !isAllied(game, palace.id));
  return (fresh.length ? fresh : open).map(palace => palaceNode(palace)!);
}
export function shipNode(room: Room, color: PlayerColor): Node | null {
  const piece = room.pieces?.[color];
  return piece ? nearestGridNode(piece) as Node | null : null;
}
/** Lower is better: the distance to the nearest target palace. */
export function nodeScore(node: Node, targets: Node[]) {
  return targets.length ? Math.min(...targets.map(target => distance(node, target))) : 0;
}
/** Reachable destinations for a voyage card, best first. Exits and palaces held by other ships are excluded by the rules. */
export function rankedDestinations(room: Room, color: PlayerColor, card = room.voyages?.[color]): Node[] {
  const targets = botTargets(room, color);
  const nodes = (reachableFor({pieces: room.pieces, game: room.game, voyages: {...room.voyages, [color]: card}}, color) as Node[])
    .filter(node => !exitNodes.has(node.id));
  return nodes.map(node => ({node, score: nodeScore(node, targets)}))
    .sort((a, b) => a.score - b.score || (a.node.cost ?? 0) - (b.node.cost ?? 0) || a.node.id.localeCompare(b.node.id))
    .map(entry => entry.node);
}
/** The voyage card whose best destination is nearest a target; the lower priority number breaks ties. */
export function chooseVoyageCard(room: Room, color: PlayerColor): string | undefined {
  const player = room.game!.players[color], targets = botTargets(room, color);
  let best: {path: string; score: number; priority: number} | undefined;
  for (const path of player.voyageHand) {
    const node = rankedDestinations(room, color, cardId(path) ?? undefined)[0];
    const score = node ? nodeScore(node, targets) : Infinity, priority = voyageCardPriority(path, player) ?? Infinity;
    if (!best || score < best.score || (score === best.score && priority < best.priority)) best = {path, score, priority};
  }
  return best?.path;
}

// ---- Route planning (levels 1 and 2) ----

const palaceAt = new Map(palaces.map(palace => [palace.node, palace]));
// Palaces whose circles ships may sail through (see voyage.ts).
const passable = new Set(['17,1', '19,4', '10,12']);
const links = new Map<string, string[]>(grid.nodes.map(node => [node.id, [] as string[]]));
for (const [a, b] of grid.edges) { links.get(a)!.push(b); links.get(b)!.push(a); }
const stepCache = new Map<string, Map<string, number>>();
/** Sea steps from a node to every other node; routes do not pass through palaces. */
function stepsFrom(id: string): Map<string, number> {
  let steps = stepCache.get(id);
  if (steps) return steps;
  steps = new Map([[id, 0]]);
  const queue = [id];
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i], next = steps.get(here)! + 1;
    if (i && palaceAt.has(here) && !passable.has(here)) continue;
    for (const other of links.get(here) || []) if (!steps.has(other)) { steps.set(other, next); queue.push(other); }
  }
  stepCache.set(id, steps);
  return steps;
}
export const stepsBetween = (from: string, to: string) => stepsFrom(to).get(from) ?? 99;
const seaCache = new Map<string, string | null>();
const nodeSea = (id: string) => {
  let sea = seaCache.get(id);
  if (sea === undefined) { sea = palaceAt.has(id) ? null : seaDataForNode(id)?.sea ?? null; seaCache.set(id, sea); }
  return sea;
};
// The planner works on node numbers (places in grid.nodes) and typed arrays, as it visits many states.
const nodeIds = grid.nodes.map(node => node.id);
const nodeIndex = new Map(nodeIds.map((id, index) => [id, index]));
const isPalaceNode = Uint8Array.from(nodeIds, id => palaceAt.has(id) ? 1 : 0);
const isExitNode = Uint8Array.from(nodeIds, id => exitNodes.has(id) ? 1 : 0);
const nodeSeas = nodeIds.map(nodeSea);
/** A voyage card's destinations from one node: their numbers, and the seas each route passes after its first circle. */
interface Reach { nodes: Int32Array; seas: Set<string>[] }
const reachInfo = (nodes: {id: string; route: string[]}[]): Reach => ({
  nodes: Int32Array.from(nodes, node => nodeIndex.get(node.id)!),
  seas: nodes.map(node => new Set(node.route.slice(1).map(nodeSea).filter((sea): sea is string => !!sea))),
});
export const exitSteps = (id: string) => { let best = Infinity; for (const node of exitNodes) best = Math.min(best, stepsBetween(id, node)); return best; };
const bitCount = (mask: number) => { let count = 0; for (; mask; mask &= mask - 1) count++; return count; };

type Goal = {id: string; value: number};
interface Plan { value: number; node?: string; stay?: boolean }
interface Card { id: string; path: string; storm: boolean }

/**
 * Reachable nodes by "node|card" for planned (future) voyages. They depend on the node and card,
 * and on the board around them: other ships, closed palaces and the turn's wind effects.
 */
const reachableCaches = new Map<string, Map<string, Reach>>();
function reachableCache(room: Room, color: PlayerColor, game: NonNullable<Room['game']>) {
  const player = game!.players[color];
  const key = JSON.stringify([color, game!.sackedPalaces, game!.hiddenPalaces, !!game!.doldrums, !!game!.shiftingWind, player?.voyageBonus || 0, !!player?.exitedBoard, (game!.turn ?? 0) >= 10,
    Object.entries(room.pieces || {}).filter(([other]) => other !== color).map(([other, piece]) => [other, piece?.x, piece?.y, !!game!.players[other as PlayerColor]?.exitedBoard])]);
  let cache = reachableCaches.get(key);
  if (!cache) {
    if (reachableCaches.size >= 64) reachableCaches.delete(reachableCaches.keys().next().value!);
    cache = new Map();
    reachableCaches.set(key, cache);
  }
  return cache;
}

/** A rough Fame for one gift, so palace values and exit values share a scale. */
const GIFT_FAME = 3;

function seatHelenLevel(room: Room, color: PlayerColor) {
  return room.lobby?.seats?.find(seat => seat.color === color)?.botConfig?.helenMemory ?? 0;
}
/** Palace goals with values. Level 1: every target is worth the same. Level 2: rank, Helens and rivals. */
function goals(room: Room, color: PlayerColor, level: number): Goal[] {
  const targets = botTargets(room, color);
  if (level < 2) return targets.map(node => ({id: node.id, value: 100}));
  const game = room.game!, player = game.players[color];
  const seat = room.lobby?.seats?.find(seat => seat.color === color);
  const helens = new Set(game.helens ? helenTargets(room, color, seatHelenLevel(room, color), seat) : []);
  const rivals = Object.entries(room.pieces || {}).filter(([other]) => other !== color && !game.players[other as PlayerColor]?.exitedBoard)
    .map(([, piece]) => nearestGridNode(piece as Position)?.id).filter(Boolean) as string[];
  const result: Goal[] = [];
  for (const node of targets) {
    const palace = palaceAt.get(node.id)!;
    const fresh = !player.visitedPalaces?.includes(palace.id) && !isAllied(game, palace.id);
    // A visited or allied palace gives no hospitality; it is only a harbor.
    let value = fresh ? palace.rank * GIFT_FAME : 0.5;
    if (helens.has(palace.id)) value += 4;
    // A rival a short sail away may take the palace first or empty its gifts.
    for (const rival of rivals) if (stepsBetween(rival, node.id) <= 3) value *= 0.7;
    result.push({id: node.id, value});
  }
  return result;
}
/** What sailing off the board is worth now: the Fame it doubles, less what later turns would add. */
function exitValue(room: Room, color: PlayerColor) {
  const game = room.game!, turn = game.turn ?? 0;
  if (turn < 10) return -Infinity;
  const fame = playerFame(room, color), rate = fame / Math.max(1, turn - 1);
  // Exiting now gives up this turn's encounter and every later turn (the game ends after turn 12).
  return fame - (13 - turn) * rate;
}

/**
 * The best plan over the cards in hand. first: the card already in play (resolve stage), or
 * undefined to let any card go first. Values: a goal palace reached, less a little per card;
 * a voyage that ends at sea scores by how near it ends to the best goal.
 */
function bestPlan(room: Room, color: PlayerColor, level: number, first?: Card): Plan & {card?: Card} {
  const game = room.game!, player = game.players[color];
  const inPlay = room.voyageInPlay?.[color];
  const hand: Card[] = player.voyageHand.filter(path => path !== inPlay || !first)
    .map(path => ({path, id: cardId(path)!, storm: !!voyageCardById(cardId(path))?.storm})).filter(card => card.id);
  const goalList = goals(room, color, level);
  const exit = level >= 2 ? exitValue(room, color) : -Infinity;
  const cards = first ? [first, ...hand] : hand;
  // Future cards start with no Master Navigator turn.
  const futureGame = {...game, players: {...game.players, [color]: {...player, voyageRotation: 0}}};
  const reversed = !!game.stormReversed;
  const stormAfter = (count: number) => { let storm = room.storm; for (let i = 0; i < count; i++) storm = nextStormSite(storm, reversed); return storm; };
  const stormSeas = new Map<number, string | null>();
  const stormSea = (count: number) => { if (!stormSeas.has(count)) stormSeas.set(count, room.storm ? seaAt(stormAfter(count)) ?? null : null); return stormSeas.get(count)!; };
  const stormMask = cards.reduce((bits, card, i) => card.storm ? bits | (1 << i) : bits, 0);
  const stormCount = (mask: number) => bitCount(mask & stormMask);
  // The voyage ends at sea: score how near the best goal the ship lies.
  const seaValue = (id: string, mask: number) => {
    let best = -40;
    for (const goal of goalList) {
      const steps = stepsBetween(id, goal.id);
      best = Math.max(best, level < 2 ? -steps : goal.value * 0.4 - steps);
    }
    if (exit > -Infinity) best = Math.max(best, exit * 0.4 - exitSteps(id));
    // Ending in the storm's sea starts the next voyage under it.
    if (level >= 2 && nodeSea(id) && nodeSea(id) === stormSea(stormCount(mask))) best -= 2;
    return best - 50;
  };
  const count = cards.length, all = (1 << count) - 1;
  // memo[(node << count) | mask]: the best value from a ship at the node with the cards in mask used. NaN: not known yet.
  const memo = new Float64Array(nodeIds.length << count).fill(NaN);
  const goalValue = new Float64Array(nodeIds.length).fill(NaN);
  for (const goal of goalList) { const index = nodeIndex.get(goal.id); if (index !== undefined) goalValue[index] = goal.value; }
  // Without a position the state depends only on the node and the card, so each pair is found once,
  // and kept for later plans while the rest of the board stays the same.
  const cache = reachableCache(room, color, futureGame as typeof game);
  const known: (Reach | undefined)[][] = cards.map(() => new Array(nodeIds.length));
  const reach = (node: number, i: number): Reach => {
    let result = known[i][node];
    if (!result) {
      const key = nodeIds[node] + '|' + cards[i].id;
      result = cache.get(key);
      if (!result) {
        const state = {pieces: {...room.pieces, [color]: normalizedNode(gridNodeById(nodeIds[node])!)}, game: futureGame, voyages: {...room.voyages, [color]: cards[i].id}};
        result = reachInfo(reachableFor(state as Room, color) as (Node & {route: string[]})[]);
        cache.set(key, result);
      }
      known[i][node] = result;
    }
    return result;
  };
  // Each card spent delays the arrival, which lets rivals and storms get there first.
  const stepCost = level >= 2 ? 3 : 0.5;
  const solve = (node: number, mask: number): number => {
    const slot = (node << count) | mask, value = memo[slot];
    if (value === value) return value;
    let best = mask === all ? seaValue(nodeIds[node], mask) : -Infinity;
    for (let i = 0; i < count; i++) if (!(mask & (1 << i))) { const option = choices(node, mask, i, reach(node, i)); if (option > best) best = option; }
    memo[slot] = best;
    return best;
  };
  // Every way to resolve card i from a node: pass it, or sail to each destination. Returns the best value;
  // plans, when given, receives every choice.
  const choices = (node: number, mask: number, i: number, destinations: Reach, plans?: Plan[]): number => {
    const card = cards[i], next = mask | (1 << i), cost = stepCost * (bitCount(mask) + 1);
    const storms = stormCount(mask), before = stormSea(storms), after = card.storm ? stormSea(storms + 1) : before;
    // A passed storm card still moves the storm, which may reach a ship that waits at sea.
    const here = nodeSeas[node];
    const waitStruck = level >= 2 && card.storm && !!here && here === after;
    let best = solve(node, next) - 0.01 - (waitStruck ? 8 : 0);
    plans?.push({stay: true, value: best});
    const targets = destinations.nodes;
    for (let j = 0; j < targets.length; j++) {
      const target = targets[j], isExit = isExitNode[target];
      if (isExit && exit === -Infinity) continue;
      let value: number;
      if (isExit) value = exit - cost;
      else if (isPalaceNode[target]) { const goal = goalValue[target]; value = (goal === goal ? goal : -60) - cost; }
      else value = solve(target, next);
      if (level >= 2) {
        // A storm strikes at the first circle of its sea on the route, or where the ship ends after the storm moves.
        const sea = nodeSeas[target];
        if ((!!before && destinations.seas[j].has(before)) || (!!sea && sea === after)) value -= 8;
      }
      plans?.push({node: nodeIds[target], value});
      if (value > best) best = value;
    }
    return best;
  };
  const here = shipNode(room, color), start = here ? nodeIndex.get(here.id) : undefined;
  if (!here || start === undefined) return {value: -Infinity};
  const position = room.pieces![color] as Position;
  let best: Plan & {card?: Card} = {value: -Infinity};
  for (let i = 0; i < (first ? 1 : cards.length); i++) {
    // The first card sails from the ship's real place, under this turn's effects.
    const state = {pieces: {...room.pieces, [color]: position}, game, voyages: {...room.voyages, [color]: cards[i].id}};
    const plans: Plan[] = [];
    choices(start, 0, i, reachInfo(reachableFor(state as Room, color) as (Node & {route: string[]})[]), plans);
    for (const plan of plans) {
      // Ties go to the earlier card or node in a fixed order, so the choice is deterministic.
      if (plan.value > best.value + 1e-9) best = {...plan, card: cards[i]};
    }
  }
  return best;
}

/** The voyage card to commit in the select stage. */
export function pathingVoyageCard(room: Room, color: PlayerColor, level: number): string | undefined {
  if (level < 1) return chooseVoyageCard(room, color);
  return bestPlan(room, color, level).card?.path ?? chooseVoyageCard(room, color);
}
/** Moves for the active ship's voyage card in the resolve stage, best first. */
export function pathingMoves(room: Room, color: PlayerColor, level: number): RoomAction[] {
  const actions: RoomAction[] = [];
  const here = shipNode(room, color), targets = botTargets(room, color);
  const staying = here ? nodeScore(here, targets) : Infinity;
  const move = (node: Node | string) => { const id = typeof node === 'string' ? node : node.id; actions.push({type: 'move-ship', ship: color, node: id}, {type: 'choose-storm-order', choice: 'after', node: id}); };
  if (level >= 1) {
    const id = room.voyages?.[color], path = room.voyageInPlay?.[color];
    if (id && path) {
      const plan = bestPlan(room, color, level, {id, path, storm: !!voyageCardById(id)?.storm});
      if (plan.stay) actions.push({type: 'discard-voyage'}, {type: 'choose-storm-order', choice: 'after'});
      else if (plan.node) move(plan.node);
    }
  }
  // Level 0, and the fallback: move closer when possible, else pass the card; when passing is not allowed, take the best move anyway.
  const nodes = rankedDestinations(room, color).slice(0, 3);
  nodes.filter(node => nodeScore(node, targets) < staying).forEach(move);
  actions.push({type: 'discard-voyage'}, {type: 'choose-storm-order', choice: 'after'});
  nodes.forEach(move);
  return actions;
}

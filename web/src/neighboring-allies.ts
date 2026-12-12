import type { BoardGift, GameView, Palace, RoomState } from '../contracts.ts';
import { palaces, palaceGeography, isActiveAlly, landRegion } from './palaces.ts';
import { atPalace } from './palace-gifts.ts';
import { seaAt, seaIntersectsCircle } from './sea-geometry.ts';
import { atStartSite } from './board-sites.ts';

// Each pair shares a land border; adjacency is symmetric.
const landBorders = [
  ['lukka', 'hatti'], ['hatti', 'syria'], ['syria', 'phoenicia'],
  ['phoenicia', 'philistia'], ['philistia', 'egypt'], ['egypt', 'libya'],
  ['cyprus-north', 'cyprus-south'],
];

// Connections that cross a sea boundary at the palace markers.
const palaceConnections = [['ugarit', 'enkomi'], ['askalon', 'kourion']];
const linked = (pairs: string[][], a: string, b: string) => pairs.some(([x, y]) => (x === a && y === b) || (y === a && x === b));

/** Return the player's neighboring allied palace records, excluding the origin. */
export function neighboringAllies(game: GameView | null | undefined, color: string, palaceId: string) {
  const origin = palaceGeography[palaceId];
  if (!origin || !color) return [];
  return palaces.filter(palace => {
    const target = palaceGeography[palace.id];
    if (palace.id === palaceId || !target || !isActiveAlly(game, palace.id, color)) return false;
    return linked(palaceConnections, palaceId, palace.id) || landRegion(origin.land, game) === landRegion(target.land, game) ||
      linked(landBorders, origin.land, target.land) || origin.seas.some(sea => target.seas.includes(sea));
  });
}

// Links from an allied palace to neighboring allies of any player.
export function neighboringAllianceLinks(game: GameView | null | undefined, palaceId: string) {
  const color = game?.alliances?.[palaceId]?.[0];
  if (!color || game?.sackedPalaces?.[palaceId]?.length) return [];
  const colors = new Set(Object.values(game.alliances || {}).flat());
  return [...colors].flatMap(targetColor => neighboringAllies(game, targetColor, palaceId)
    .map(palace => ({ palace, color, targetColor })));
}

// A ship at a palace uses palace adjacency; at sea its circle may touch multiple seas.
export function alliesAdjacentToShip(room: RoomState | null | undefined, color: string): Palace[] {
  const position = room?.pieces?.[color], game = room?.game;
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y) || !game || !color) return [];
  const here = palaces.find(palace => atPalace(position, palace));
  if (here) {
    const neighbors = neighboringAllies(game, color, here.id);
    return isActiveAlly(game, here.id, color) ? [here, ...neighbors] : neighbors;
  }
  if (atStartSite(position) || !seaAt(position)) return [];
  return palaces.filter(palace => isActiveAlly(game, palace.id, color) &&
    palaceGeography[palace.id]?.seas.some(sea => seaIntersectsCircle(position, sea)));
}

export interface AllyGift { id: string; palaceId: string; gift: BoardGift }
// Keep stacks intact and preserve their board IDs and palace of origin.
export function giftsFromAdjacentAllies(room: RoomState | null | undefined, color: string): AllyGift[] {
  const allies = alliesAdjacentToShip(room, color);
  return Object.entries(room?.boardGifts || {}).flatMap(([id, gift]) => {
    const palace = allies.find(ally => atPalace(gift, ally));
    return palace && gift.kind !== 'damage' ? [{id, palaceId: palace.id, gift}] : [];
  });
}

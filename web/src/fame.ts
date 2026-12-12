import type { PlayerColor, RoomState } from '../contracts.ts';
import { hasExpert, hasExpertHealer } from './experts.ts';
import { catalogGift, giftFace, giftFame } from './gift-stacks.ts';
import { palaceBoardGifts } from './palace-gifts.ts';
import { isActiveAlly, palaces } from './palaces.ts';

/** The real Helen aboard a ship at the end of the game is worth this fame. */
export const HELEN_FAME = 150;
/** Each alliance token a hero has on an unsacked palace is worth this fame. */
export const ALLIANCE_FAME = 10;

/** One token per rival, up to three. trialFame in saved rooms is a net change, never a second award. */
export const trialFameStake = 25, maxFameTokens = 3;
export type FameGame = { players?: Record<string, { fameTokens?: PlayerColor[]; trialFame?: number } | undefined> } | null | undefined;
export const startingFameTokens = (game: FameGame) => Math.max(0, Math.min(maxFameTokens, Object.keys(game?.players || {}).length - 1));
export function tokenCount(game: FameGame, color: PlayerColor): number {
  const player = game?.players?.[color];
  if (!player) return 0;
  return player.fameTokens?.length ?? Math.max(0, startingFameTokens(game) + Math.trunc((player.trialFame || 0) / trialFameStake));
}

// Tokens retain their original color through transfers, including a return to their owner.
export function trialTokenFame(game: FameGame, color: PlayerColor): number {
  const player = game?.players?.[color];
  // Legacy saves only record net transfers, so only a positive balance proves a gain.
  if (!player?.fameTokens) return Math.max(0, player?.trialFame ?? 0);
  return player.fameTokens.reduce((score, origin) => score + (origin === color ? 0 : trialFameStake), 0);
}

/**
 * Helen fame of one hero. A client view holds it as players[color].helenFame, which the server sets only
 * for the viewer's own hero (all heroes in solo play and at the end of the game). The server reads the
 * hidden token identities; a hero who left the board keeps the Helen fame doubled at exit.
 */
export function helenFame(room: RoomState, color: PlayerColor): number {
  const player = room.game?.players?.[color];
  if (player?.helenFame !== undefined) return player.helenFame;
  if (player?.exitFame !== undefined) return player.exitHelenFame || 0;
  return (room.game?.helens || []).some(token => token.owner === color && token.identity === 'helen') ? HELEN_FAME : 0;
}

/**
 * Calculate fame from the current board, without mutating or caching game state.
 * withHelen false gives the fame every hero can see (for bots that rank rivals and the public session list).
 */
export function playerFame(room: RoomState, color: PlayerColor, withHelen = true): number {
  return publicFame(room, color) + (withHelen ? helenFame(room, color) : 0);
}

/** Where a hero's fame comes from; the parts add up to playerFame. A hero who left the board shows it all as exit fame. */
export interface FameBreakdown { helen: number; shipGifts: number; allyGifts: number; alliances: number; sacks: number; experts: number; phantoms: number; trial: number; exit: number }
export function fameBreakdown(room: RoomState, color: PlayerColor): FameBreakdown {
  const player = room.game?.players?.[color];
  const parts: FameBreakdown = {helen: 0, shipGifts: 0, allyGifts: 0, alliances: 0, sacks: 0, experts: 0, phantoms: 0, trial: 0, exit: 0};
  if (player?.exitFame !== undefined) { parts.exit = player.exitFame + (player.exitHelenFame || 0); return parts; }
  parts.helen = helenFame(room, color);
  const cargo = player?.cargo || [];
  const allies = palaces.filter(palace => isActiveAlly(room.game, palace.id, color));
  const groups = [cargo.filter(gift => gift.slot && gift.kind !== 'expert'), allies.flatMap(palace => palaceBoardGifts(room, palace))];
  const totals = groups.map(() => ({copper: 0, tin: 0, other: 0}));
  groups.forEach((gifts, i) => { for (const gift of gifts) {
    const name = (catalogGift(gift)?.names || gift.names)?.[giftFace(gift)]?.toLowerCase();
    totals[i][name === 'copper ingot' ? 'copper' : name === 'tin ingot' ? 'tin' : 'other'] += giftFame(gift);
  } });
  // Copper and tin multiply together: split the ingot fame by where the ingots are.
  const copper = totals[0].copper + totals[1].copper, tin = totals[0].tin + totals[1].tin;
  const ingotFame = copper && tin ? copper * tin : copper + tin, ingots = copper + tin;
  const share = (i: number) => ingots ? ingotFame * (totals[i].copper + totals[i].tin) / ingots : 0;
  parts.shipGifts = totals[0].other + share(0); parts.allyGifts = totals[1].other + share(1);
  parts.alliances = ALLIANCE_FAME * allies.length;
  parts.sacks = palaces.filter(palace => room.game?.sackedPalaces?.[palace.id]?.includes(color)).reduce((sum, palace) => sum + 10 * palace.rank, 0);
  parts.experts = (hasExpertHealer(cargo) ? 25 : 0) + (hasExpert(cargo, 'Famous Singer') ? 25 : 0);
  parts.phantoms = player?.redeemedPhantomFame || 0; parts.trial = trialTokenFame(room.game, color);
  return parts;
}

// Bot Lab opts in per simulation. Keep hidden scoring details out of room state and saved games.
const exitSources = new WeakMap<RoomState, Map<PlayerColor, FameBreakdown>>();
export function trackFameSources(room: RoomState) {
  exitSources.set(room, new Map());
}

export function captureExitSources(room: RoomState, color: PlayerColor) {
  const sources = exitSources.get(room);
  if (!sources) return;
  const parts = fameBreakdown(room, color);
  for (const key of Object.keys(parts) as (keyof FameBreakdown)[]) parts[key] *= 2;
  sources.set(color, parts);
}

export function finalFameSources(room: RoomState, color: PlayerColor) {
  const parts = exitSources.get(room)?.get(color);
  // Helen is locked separately. Report the actual award, even if it differs from the pre-exit value.
  return parts ? {...parts, helen: helenFame(room, color)} : fameBreakdown(room, color);
}

/** Fame without Helen. A hero who left the board keeps the doubled fame from the time they left. */
export function publicFame(room: RoomState, color: PlayerColor): number {
  const locked = room.game?.players?.[color]?.exitFame;
  if (locked !== undefined) return locked;
  const cargo = room.game?.players?.[color]?.cargo || [];
  const shipGifts = cargo.filter(gift => gift.slot && gift.kind !== 'expert');
  const allies = palaces.filter(palace => isActiveAlly(room.game, palace.id, color));
  const alliedGifts = allies.flatMap(palace => palaceBoardGifts(room, palace));
  const sackedFame = palaces.filter(palace => room.game?.sackedPalaces?.[palace.id]?.includes(color))
    .reduce((sum, palace) => sum + 10 * palace.rank, 0);
  const totals = {copper: 0, tin: 0, other: 0};
  for (const gift of [...shipGifts, ...alliedGifts]) {
    const name = (catalogGift(gift)?.names || gift.names)?.[giftFace(gift)]?.toLowerCase();
    const key = name === 'copper ingot' ? 'copper' : name === 'tin ingot' ? 'tin' : 'other';
    totals[key] += giftFame(gift);
  }
  const ingotFame = totals.copper && totals.tin ? totals.copper * totals.tin : totals.copper + totals.tin;
  return totals.other + ingotFame +
    (hasExpertHealer(cargo) ? 25 : 0) + (hasExpert(cargo, 'Famous Singer') ? 25 : 0) + sackedFame + ALLIANCE_FAME * allies.length +
    (room.game?.players?.[color]?.redeemedPhantomFame || 0) + trialTokenFame(room.game, color);
}

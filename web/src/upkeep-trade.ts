import type { BoardGift, GameView, Palace, PlayerColor, RoomState, UpkeepTradeOffer } from '../contracts.ts';
import { palaces, palaceById, palaceGeography, landRegion } from './palaces.ts';
import { atPalace, canStorePalaceGift } from './palace-gifts.ts';
import { turnOrder, upkeepOwner } from './game-state.ts';
import { normalized } from './board-sites.ts';

type GameLike = Partial<GameView> | null | undefined;

// Ugarit and Askalon sit on a sea boundary that touches these palaces' seas.
const sharedShores = [['ugarit', 'enkomi'], ['askalon', 'kourion']];

/** Trade partners share a land region or a sea; land borders alone are not enough. */
export function tradeNeighbors(a: string, b: string, game?: GameLike) {
  const first = palaceGeography[a], second = palaceGeography[b];
  if (!first || !second || a === b) return false;
  return landRegion(first.land, game) === landRegion(second.land, game) || first.seas.some(sea => second.seas.includes(sea)) ||
    sharedShores.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}
/** Allied palaces of any hero that can trade with this palace. */
export function tradePartners(game: GameLike, palaceId: string | null | undefined): Palace[] {
  if (!palaceId || !upkeepOwner(game, palaceId)) return [];
  return palaces.filter(palace => tradeNeighbors(palaceId, palace.id, game) && !!upkeepOwner(game, palace.id));
}
/** A hero's allied palaces with at least one trade partner. */
export function tradingPalaces(game: GameLike, color: PlayerColor | null | undefined): Palace[] {
  return color ? palaces.filter(palace => upkeepOwner(game, palace.id) === color && tradePartners(game, palace.id).length) : [];
}
/** Heroes who can trade this upkeep, in turn order. */
export function upkeepTraders(game: GameLike): PlayerColor[] {
  return turnOrder(game).filter(color => tradingPalaces(game, color).length);
}
/** Gifts that can change hands at a palace (damage never trades). */
export function tradeableGifts(room: Pick<RoomState, 'boardGifts'>, palace: Palace | null | undefined): [string, BoardGift][] {
  return Object.entries(room.boardGifts || {}).filter(([, gift]) => gift.kind !== 'damage' && atPalace(gift, palace));
}
/** A traded gift is stored on arrival when there is room, and otherwise circulates. */
export function placeTradedGift(room: Pick<RoomState, 'boardGifts'>, id: string, gift: BoardGift, palace: Palace) {
  const others = Object.entries(room.boardGifts || {}).filter(([key, other]) => key !== id && atPalace(other, palace)).map(([, other]) => other);
  room.boardGifts[id] = {...gift, ...normalized(palace), slot: null, palaceArea: canStorePalaceGift(gift, others, palace.rank) ? 'stored' : 'circulating'};
}

export interface TradeSelection { mine?: string | null; partner?: string | null; give?: string[]; take?: string[] }
/** Resolve a trader's selection against the current board, falling back to the first valid palaces. */
export function resolveTradeSelection(room: Pick<RoomState, 'boardGifts' | 'game'>, color: PlayerColor | null | undefined, selection: TradeSelection = {}) {
  const game = room.game, own = tradingPalaces(game, color);
  const mine = own.find(palace => palace.id === selection.mine) || own[0] || null;
  const partners = tradePartners(game, mine?.id);
  const partner = partners.find(palace => palace.id === selection.partner) || partners[0] || null;
  const partnerOwner = upkeepOwner(game, partner?.id);
  const mineIds = new Set(tradeableGifts(room, mine).map(([id]) => id)), partnerIds = new Set(tradeableGifts(room, partner).map(([id]) => id));
  return {own, mine, partners, partner, partnerOwner, ownPartner: !!partner && partnerOwner === color,
    give: (selection.give || []).filter(id => mineIds.has(id)), take: (selection.take || []).filter(id => partnerIds.has(id))};
}
/** Check a proposed offer against the board; returns a normalized offer or null. */
export function validTradeOffer(room: Pick<RoomState, 'boardGifts' | 'game'>, color: PlayerColor, raw: unknown): UpkeepTradeOffer | null {
  const offer = raw as Partial<UpkeepTradeOffer> | null;
  if (!offer || typeof offer.fromPalace !== 'string' || typeof offer.toPalace !== 'string' || !Array.isArray(offer.give) || !Array.isArray(offer.take)) return null;
  const from = palaceById(offer.fromPalace), to = palaceById(offer.toPalace), owner = upkeepOwner(room.game, to?.id);
  if (!from || !to || upkeepOwner(room.game, from.id) !== color || !owner || owner === color || !room.game?.players?.[owner] || !tradeNeighbors(from.id, to.id, room.game)) return null;
  const valid = (ids: unknown[], palace: Palace) => {
    const available = new Set(tradeableGifts(room, palace).map(([id]) => id));
    return ids.every(id => typeof id === 'string' && available.has(id)) && new Set(ids).size === ids.length;
  };
  if (!offer.give.length && !offer.take.length || !valid(offer.give, from) || !valid(offer.take, to)) return null;
  return {from: color, to: owner, fromPalace: from.id, toPalace: to.id, give: [...offer.give] as string[], take: [...offer.take] as string[]};
}

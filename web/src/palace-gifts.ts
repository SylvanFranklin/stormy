import type { BoardGift, Gift, Palace, Position, RoomState } from '../contracts.ts';
import { giftWeight } from './ship-slots.ts';
import { canStackGifts, catalogGift } from './gift-stacks.ts';
import { boardSize } from './board-sites.ts';
import { isActiveAlly, isSacked } from './palaces.ts';
import { gridNodeById } from './voyage.ts';

/** Palace gifts and ships sit exactly on the palace artwork. */
// Accepts any cargo or board gift; gifts without a board position are never at a palace.
export function atPalace(item: Position | Gift | null | undefined, palace: Position | null | undefined) {
  const position=item as Partial<Position>;
  return !!position && !!palace && Math.abs(position.x * boardSize.width - palace.x) < .01 && Math.abs(position.y * boardSize.height - palace.y) < .01;
}
export function palaceBoardGifts(room: Pick<RoomState, 'boardGifts'>, palace: Position | null | undefined): BoardGift[] {
  return Object.values(room.boardGifts || {}).filter(gift => atPalace(gift, palace));
}
export function palaceGiftArea(gift: Gift) { return gift.palaceArea || 'stored'; }
export function canTradeAtPalace(room: RoomState, palace: Palace | null | undefined, color: string) {
  return isActiveAlly(room.game, palace?.id, color) && atPalace(room.pieces?.[color], palace);
}

export function canRepairAtPalace(room: RoomState, palace: Palace | null | undefined, color: string) {
  const node=gridNodeById(palace?.node);
  return room.game?.phase === 'end' && !room.game.arrivalDrawsPending && room.game.roundPhase !== 'voyage' && room.game.activePlayer === color &&
    !!palace && !isSacked(room.game, palace.id) &&
    (atPalace(room.pieces?.[color], palace) || atPalace(room.pieces?.[color], node));
}

// Accept the historical catalog name when loading older gifts.
export function isPalaceSoldier(gift: Gift | null | undefined) {
  return !!gift && !gift.faceUp && ['rowers', 'sea people', 'sea peoples'].includes((catalogGift(gift)?.names?.back || gift.names?.back || '').toLowerCase());
}
export function palaceStoredCounts(gifts: Gift[]) {
  const stored=gifts.filter(gift=>palaceGiftArea(gift)==='stored');
  return {soldiers:stored.filter(isPalaceSoldier).length, gifts:stored.filter(gift=>!isPalaceSoldier(gift)).length};
}
export function canStorePalaceGift(gift: Gift | null | undefined, gifts: Gift[], rank: number) {
  if (!gift || gift.kind==='damage' || giftWeight(gift)==='light') return false;
  const counts=palaceStoredCounts(gifts.filter(other=>other!==gift));
  return (isPalaceSoldier(gift) ? counts.soldiers : counts.gifts) < rank;
}

// Store all can also merge matching commodities even when storage is full.
export function canStoreAllPalaceGifts(gifts: Gift[], rank: number) {
  const stored=gifts.filter(gift=>palaceGiftArea(gift)==='stored');
  // Compare by array position: palace gifts are keyed by board id, not gift id.
  const at=(gift: Gift, index: number) => ({...gift,id:String(index)});
  return gifts.some((gift,index) => {
    if (gift.kind==='damage' || giftWeight(gift)==='light') return false;
    if (palaceGiftArea(gift)==='stored') return stored.some(other=>other!==gift && canStackGifts(at(gift,index), at(other,gifts.indexOf(other))));
    return canStorePalaceGift(gift,gifts,rank) || stored.some(other=>canStackGifts(at(gift,index), at(other,gifts.indexOf(other))));
  });
}

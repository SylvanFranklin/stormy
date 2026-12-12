import type { BoardGift, Gift, Palace, Room, RoomState } from '../contracts.ts';
import { palaces, palaceById } from './palaces.ts';
import { upkeepCanAct, upkeepEntry, upkeepOwner } from './game-state.ts';
import { atPalace, canTradeAtPalace, palaceBoardGifts, palaceGiftArea, canStorePalaceGift } from './palace-gifts.ts';
import { canStackGifts, combineGifts, giftComponents, detachedGift } from './gift-stacks.ts';

/** Ship cargo can be freely rearranged and staged while loading at a port or after a storm. */
export function cargoLoading(room: RoomState) {
  return !!room.game?.interceptPlunder || room.game?.phase === 'paris' || room.game?.phase === 'hospitality' || (room.game?.phase === 'end' && room.game.roundPhase !== 'voyage' && !!room.game.palaceId) || !!room.game?.encounter?.portPending || !!room.game?.sack?.loading || ['result','cargo','shipwreck'].includes(room.game?.stormEncounter?.stage);
}

function locations(room: Room, color: string) {
  const game = room.game, cargo = game.players[color]?.cargo;
  if (!cargo) return null;
  // Trading heroes work with all their own allies; generating heroes with their current palace.
  const tradeStage = game.phase === 'upkeep' && game.upkeep?.stage === 'trade';
  const palace = game.phase === 'upkeep' && !tradeStage ? palaceById(upkeepEntry(game, color as any)?.palaceId) : null;
  if (game.phase === 'upkeep' && !tradeStage && !palace) return null;
  const trading = palace && canTradeAtPalace(room, palace, color);
  if (game.phase === 'upkeep' ? !upkeepCanAct(game, color as any) : color !== game.activePlayer) return null;
  const find = (id: string): {gift: Gift; aboard: boolean; palace: Palace | null} | null => {
    const aboard = cargo.find(g => g.id === id);
    if (aboard && (game.phase !== 'upkeep' || trading)) return {gift: aboard, aboard: true, palace: null};
    const gift = room.boardGifts?.[id];
    const site = gift && (palace ? atPalace(gift,palace) && palace : palaces.find(p=>atPalace(gift,p) && (!tradeStage || upkeepOwner(game,p.id) === color)));
    return site ? {gift: {...gift, id}, aboard: false, palace: site} : null;
  };
  return {cargo, palace, find};
}

export function stackGifts(room: Room, sourceId: string, targetId: string, color: string = room.game.activePlayer) {
  if (typeof sourceId !== 'string' || typeof targetId !== 'string' || sourceId === targetId) return false;
  const context = locations(room, color);
  if (!context) return false;
  const source = context.find(sourceId), target = context.find(targetId);
  if (!source || !target || !canStackGifts(source.gift, target.gift)) return false;
  if (!source.aboard && !target.aboard && source.palace.id !== target.palace.id) return false;
  if (source.aboard !== target.aboard && room.game.phase !== 'upkeep') return false;
  if (source.aboard && target.aboard && room.game.phase !== 'upkeep' && !cargoLoading(room) && (!source.gift.slot || !target.gift.slot)) return false;
  const combined = combineGifts(target.gift, source.gift);
  if (source.aboard) context.cargo.splice(context.cargo.findIndex(g => g.id === sourceId), 1);
  else delete room.boardGifts[sourceId];
  if (target.aboard) context.cargo[context.cargo.findIndex(g => g.id === targetId)] = combined;
  else room.boardGifts[targetId] = {...room.boardGifts[targetId], ...combined};
  return true;
}

export function splitGift(room: Room, giftId: string, color: string = room.game.activePlayer) {
  if (typeof giftId !== 'string') return false;
  const context = locations(room, color), found = context?.find(giftId);
  if (!found?.gift.components || found.gift.components.length < 2) return false;
  const parts: Gift[] = giftComponents(found.gift).map(detachedGift);
  if (found.aboard) {
    // A single ship slot cannot hold all the separated tokens.
    if (found.gift.slot || !cargoLoading(room)) return false;
    const index = context.cargo.findIndex(g => g.id === giftId);
    context.cargo.splice(index, 1, ...parts.map((gift): Gift => ({...gift, slot: null})));
  } else {
    const {x, y} = room.boardGifts[giftId], area = palaceGiftArea(found.gift);
    delete room.boardGifts[giftId];
    const palaceGifts = palaceBoardGifts(room, found.palace);
    for (const gift of parts) {
      const palaceArea = area === 'stored' && canStorePalaceGift(gift,palaceGifts,found.palace.rank) ? 'stored' : 'circulating';
      const placed: BoardGift = {...gift, x, y, slot: null, palaceArea};
      room.boardGifts[gift.id] = placed; palaceGifts.push(placed);
    }
  }
  return true;
}

export function autoMergeStaging(room: Room) {
  if (!cargoLoading(room)) return false;
  const cargo = room.game.players[room.game.activePlayer].cargo;
  let merged = false;
  for (const id of cargo.filter(gift => !gift.slot).map(gift => gift.id)) {
    let target = cargo.find(gift => gift.id === id);
    if (!target) continue;
    for (const source of [...cargo]) {
      if (!source.slot && canStackGifts(source,target) && stackGifts(room,source.id,target.id)) {
        merged = true;
        target = cargo.find(gift => gift.id === id);
      }
    }
  }
  return merged;
}

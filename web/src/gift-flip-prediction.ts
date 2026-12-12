import { normalized } from './board-sites.ts';
import { palaceById, palaces } from './palaces.ts';
import { atPalace } from './palace-gifts.ts';
import { upkeepEntry } from './game-state.ts';
import { cargoLoading } from './gift-actions.ts';
import { canPlaceCargo } from './ship-slots.ts';
import { canStackGifts, combineGifts } from './gift-stacks.ts';

interface PendingGiftAction {
  type: string; id: string; player: string; slot?: string | null; targetId?: string;
}

/** Replay visual predictions over a server snapshot; the server validates every action. */
export function predictGiftFlips<T>(snapshot: T, pending: PendingGiftAction[]): T {
  if (!pending.length) return snapshot;
  const source: any = snapshot;
  const room: any = {...source};
  if (source.game) room.game = {...source.game, ...(source.game.players ? {players:{...source.game.players}} : {})};
  if (source.boardGifts) room.boardGifts = Object.fromEntries(Object.entries(source.boardGifts).map(([id,gift]) => [id,{...(gift as object)}]));
  const copiedPlayers = new Set<string>();
  for (const action of pending) {
    const player = room.game?.players?.[action.player];
    if (player && !copiedPlayers.has(action.player)) {
      room.game.players[action.player] = {...player, ...(player.cargo ? {cargo:player.cargo.map((gift: object) => ({...gift}))} : {})};
      copiedPlayers.add(action.player);
    }
    const cargo = room.game?.players?.[action.player]?.cargo || [];
    const board = room.boardGifts || {};
    const index = cargo.findIndex((item: any) => item.id === action.id);
    const gift = index < 0 ? board[action.id] : cargo[index];
    if (!gift) continue;
    if (action.type === 'flip-cargo' || action.type === 'flip-upkeep-gift') {
      if (!gift.components) {
        gift.faceUp = !gift.faceUp;
        if (action.type === 'flip-cargo' && gift.slot && cargoLoading(room) && !canPlaceCargo(cargo,gift,gift.slot)) {
          gift.slot = null;
        }
      }
    } else if (action.type === 'stack-gifts' && action.targetId) {
      const targetIndex = cargo.findIndex((item: any) => item.id === action.targetId);
      const target = targetIndex < 0 ? board[action.targetId] : cargo[targetIndex];
      if (!target) continue;
      const combined = combineGifts({...target,id:action.targetId}, {...gift,id:action.id});
      if (index < 0) delete board[action.id]; else cargo.splice(index, 1);
      if (targetIndex < 0) board[action.targetId] = combined;
      else cargo[cargo.findIndex((item: any) => item.id === action.targetId)] = combined;
    } else if (action.type === 'move-cargo' && index >= 0) {
      const slot = action.slot ?? null;
      const target = slot && cargo.find((other: any) => other.id !== gift.id && other.slot === slot && canStackGifts(gift,other));
      if (target) {
        const combined = combineGifts(target,gift);
        cargo.splice(index,1);
        cargo[cargo.findIndex((item: any) => item.id === target.id)] = combined;
        continue;
      }
      if (slot && !canPlaceCargo(cargo,gift,slot)) {
        for (const other of cargo) if (other.id !== gift.id && other.slot === slot) other.slot = cargoLoading(room) ? null : gift.slot;
      }
      gift.slot = slot;
    } else if (action.type === 'move-upkeep-gift') {
      const slot = action.slot;
      if (slot === 'stored' || slot === 'circulating') {
        const palace = room.game?.upkeep?.stage === 'trade' ? palaces.find(site => atPalace(gift,site)) : palaceById(upkeepEntry(room.game,action.player as any)?.palaceId);
        if (!palace) continue;
        if (index >= 0) cargo.splice(index,1);
        board[action.id] = {...gift,...normalized(palace),slot:null,palaceArea:slot};
      } else if (slot) {
        const target = cargo.find((other: any) => other.id !== action.id && other.slot === slot && canStackGifts({...gift,id:action.id},other));
        if (target) {
          const combined = combineGifts(target,{...gift,id:action.id});
          if (index >= 0) cargo.splice(index,1); else delete board[action.id];
          cargo[cargo.findIndex((item: any) => item.id === target.id)] = combined;
          continue;
        }
        if (index >= 0) gift.slot = slot;
        else {
          const {x,y,palaceArea,...loaded} = gift;
          cargo.push({...loaded,id:action.id,slot});
          delete board[action.id];
        }
      }
    }
  }
  return room;
}

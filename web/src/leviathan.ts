import type { RoomState } from '../contracts.ts';
import { nearestGridNode } from './voyage.ts';
import { seaDataForNode } from './sea-data.ts';
import { atStartSite } from './board-sites.ts';
import { turnOrder, voyageFinishing } from './game-state.ts';

/** Heroes at sea in dark water, away from palaces and the departure box. */
export function leviathanTargets(room: RoomState) {
  return turnOrder(room.game).filter(color => {
    const player=room.game.players[color], position=room.pieces?.[color];
    if (!player || !position || player.shipwrecked || player.encounterPalace || atStartSite(position)) return false;
    const node=nearestGridNode(position), water=node && seaDataForNode(node.id);
    return !!node && !node.palace && !!water?.sea && water.shade==='dark';
  });
}

/** Whether the active hero can offer Leviathan in the current inter-voyage window. */
export function leviathanAvailable(room: RoomState, color: string) {
  const game = room.game;
  return !!game && game.activePlayer === color && !game.stormEncounter && !game.stormGroup && !game.helenLook && !game.interceptPlunder &&
    (game.phase === 'voyage' && game.voyageStage === 'inter-voyage' || voyageFinishing(game)) && leviathanTargets(room).length > 0;
}

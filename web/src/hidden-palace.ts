import type { RoomState } from '../contracts.ts';

export function canPlayHidden(room: RoomState, color: string) {
  const game=room.game;
  return !!game && game.phase==='voyage' && game.voyageStage==='inter-voyage' && game.activePlayer===color && !game.stormEncounter && !game.stormGroup && !game.helenLook;
}

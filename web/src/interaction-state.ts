import type { HelenIdentityReveal, RoomView } from '../contracts.ts';
import { awaitingResponse, voyageFinishing } from './game-state.ts';
// Stable cell codes for the game panel.
// Refer to a cell by its data-interaction-state code when changing the live UI.
export function interactionState(state: Partial<RoomView>, player: string, themePreview: string | null, lookReveal: HelenIdentityReveal | null) {
  const game = state.game;
  if (game?.zeusResponse) return awaitingResponse(game.zeusResponse, player) ? 'zeus-response' : 'waiting';
  if (game?.stormResponse) return awaitingResponse(game.stormResponse, player) ? 'storm-response' : 'waiting';
  if (game?.beggingResponse) return awaitingResponse(game.beggingResponse, player) ? 'begging-response' : 'waiting';
  if (themePreview) return 'theme';
  if (game?.phase === 'welcome' || game?.phase === 'handoff') return game.phase;
  if (game?.helenLook?.source === 'escape') return game.helenLook.player === player || !state.lobby ? 'look' : 'waiting';
  if (game && state.lobby && game.activePlayer !== player) return 'waiting';
  if (game?.helenLook) return lookReveal ? 'look-reveal' : 'look';
  if (game?.stormEncounter) return `storm-${game.stormEncounter.stage}`;
  if (!game) return 'empty';
  if (game.phase === 'voyage' && game.voyageStage === 'select') return 'voyage-select';
  if (game.phase === 'upkeep' || game.phase === 'voyage') return game.phase;
  if (voyageFinishing(game)) return 'voyage-finish';
  if (game.phase === 'end') return game.turn === 12 ? 'final-turn' : 'end';
  if (game.phase !== 'hospitality') return 'complete';
  if (game.encounterStep === 'helen') return game.helenOptions?.canSwap ? 'helen-compare' : 'helen';
  if (game.encounterStep === 'oracle') return 'oracle';
  if (!game.palaceChoice && !game.encounter) return 'arrival';
  if (game.palaceChoice === 'diplomacy' && game.diplomacy?.beggedOff && !game.diplomacy.roll) return 'diplomacy-begged-off';
  if (game.palaceChoice === 'diplomacy') return (game.diplomacy?.roll || game.diplomacy?.automatic) ? `diplomacy-${game.diplomacy.success ? 'success' : 'failure'}` : 'diplomacy';
  if (game.palaceChoice === 'sack') return game.sack?.loading ? 'sack-loading' : game.sack?.roll ? `sack-${game.sack.success ? 'success' : 'failure'}` : 'sack';
  if (!game.encounter) return 'hospitality-unavailable';
  if (game.encounter.needsValue) return 'hospitality-value';
  if (game.encounter.drawPending) return 'hospitality-draw';
  if (game.encounter.portPending) return 'hospitality-port';
  return 'hospitality-finish';
}

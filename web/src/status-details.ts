import type { GameView, PlayerColor, ResponseWindow } from '../contracts.ts';
import { turnOrder, upkeepController, upkeepGenerating } from './game-state.ts';

export interface StatusDetail { players: PlayerColor[]; action: string; waiting?: boolean; priority?: boolean; compact?: string }

/** Describe the shared decision currently visible to the room. */
export function statusDetail(game: Partial<GameView> | null | undefined, palaceName?: string): StatusDetail | null {
  if (!game) return null;
  const response = game.zeusResponse || game.stormResponse || game.beggingResponse || game.diceResponse || game.soloStormResponse;
  if (response) {
    const played = response === game.stormResponse ? game.stormResponse?.playedCard : undefined;
    const players = played ? [played.player] : (response as ResponseWindow).players.filter(color => !response.passed.includes(color));
    if (players.length) return {players,action:played ? 'continuing after a theme card' : 'respond',waiting:!played,priority:true,compact:played ? 'theme card' : 'response'};
  }
  if (game.helenLook) {
    const players=game.helenLook.pendingPlayers || (game.helenLook.player ? [game.helenLook.player] : game.activePlayer ? [game.activePlayer] : []);
    if (players.length) return {players,action:'examining a Helen',priority:true,compact:'Helen'};
  }
  if (game.stormEncounter || game.stormGroup) return null;
  if (game.roundPhase === 'encounter') {
    const players=turnOrder(game).filter(color => game.players?.[color]?.voyageThemePending && !game.players[color].shipwrecked && !game.players[color].voyageFinishPending);
    if (players.length) return {players,action:'drawing theme cards',compact:'arrival'};
  }
  if (game.phase === 'voyage' && game.voyageStage === 'inter-voyage' && game.interVoyageQueue?.length) return {players:game.interVoyageQueue,action:'deciding whether to play a theme card',compact:'voyage cards'};
  const active=game.activePlayer;
  if (game.phase === 'upkeep') {
    const generating=upkeepGenerating(game);
    if (generating.length) return {players:generating,action:`generating gifts${palaceName ? ` at ${palaceName}` : ''}`,compact:generating.length > 1 ? 'generating gifts' : undefined};
    if (game.upkeep?.offer) return {players:[game.upkeep.offer.to],action:'answer a trade offer',waiting:true};
    const controller=upkeepController(game);
    if (controller) return {players:[controller],action:'trading'};
  }
  if (!active) return null;
  if (game.phase === 'paris' && !game.startingMasterShipwork) return {players:[active],action:'loading gifts'};
  if (game.phase !== 'hospitality') return null;
  if (game.encounter?.portPending || game.sack?.loading) return {players:[active],action:'loading gifts',priority:true};
  if (game.encounterStep === 'oracle') return {players:[active],action:'consulting the oracle'};
  if (game.encounterStep === 'helen') return {players:[active],action:'resolving the Helen encounter'};
  if (game.encounterStep === 'hosting' && game.palaceChoice === 'diplomacy') return {players:[active],action:'attempting an alliance'};
  if (game.encounterStep === 'hosting' && game.palaceChoice === 'hospitality') return {players:[active],action:'receiving hospitality'};
  return null;
}

/** Format the status heading without lengthy descriptions for shared windows. */
export function formatStatusDetail(detail: StatusDetail | null, names: Record<string, string>): string {
  if (!detail?.players.length) return '';
  const players = detail.players.map(color => names[color] || color).join(', ');
  if (detail.compact) return `${players} ${detail.compact}`;
  return detail.waiting ? `Waiting for ${players} to ${detail.action}` : `${players} ${detail.players.length === 1 ? 'is' : 'are'} ${detail.action}`;
}

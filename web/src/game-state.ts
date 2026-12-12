import type { Game, GameView, PlayerColor, ResponseWindow } from '../contracts.ts';

// Pure queries about game state, shared by the server, rules, and browser.
type GameLike = Partial<GameView> | null | undefined;

export function turnOrder(game: GameLike): PlayerColor[] {
  return (game?.playerOrder || Object.keys(game?.players || {}) as PlayerColor[]).filter(color => !game?.players?.[color]?.exitedBoard);
}

/** Whether the turn tracker shows arrival for this player. */
/** A player still holding Delay cards sits out the opening weeks of the voyage, one week per card. */
export function sittingOut(game: GameLike | null | undefined, color: PlayerColor | null | undefined): boolean {
  const player = color ? game?.players?.[color] : undefined;
  return !!player && !player.voyageDone && (player.voyageDelays || 0) > 0;
}
export function playerArriving(game: GameLike, color: PlayerColor | null | undefined): boolean {
  if (!game || !color || ['helen-year', 'upkeep'].includes(game.phase || '')) return false;
  const player = game.players?.[color];
  return !!((game.roundPhase === 'encounter' && player?.voyageThemePending && !player.shipwrecked)
    || (game.phase === 'hospitality' && game.encounterStep === 'arrival' && game.activePlayer === color));
}

/** Other heroes still sailing after this player reaches a palace. */
export function palaceWaitingVoyagers(game: GameLike, color: PlayerColor | null | undefined): PlayerColor[] {
  const player=color && game?.players?.[color];
  if (!game || game.roundPhase !== 'voyage' || !player?.voyageDone || !player.encounterPalace) return [];
  return turnOrder(game).filter(other => other !== color && !!game.players?.[other] && !game.players[other].voyageDone && !game.players[other].shipwrecked);
}

/** Palace arrivals act first, followed by players who finished at sea. */
export function encounterOrder(game: GameLike): PlayerColor[] {
  const order = turnOrder(game);
  const arrivals = (game?.palaceArrivals || []).map(arrival => arrival.player).filter(color => order.includes(color));
  return [...new Set([...arrivals, ...order])];
}

/** The next eligible hero within the current encounter round. */
export function nextEncounterPlayer(game: GameLike): PlayerColor | undefined {
  // Asynchronous encounters never hand off to another hero.
  if (!game || game.roundPhase !== 'encounter' || game.asyncEncounters) return undefined;
  const order = encounterOrder(game), index = order.indexOf(game.activePlayer);
  if (index < 0) return undefined;
  return order.slice(index + 1).find(color => !game.players?.[color]?.shipwrecked);
}

/** Hero named on an encounter end button, including the next turn's first hero. */
export function encounterHandoffPlayer(game: GameLike): PlayerColor | undefined {
  if (!game || game.roundPhase !== 'encounter' || game.asyncEncounters) return undefined;
  const next = nextEncounterPlayer(game) || ((game.turn ?? 12) < 12 ? encounterOrder(game)[0] : undefined);
  return next === game.activePlayer ? undefined : next;
}

/** The hero allied with an upkeep palace; the ally manages it whether or not their ship is present. */
export function upkeepOwner(game: GameLike, palaceId: string | undefined): PlayerColor | undefined {
  if (!palaceId || game?.sackedPalaces?.[palaceId]?.length) return undefined;
  return game?.alliances?.[palaceId]?.find(color=>!game.players?.[color]?.exitedBoard) as PlayerColor | undefined;
}
/** The palaces one hero generates gifts for this upkeep, in board order. */
export function upkeepEntries(game: GameLike, color: PlayerColor | null | undefined) {
  return color ? (game?.upkeep?.palaces || []).filter(entry=>upkeepOwner(game,entry.palaceId)===color) : [];
}
/** Heroes still generating gifts, in turn order. */
export function upkeepGenerating(game: GameLike): PlayerColor[] {
  const upkeep=game?.upkeep;
  if (game?.phase !== 'upkeep' || !upkeep || upkeep.stage === 'trade') return [];
  const owners=upkeep.palaces.map(entry=>upkeepOwner(game,entry.palaceId)).filter(Boolean) as PlayerColor[];
  return [...new Set([...turnOrder(game).filter(color=>owners.includes(color)), ...owners])].filter(color=>!upkeep.ready?.includes(color));
}
/** The palace this hero is generating gifts for, if they are still generating. */
export function upkeepEntry(game: GameLike, color: PlayerColor | null | undefined) {
  if (!color || !upkeepGenerating(game).includes(color)) return undefined;
  const entries=upkeepEntries(game,color);
  return entries[Math.min(game.upkeep.cursors?.[color] ?? 0, entries.length-1)];
}
/** The hero currently trading, or the hero answering their offer. */
export function upkeepTrader(game: GameLike): PlayerColor | undefined {
  const upkeep=game?.phase === 'upkeep' ? game.upkeep : null;
  return upkeep?.stage === 'trade' ? upkeep.traders?.[upkeep.trader ?? 0] : undefined;
}
/**
 * The hero the shared upkeep waits on first: the first hero still generating, the current
 * trader, or the hero answering a trade offer. Solo play follows this hero.
 */
export function upkeepController(game: GameLike): PlayerColor | undefined {
  if (game?.phase !== 'upkeep') return undefined;
  const upkeep=game.upkeep;
  if (!upkeep?.palaces?.length) return game.activePlayer;
  if (upkeep.stage === 'trade') return upkeep.offer ? upkeep.offer.to : upkeepTrader(game);
  return upkeepGenerating(game)[0];
}
/** Whether this hero may manage upkeep gifts now: their own generation, or their trading turn. */
export function upkeepCanAct(game: GameLike, color: PlayerColor | null | undefined): boolean {
  if (!color || game?.phase !== 'upkeep') return false;
  if (!game.upkeep?.palaces?.length) return game.activePlayer === color;
  if (game.upkeep.stage === 'trade') return !game.upkeep.offer && !game.stormGroup && !game.stormEncounter && !game.interceptPlunder && upkeepTrader(game) === color;
  return !!upkeepEntry(game,color);
}
/** The trader may play Trade-schedule cards such as Intercept between trades. */
export function upkeepTradeWindow(game: GameLike): boolean {
  const trader=upkeepTrader(game);
  return !!trader && game.activePlayer === trader && upkeepCanAct(game,trader);
}

/** Player shown as active in the turn tracker. */
export function trackerActivePlayer(game: GameLike): PlayerColor | undefined {
  return game?.phase === 'upkeep' ? upkeepController(game) : game?.activePlayer;
}

/** A response window waits for every listed player who has not passed. */
export function awaitingResponse(response: ResponseWindow | null | undefined, color: string | null | undefined) {
  return !!response && response.players.includes(color as PlayerColor) && !response.passed.includes(color as PlayerColor);
}
export function nextResponder(response: ResponseWindow | null | undefined): PlayerColor | undefined {
  return response?.players.find(color => !response.passed.includes(color));
}

/** Storm group ships that still need to act. */
export function nextStormGroupPlayer(game: GameLike): PlayerColor | undefined {
  const group = game?.stormGroup;
  return group?.order.find(color => !['waiting','dropped','wrecked'].includes(group.players[color].stage));
}

/** In solo play the host controls the hero currently responding to a meeting. */
export function trialMeetingPlayer(game: GameLike): PlayerColor | undefined {
  const meeting=game?.trialMeeting;
  if (!meeting) return undefined;
  if (meeting.stage === 'spoils') return meeting.winner;
  // The challenged hero answers a challenge.
  if (meeting.stage === 'challenge') return meeting.players.find(color=>color!==meeting.challenger);
  const simple=meeting.simple;
  if (simple) return simple.result ? meeting.players[0] : meeting.players.find(color=>!simple.passed.includes(color));
  return meeting.stage === 'combat' ? meeting.players[meeting.turn] : meeting.players.find(color=>!meeting.declined.includes(color));
}

/** Whether this player currently has a turn or a pending shared decision. */
export function playerHasTurn(game: GameLike, color: PlayerColor | null | undefined): boolean {
  if (!game || !color || !game.players?.[color] || game.players[color].exitedBoard) return false;
  if (game.trialMeeting) {
    const meeting=game.trialMeeting;
    if (meeting.stage === 'spoils') return meeting.winner === color;
    if (meeting.stage === 'challenge') return meeting.players.includes(color) && meeting.challenger !== color;
    if (meeting.simple) return meeting.players.includes(color) && (!!meeting.simple.result || !meeting.simple.passed.includes(color));
    return meeting.stage === 'combat' ? meeting.players[meeting.turn] === color : meeting.stage === 'choice' && meeting.players.includes(color) && !meeting.declined.includes(color);
  }
  const response=game.zeusResponse || game.stormResponse || game.beggingResponse || game.diceResponse || game.soloStormResponse;
  if (response) return awaitingResponse(response,color);
  if (game.helenLook && ['caution','escape'].includes(game.helenLook.source || '')) return game.helenLook.player === color;
  if (game.stormGroup) {
    const group=game.stormGroup, encounter=group.players[color];
    return !!encounter && (group.stage === 'preparing' && !['waiting','dropped','wrecked'].includes(encounter.stage) || group.stage === 'choosing' && encounter.stage === 'sweep-choice');
  }
  if (game.players[color].voyageFinishPending) return true;
  if (game.phase === 'helen-year') return !game.helenYearReady?.includes(color);
  if (game.phase === 'voyage' && game.voyageStage === 'select') return !game.players[color].voyageDone && !sittingOut(game,color) && !game.voyageCommitted?.[color];
  if (game.phase === 'upkeep') return upkeepCanAct(game,color) || game.upkeep?.offer?.to === color;
  if (playerArriving(game,color) && game.players[color].voyageThemePending) return true;
  return game.activePlayer === color;
}

/** The player whose decision the shared game is waiting on, in priority order. */
export function respondingPlayer(game: Game): PlayerColor | undefined {
  return trialMeetingPlayer(game) || nextResponder(game.zeusResponse) || game.stormResponse?.playedCard?.player || nextResponder(game.stormResponse) || nextResponder(game.beggingResponse) || nextResponder(game.soloStormResponse) ||
    (['caution','escape'].includes(game.helenLook?.source || '') ? game.helenLook?.player : null) || nextStormGroupPlayer(game) || upkeepController(game) || game.activePlayer;
}

/** Seats worth asking for a bot move. A pending arrival draw is only available in
 * the encounter round. The independent voyage acknowledgement can happen earlier. */
export function botSeatDeciding(game: Game, color: PlayerColor, responder = respondingPlayer(game)) {
  const player = game.players[color];
  return color === responder || playerHasTurn(game,color) || !!player?.voyageFinishPending ||
    !!(game.roundPhase !== 'voyage' && player?.voyageThemePending) || (player?.themeHand.length ?? 0) > 7;
}

// A finished voyage waits on its palace so inter-voyage cards can still be played.
export function voyageFinishing(game: GameLike) {
  return game?.phase === 'end' && game.roundPhase === 'voyage' && game.voyageFinish?.player === game.activePlayer && !game.voyageFinish.confirmed;
}
/** A window for Voyage cards: before week 1, or between weeks. The active hero plays them. */
export function voyageCardWindow(game: GameLike) {
  return !!game && !game.interceptPlunder && game.phase === 'voyage' && game.voyageStage === 'inter-voyage';
}
/** Fair Wind needs a voyage still to sail: it is not played twice, after arriving, or with no voyage cards left. */
export function fairWindPlayable(game: GameLike, color: string) {
  const player=game?.players?.[color];
  return !!player && !player.fairWind && !player.voyageDone && (!!game.preVoyage || !Array.isArray(player.voyageHand) || player.voyageHand.length > 0);
}
export function interVoyageWindow(game: GameLike) {
  return !game?.interceptPlunder && (game?.phase === 'voyage' || voyageFinishing(game));
}

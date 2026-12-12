import type { AsyncEncounters, EncounterContext, Game, PlayerColor, Room } from '../contracts.ts';

/** Game fields that belong to one hero's encounter while encounters run asynchronously. */
export const asyncEncounterKeys = [
  'phase', 'activePlayer', 'handoff', 'palaceId', 'palacePreviouslyVisited', 'encounter', 'encounterStep', 'palaceChoice',
  'helenMode', 'helenRedeemed', 'helenCase', 'helenLook', 'helenLooked', 'helenResult', 'helenSourcePalaceId', 'helenPending',
  'oracleChoice', 'diplomacy', 'sack', 'oraclePaymentPreview', 'repairPaymentPreview',
  'repairComplete', 'repairDelayPending', 'repairDamageRemoved', 'repairHealerUsed', 'repairCredit',
  'diceResponse', 'beggingResponse', 'zeusResponse', 'insideInformation',
] as const satisfies readonly (keyof Game)[];

/** Experimental: multiplayer heroes resolve encounter, oracle, repair and Helen at their own pace. */
export function asyncEncountersEnabled(room: Room) {
  return !!room.lobby && !room.lobby.solo && !!room.gameConfiguration?.asyncEncounters && room.gameConfiguration.encounter !== false;
}

export function captureContext(game: Game): EncounterContext {
  const context: Record<string, unknown> = {};
  for (const key of asyncEncounterKeys) if (game[key] !== undefined) context[key] = game[key];
  return context as EncounterContext;
}

/** Replace the encounter fields; keys are re-added in a fixed order so unchanged rooms serialize identically. */
export function applyContext(game: Game, context: EncounterContext) {
  for (const key of asyncEncounterKeys) delete game[key];
  for (const key of asyncEncounterKeys) if (context[key] !== undefined) (game as unknown as Record<string, unknown>)[key] = context[key];
}

/** Load a hero's encounter into the shared game, parking the current one. */
export function enterAsyncEncounter(game: Game, color: PlayerColor | undefined) {
  const state = game.asyncEncounters;
  if (!state || !color || !state.players.includes(color) || state.current === color) return false;
  state.contexts[state.current] = captureContext(game);
  applyContext(game, state.contexts[color]);
  delete state.contexts[color];
  state.current = color;
  return true;
}

/** Between actions the game holds the first unfinished hero's encounter. */
export function settleAsyncEncounters(game: Game) {
  const state = game.asyncEncounters;
  if (state) enterAsyncEncounter(game, state.players.find(color => !state.done.includes(color)) || state.players[0]);
}

/** The game as one hero sees it, with their own encounter loaded. */
export function asyncEncounterView(game: Game, color: PlayerColor | undefined): Game {
  const state = game.asyncEncounters;
  if (!state) return game;
  const view = {...game, asyncEncounters: {players: state.players, done: state.done, current: state.current, contexts: {}} as AsyncEncounters};
  if (color && color !== state.current && state.contexts[color]) applyContext(view, state.contexts[color]);
  return view;
}

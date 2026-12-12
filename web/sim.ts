/**
 * Headless games: the room rules (room-engine.ts) with no server, sockets or timers.
 *
 * For an agent (a learning bot, a fuzzer): deciding() lists the seats with a decision,
 * legalActions(seat) the actions the rules accept now, observe(seat) what that seat may see, and
 * act(seat, action) sends one. settle() runs the automatic steps between decisions.
 *
 * A SimGame holds one room and a seeded random source, so the same seed and bot settings
 * play the same game. Bots choose moves as they do on the server (src/bot.ts): each bot
 * seat lists candidate actions, and the first one the rules accept is its move. Storm
 * sweeps and docked Voyage card burns, which the server runs on timers, run here as steps.
 */
import type { PlayerColor, Room, RoomAction, RoomView } from './contracts.ts';
import { autoBurnStep, controlledPlayer, dockedVoyageRemains, processAction, roomView, startSoloStormResponses, sweepPending, sweepStep, type ActionSession } from './room-engine.ts';
import { cardActions, candidateActions, cargoMoves, surelyLegal } from './src/legal-actions.ts';
import { validTradeOffer } from './src/upkeep-trade.ts';
import { botActions, observeRoomAction } from './src/bot.ts';
import './policy-bots.ts';
import { botPreset, normalizeBotConfig, type BotConfig } from './src/bot-config.ts';

/** The bot that arranges cargo for an agent (SimConfig.autoCargo): level 3 cargo, nothing else. */
export const cargoPlanner = {...botPreset(0), cargo: 2};
import { seededRandom, withRandom } from './src/random.ts';
import { cloneData, snapshot } from './src/room-history.ts';
import { botSeatDeciding, playerHasTurn, respondingPlayer } from './src/game-state.ts';
import { enterAsyncEncounter, settleAsyncEncounters } from './src/async-encounters.ts';
import { boardVersion } from './src/board-migration.ts';
import { cargoLoading } from './src/gift-actions.ts';
import { exitNodes } from './src/voyage.ts';
import { createHash } from 'node:crypto';

/** The room as the server compares it: without its history. */
const roomJson = (room: Room) => { const {history: _history, ...state} = room; return JSON.stringify(state); };
const shape = (value: unknown) => value === null || typeof value !== 'object' ? value : Array.isArray(value) ? value.length : Object.keys(value).length;
/** A cheap summary of the room: game fields (values, or sizes of lists and objects), deck sizes and ship places. */
function fingerprint(room: Room) {
  let text = '';
  const game = room.game as unknown as Record<string, unknown> | undefined;
  if (game) for (const key in game) text += key + ':' + shape(game[key]) + ';';
  for (const key in room.decks || {}) text += key + room.decks[key].draw.length + '/' + room.decks[key].discard.length + ';';
  for (const key in room.pieces || {}) text += key + room.pieces[key]?.x + ',' + room.pieces[key]?.y + ';';
  return text + (room.lobby?.heroSelection ? JSON.stringify(room.lobby.heroSelection) : '');
}
/** The fields of the game that a rejected action has been seen to change: cheap enough to check every candidate. */
const quickPrint = (room: Room) => { const game = room.game; return game ? `${game.phase}|${game.voyageStage}|${game.encounterStep}|${game.activePlayer}|${game.turn}|${game.roundPhase}|${game.interVoyageQueue?.length}` : String(room.lobby?.heroSelection?.picks); };
/**
 * The game position for the agents' loop guard: the room without its history, log and lobby (bot memory changes as
 * bots watch), with deck piles by size. Two rooms with the same key are the same position. A SHA-1 of it.
 */
function stateKey(room: Room): string {
  const {history: _history, log: _log, lobby, decks, ...rest} = room;
  // Order in a hand or in the cargo list does not matter (an undo puts the card back at the end of the hand).
  if (rest.game?.players) {
    const players: Record<string, unknown> = {};
    for (const color in rest.game.players) {
      const player = rest.game.players[color];
      players[color] = {...player, themeHand: sortedHand(player.themeHand), voyageHand: sortedHand(player.voyageHand), cargo: sortedCargo(player.cargo)};
    }
    (rest as {game: unknown}).game = {...rest.game, players};
  }
  let text = JSON.stringify(lobby?.heroSelection ?? null);
  for (const key in decks || {}) {
    const deck = decks[key] as unknown as Record<string, unknown>;
    text += '|' + key;
    for (const field in deck) { const pile = deck[field]; text += ':' + (Array.isArray(pile) ? pile.length : JSON.stringify(pile)); }
  }
  return createHash('sha1').update(JSON.stringify(rest)).update(text).digest('base64');
}
/** The loop guard's key of a room's position (tests). */
export const positionKey = (room: Room) => stateKey(room);
const sortedHand = (hand: string[] | undefined) => hand && hand.length > 1 ? [...hand].sort() : hand;
const byId = (a: {id?: string}, b: {id?: string}) => (a.id ?? '') < (b.id ?? '') ? -1 : (a.id ?? '') > (b.id ?? '') ? 1 : 0;
const sortedCargo = <T extends {id?: string}>(cargo: T[] | undefined) => cargo && cargo.length > 1 ? [...cargo].sort(byId) : cargo;
/**
 * A cheap function of the position (equal positions, equal prints), so only a print seen before needs the full key:
 * the fingerprint, with hand sizes, cargo places and palace gift areas, which the moves a seat repeats change.
 */
function guardPrint(room: Room) {
  let text = fingerprint(room);
  const game = room.game, players = game?.players;
  for (const color in players) {
    const player = players[color];
    text += '#' + sortedHand(player.themeHand)?.join() + '#' + sortedHand(player.voyageHand)?.join();
    for (const gift of sortedCargo(player.cargo) || []) text += ',' + gift.id + gift.slot + (gift.faceUp ? 1 : 0);
  }
  const gifts = room.boardGifts as Record<string, {palaceArea?: string; faceUp?: boolean}> | undefined;
  for (const id in gifts) text += ';' + gifts[id].palaceArea + (gifts[id].faceUp ? 1 : 0);
  for (const token of game?.helens || []) text += '^' + token.owner + token.palaceId + (token.faceUp ? 1 : 0);
  return text + JSON.stringify([room.storm, game?.alliances, game?.sackedPalaces, game?.diplomacy, game?.sack, game?.palaceChoice]);
}
/** What a tried candidate leads to: the position, and whether it is progress (the step changes or the seat hands off). */
interface Outcome { key: string | null; progress: boolean }
/**
 * Outcomes of one listing. Equal positions have equal quickPrint and guardPrint (cheap), so only a candidate whose
 * prints match a position the seat produced (prints: guardPrints by quickPrint) needs the full key.
 */
interface Outcomes { map: Map<RoomAction, Outcome>; prints: Map<string, Set<string>>; step: string }
/** The step for the loop guard: quickPrint with the sub-steps that finish actions advance while the seat keeps the turn. */
const stepPrint = (room: Room) => {
  const game = room.game as unknown as Record<string, {stage?: unknown; cursors?: unknown; ready?: unknown; roll?: unknown} | undefined> | undefined;
  return game ? quickPrint(room) + JSON.stringify([game.upkeep?.stage, game.upkeep?.cursors, game.upkeep?.ready, game.encounter?.stage, game.stormEncounter?.stage, game.stormGroup?.stage, game.trialMeeting?.stage, !!game.diplomacy?.roll, !!game.sack?.roll]) : quickPrint(room);
};
/** Ship moves and storm orders: the fast list does not try them (surelyLegal), so the guard leaves them alone (they spend movement). */
const unguardedTypes = new Set(['move-ship', 'choose-storm-order']);
/** Action types that move the game on (finish a step, pass, roll, draw): progress even when the step print stays. */
const onwardType = /^(finish|pass|skip|next|roll|draw|depart|continue|accept|begin|commit|discard)-/;
const seatDeciding = (room: Room, seatIndex: number) => {
  const game = room.game, color = room.lobby?.seats[seatIndex]?.color as PlayerColor;
  if (!game || room.lobby?.heroSelection) return true;
  return botSeatDeciding(game, color);
};
const lookJson = (room: Room) => JSON.stringify([room.game?.helenLook, room.game?.helenLooked, Object.values(room.game?.players || {}).map(player => player.fugitiveDivinerTurn), room.lobby?.seats.map(seat => seat.botMemory)]);

/**
 * The agents' loop guard (fix 1). The rules let a player take back and redo choices (a palace action, an alliance
 * payment, upkeep gift places), so an agent could repeat them for ever. An agent's legal list:
 * - leaves out pure undo actions (undoTypes): for an agent a payment is final, unless nothing else leads on;
 * - leaves out any action that leads to a position this seat produced before in this game (superko; an action that
 *   changes nothing is left out once the seat has made it; ship moves and storm orders are left alone);
 * - after STEP_LIMIT new positions of one seat in one step (stepPrint), keeps only progress actions: those that
 *   change the step, hand the decision to another seat, or finish, pass, roll or draw (onwardType); without them, the
 *   actions that do more than rearrange (freeTypes); without them, the cargo planner's move.
 * When a rule would empty a list that had actions, it gives way (progress actions first), so it never makes a dead end.
 * The memory is per room (a WeakMap), so agentLegalActions on a server room keeps it between calls too.
 */
const undoTypes = new Set(['undo-alliance-payment']);
/** Moves that only rearrange (cargo, upkeep gifts, a Voyage card's turn): the first left out after STEP_LIMIT. */
const freeTypes = new Set([...cargoMoves, 'move-upkeep-gift', 'flip-upkeep-gift', 'move-all-upkeep-gifts', 'leave-sack-sea-peoples', 'reclaim-sack-sea-peoples', 'rotate-voyage', 'play-voyage']);
export const STEP_LIMIT = 40;
/** True when every action of a list only rearranges (freeTypes): an agent driver lets another deciding seat act first. */
export const onlyRearranges = (legal: RoomAction[]) => legal.length > 0 && legal.every(action => freeTypes.has(action.type));
/**
 * The deciding seats with their legal lists, in the order an agent driver tries them: a seat whose list only
 * rearranges (onlyRearranges) comes after the others, since it could change its arrangement without end and keep
 * them waiting. Lazy: a list is made only when the driver asks for the next seat. Seats with empty lists are skipped.
 */
export function* agentTurns(seats: number[], listFor: (seat: number) => RoomAction[]): Generator<{seat: number; legal: RoomAction[]}> {
  const waiting: {seat: number; legal: RoomAction[]}[] = [];
  for (const seat of seats) {
    const legal = listFor(seat);
    if (!legal.length) continue;
    if (onlyRearranges(legal)) waiting.push({seat, legal}); else yield {seat, legal};
  }
  yield* waiting;
}
/** forced: the action of the seat's last list when it was the only one (a forced move teaches nothing; not recorded). */
/** seen: keys of the positions the seat produced; prints: their guardPrints by quickPrint (a new print needs no key). */
interface SeatMemory { seen: Set<string>; prints: Map<string, Set<string>>; step: string; stepStates: number; forced: string | null; planned: number }
/** fallbacks: lists where the superko would have left nothing; capped: lists cut by STEP_LIMIT. */
export interface AgentMemory { seats: SeatMemory[]; fallbacks: number; capped: number }
const agentMemory = new WeakMap<Room, AgentMemory>();
/** The loop guard's memory of a room (for tests and statistics). */
export const agentMemoryOf = (room: Room) => agentMemory.get(room);
function seatMemory(room: Room, seatIndex: number) {
  let memory = agentMemory.get(room);
  if (!memory) agentMemory.set(room, memory = {seats: [], fallbacks: 0, capped: 0});
  return {memory, seat: memory.seats[seatIndex] ??= {seen: new Set(), prints: new Map(), step: '', stepStates: 0, forced: null as string | null, planned: 0}};
}
const addPrint = (map: Map<string, Set<string>>, quick: string, print: string) => { let prints = map.get(quick); if (!prints) map.set(quick, prints = new Set()); if (prints.has(print)) return false; prints.add(print); return true; };
/**
 * Record a position this seat produced with action (SimGame.act); a new one counts for STEP_LIMIT. Positions after
 * finish, pass, roll, draw (onwardType) and ship moves are not recorded: a key costs about a tenth of a decision, and
 * a cycle through them also passes a recorded position (a cycle made only of them would be the game going on).
 */
function notePosition(seat: SeatMemory, room: Room, action: RoomAction) {
  if (onwardType.test(action.type) || unguardedTypes.has(action.type)) return;
  const key = stateKey(room);
  if (seat.seen.has(key)) return;
  seat.seen.add(key);
  addPrint(seat.prints, quickPrint(room), guardPrint(room));
  seat.stepStates++;
}
/** Start a seat's guarded listing: a new step starts a new count for STEP_LIMIT. */
function outcomesFor(memoryRoom: Room, room: Room, seatIndex: number): Outcomes {
  const {seat} = seatMemory(memoryRoom, seatIndex), step = stepPrint(room);
  if (seat.step !== step) { seat.step = step; seat.stepStates = 0; seat.planned = 0; }
  return {map: new Map(), prints: seat.prints, step};
}
/** Apply the loop guard to a seat's legal list (after outcomesFor and listLegal). memoryRoom keys the memory; room is the position now (it may be a copy). */
function guardForAgent(memoryRoom: Room, room: Room, seatIndex: number, legal: RoomAction[], {map: outcomes}: Outcomes): RoomAction[] {
  const {memory, seat} = seatMemory(memoryRoom, seatIndex);
  // Banned: a position the seat produced before (an action that changes nothing is banned once the seat made it).
  const repeats = (outcome?: Outcome) => !!outcome?.key && seat.seen.has(outcome.key);
  const outcome = (action: RoomAction) => unguardedTypes.has(action.type) ? undefined : outcomes.get(action);
  const progress = (action: RoomAction) => outcome(action)?.progress ?? true;
  // An undo stays only as the way out: when nothing else leads on (a staged payment too small to roll, say).
  const limited = limitForBots(room, legal), noUndo = limited.filter(action => !undoTypes.has(action.type));
  const list = noUndo.some(progress) ? noUndo : limited;
  let fresh = list.filter(action => !repeats(outcome(action)));
  // Without autoCargo a seat could move cargo round its layouts for a long time: the cargo planner's move leads on.
  // The planner can circle too, so it leads at most STEP_LIMIT moves per step.
  const planned = (from: RoomAction[]) => {
    const seatInfo = room.lobby!.seats[seatIndex];
    if (!seatInfo || seat.planned >= STEP_LIMIT || !from.some(action => cargoMoves.has(action.type))) return [];
    seat.planned++;
    const keys = new Set(botActions({...room, lobby: {...room.lobby!}}, seatInfo.color, seatIndex, cargoPlanner, {...seatInfo, botMemory: cloneData(seatInfo.botMemory)})
      .filter(action => cargoMoves.has(action.type)).map(action => JSON.stringify(action)));
    return from.filter(action => keys.has(JSON.stringify(action))).slice(0, 1);
  };
  if (!fresh.length && list.length) {
    memory.fallbacks++;
    // Progress that does more than rearrange first: a seat that has tried every Voyage card selection commits one.
    fresh = list.filter(action => progress(action) && !freeTypes.has(action.type));
    if (!fresh.length) fresh = list.filter(progress);
    if (!fresh.length) fresh = planned(list);
    if (!fresh.length) fresh = list;
  }
  if (seat.stepStates > STEP_LIMIT) {
    // The planner's move may lead to a layout the seat had before: it still leads on, so it comes from the unguarded list.
    let cut = fresh.filter(progress);
    if (!cut.length) cut = fresh.filter(action => !freeTypes.has(action.type));
    if (!cut.length) cut = planned(list);
    if (cut.length && cut.length < fresh.length) { memory.capped++; fresh = cut; }
  }
  seat.forced = fresh.length === 1 ? JSON.stringify(fresh[0]) : null;
  return fresh;
}

export interface SimConfig {
  seed?: number;
  /** Settings for seat 1 (the host seat). */
  hostBot?: Partial<BotConfig>;
  /** Settings for seats 2 and up: one to three. */
  bots: Partial<BotConfig>[];
  /** heroes[i]: the hero seat i's bot picks when it is still free. */
  heroes?: (PlayerColor | null)[];
  /**
   * The level 3 cargo planner arranges every hero's cargo in settle(), and legalActions leaves cargo moves out
   * (unless nothing else is legal). An agent then makes the decisions that matter, in far fewer steps.
   */
  autoCargo?: boolean;
  /** Trial combat with hit points, combat dice and combat cards (the host setting); off, heroes roll a 2d6 differential. */
  advancedTrialCombat?: boolean;
}
/** What one step did: a seat's move, an automatic step, or nothing (a stall or the end). */
export type SimStep = { kind: 'action'; seat: number; action: RoomAction } | { kind: 'sweep' | 'burn' } | { kind: 'idle' };

/** A copy of the room that candidate actions are tried on, shared while it stays as the room is. */
interface TrialState { copy: Room | null; base?: string }
const cloneRoom = (room: Room): Room => snapshot(room) as Room;
/**
 * A copy of the room for trying actions. Cards and gifts in the decks are shared, not copied: the rules copy
 * a deck item when they take it. They are frozen, so a rule that changed one in place would fail loudly.
 * As trialCopy (src/room-history.ts), objects that appear twice (a storm group's encounter is also stormEncounter)
 * stay shared in the copy, except under the keys in treeKeys: those hold plain trees, copied without that check,
 * which halves the time of a copy.
 */
const catalogKeys = new Set(['names', 'weights', 'fame', 'themeFame', 'stacking', 'allianceCategories', 'combatRoles']);
const treeKeys = new Set(['cargo', 'boardGifts', 'helens', 'pieces', 'log', 'voyageTrail']);
const shareCatalog = (value: object) => { if (!Object.isFrozen(value)) Object.freeze(value); return value; };
function copyTree(value: unknown): unknown {
  if (Array.isArray(value)) {
    const list = new Array(value.length);
    for (let i = 0; i < value.length; i++) { const item = value[i]; list[i] = typeof item === 'object' && item !== null ? copyTree(item) : item; }
    return list;
  }
  const object: Record<string, unknown> = {};
  for (const key in value as Record<string, unknown>) {
    const item = (value as Record<string, unknown>)[key];
    object[key] = typeof item !== 'object' || item === null ? item : catalogKeys.has(key) ? shareCatalog(item) : copyTree(item);
  }
  return object;
}
function copyShared(value: object, seen: Map<object, unknown>): unknown {
  const known = seen.get(value);
  if (known !== undefined) return known;
  if (Array.isArray(value)) {
    const list = new Array(value.length);
    seen.set(value, list);
    for (let i = 0; i < value.length; i++) { const item = value[i]; list[i] = typeof item === 'object' && item !== null ? copyShared(item, seen) : item; }
    return list;
  }
  const object: Record<string, unknown> = {};
  seen.set(value, object);
  for (const key in value) {
    const item = (value as Record<string, unknown>)[key];
    object[key] = typeof item !== 'object' || item === null ? item : catalogKeys.has(key) ? shareCatalog(item) : treeKeys.has(key) ? copyTree(item) : copyShared(item, seen);
  }
  return object;
}
function trialRoom(room: Room): Room {
  const {history: _history, decks, ...state} = room;
  const copy = copyShared(state, new Map()) as Room;
  if (decks) {
    copy.decks = {};
    for (const key in decks) {
      const deck = decks[key] as unknown as Record<string, unknown>, piles: Record<string, unknown> = {};
      for (const field in deck) {
        const pile = deck[field];
        if (Array.isArray(pile)) { for (const item of pile) if (item && typeof item === 'object' && !Object.isFrozen(item)) Object.freeze(item); piles[field] = pile.slice(); }
        else piles[field] = typeof pile === 'object' && pile !== null ? cloneData(pile) : pile;
      }
      copy.decks[key] = piles as unknown as Room['decks'][string];
    }
  }
  return copy;
}

/**
 * Apply one action to a room with a random source. True when the room changed, as the server counts it:
 * a commit, or (for actions that only reply, and with compare) a room that differs from before.
 */
function applyAction(room: Room, seatIndex: number, action: RoomAction, random: () => number, options: {compare?: boolean; observe?: boolean; error?: (err: unknown) => void; silent?: () => void; before?: string; quick?: boolean}): boolean {
  const seat = room.lobby!.seats[seatIndex];
  if (!seat) return false;
  // A Helen look only replies; it changes the look itself, and the Fugitive Diviner's turn.
  const replyOnly = action.type === 'look-at-helen' || action.type === 'reveal-helens';
  const state = options.compare ? roomJson : replyOnly ? lookJson : options.quick ? quickPrint : fingerprint;
  const before = state === quickPrint && options.before !== undefined ? options.before : state(room);
  let committed = false, replied = false, changed = false;
  const session: ActionSession = {room, seat, client: {send() {}}, devTools: true, commit: () => { committed = true; }, save: () => { replied = true; }, broadcast: () => { replied = true; }, scheduleSweep() {}, cancelSweep() {}, error: options.error};
  withRandom(random, () => {
    if (room.game?.asyncEncounters) enterAsyncEncounter(room.game, controlledPlayer(room, seat));
    try { processAction(session, action); } finally { if (room.game) settleAsyncEncounters(room.game); }
    // The server counts any change to the room. A few rejected actions change it anyway; the fingerprint catches most.
    changed = state === fingerprint || state === quickPrint ? committed || replied || state(room) !== before : (committed || replied) && state(room) !== before;
    if (!changed) return;
    if (!committed && !replied) options.silent?.();
    startSoloStormResponses(room);
    if (options.observe && room.game) observeRoomAction(room, controlledPlayer(room, seat), action);
  });
  return changed;
}

/**
 * The actions an agent may choose for a seat of any room (a server room too), as in a SimGame with autoCargo:
 * cargo moves left out unless nothing else is legal, and the bots' limits. The room does not change.
 */
export function agentLegalActions(room: Room, seatIndex: number): RoomAction[] {
  // The fast trials freeze the cards and gifts in the decks they share, and a server room changes those in place
  // (initialize hydrates gifts): so the trials run on a copy.
  // The server applies the chosen action itself (SimGame.act does not see it), so the position now is recorded as one
  // the seat was in: a seat that comes back to it cannot take the same way round again.
  notePosition(seatMemory(room, seatIndex).seat, room, {type: 'decision'} as unknown as RoomAction);
  const view = Object.assign(Object.create(SimGame.prototype), {room: cloneRoom(room), steps: 0, autoCargo: true, memoryRoom: room}) as SimGame;
  return view.agentActions(seatIndex);
}

/** Remove the actions bots do not repeat: a second Helen swap in the same Helen step. */
export function limitForBots(room: Room, legal: RoomAction[]): RoomAction[] {
  // Selecting the Voyage card already selected is accepted and changes nothing (the client sends it to show the card).
  // As a forced move it would repeat without end and keep the seats after it from acting (seen in training).
  const inPlay = room.voyageInPlay;
  if (inPlay && legal.some(action => action.type === 'play-voyage')) legal = legal.filter(action => action.type !== 'play-voyage' || !Object.values(inPlay).includes((action as {path?: string}).path as string));
  const swapped = room.game?.encounterStep === 'helen' && room.game.helenResult === 'The Helens were swapped.';
  return swapped ? legal.filter(action => action.type !== 'swap-helens' && !(action.type === 'finish-helen' && (action as {swap?: boolean}).swap)) : legal;
}

export const commerceStats = () => ({offers:0, trades:0, transfers:0, purchases:0, paidRolls:0, payments:0});

export class SimGame {
  readonly room: Room;
  readonly random: () => number;
  steps = 0;
  /** The last accepted actions, newest last. */
  readonly recent: string[] = [];
  readonly commerce: ReturnType<typeof commerceStats>[] = [];
  readonly themesPlayed: number[] = [];
  /** A storm can interrupt an accepted route to an exit. Keep that choice even if the ship stays. */
  private exitChoices?: Set<number>;
  choseExit(seat: number) { return this.exitChoices?.has(seat) ?? false; }
  /** Bot seats with a decision to make but no candidate the rules accept, by place in the game. */
  readonly stuck = new Map<string, string>();
  /** Rejected actions that changed the room anyway: the server records the change but sends no view. */
  readonly silent: {seat: number; action: RoomAction; step: number}[] = [];
  /** Actions that threw inside the rules engine. */
  readonly errors: {seat: number; action: RoomAction; error: string}[] = [];
  readonly autoCargo: boolean;
  /** The room the agents' loop guard keys its memory on (agentLegalActions lists on a copy of a server room). */
  private memoryRoom?: Room;
  private lastKey = '';
  private repeats = 0;

  /** Continue from a saved room (a scenario, a stall dump, a room file), with a seeded random source. */
  static fromRoom(room: Room, seed = 1): SimGame {
    const sim = new SimGame({seed, bots: [{}]});
    (sim as {room: Room}).room = structuredClone(room);
    return sim;
  }

  constructor(config: SimConfig) {
    this.random = seededRandom(config.seed ?? 1);
    this.autoCargo = !!config.autoCargo;
    this.room = {pieces: {}, log: [], boardVersion, lobby: {started: false, seats: [{color: 'blue', name: 'Host', token: 'host'}]}};
    const started = this.act(0, {type: 'start-game', bots: config.bots.map(normalizeBotConfig), hostBot: normalizeBotConfig(config.hostBot ?? {}), heroes: config.heroes, autoplay: true, botDelay: 0} as RoomAction);
    if (!started) throw new Error('The game did not start: give one to three bots.');
    if (config.advancedTrialCombat) this.room.advancedTrialCombat = true;
  }

  get game() { return this.room.game; }
  get complete() { return this.room.game?.phase === 'complete'; }

  /**
   * Send one action from a seat. True when the rules accept it.
   * auto: a move the simulator chose (cargo planner, bot fallback), not the agent: the loop guard does not record it.
   */
  act(seatIndex: number, action: RoomAction, {auto = false} = {}): boolean {
    // An action accepted again and again is compared with the room before it, as the server does.
    const key = `${seatIndex} ${JSON.stringify(action)}`, repeated = key === this.lastKey && this.repeats >= 8;
    const offer = action.type === 'answer-upkeep-trade' && action.choice === 'accept' && this.game?.upkeep?.offer;
    const trade = offer && validTradeOffer(this.room,offer.from,offer);
    // A response can resolve an earlier roll. Attribute payment to the active
    // negotiator only when the rules actually consume the gifts.
    const attempt = this.game?.diplomacy;
    const pending = attempt && !attempt.roll && this.game.activePlayer;
    const changed = applyAction(this.room, seatIndex, action, this.random, {compare: repeated, quick: true, observe: true, error: err => this.errors.push({seat: seatIndex, action, error: String((err as Error)?.stack || err).slice(0, 2000)}), silent: () => this.silent.push({seat: seatIndex, action, step: this.steps})});
    if (changed) {
      if ((action.type === 'move-ship' || action.type === 'choose-storm-order') && action.node && exitNodes.has(action.node))
        (this.exitChoices ??= new Set()).add(seatIndex);
      if (this.commerce) {
        const stats = this.commerce[seatIndex] ??= commerceStats();
        if (action.type === 'trade-upkeep-gift') stats.transfers++;
        if (action.type === 'propose-upkeep-trade') stats.offers++;
        if (trade && !this.game.upkeep?.offer) stats.trades++;
        if (action.type === 'choose-oracle' && action.choice === 'theme') stats.purchases++;
        if (pending && attempt.roll && attempt.spent) {
          const owner = this.room.lobby!.seats.findIndex(s => s.color === pending);
          if (owner >= 0) {
            const payer = this.commerce[owner] ??= commerceStats();
            payer.paidRolls++;
            if (attempt.alliancePayments?.some(p => p.selections.length)) payer.payments++;
          }
        }
      }
      // Count accepted plays (including responses), excluding hand-limit discards and undone payments.
      if (this.themesPlayed && (cardActions.has(action.type) || action.type === 'cancel-with-zeus' || action.type === 'play-starting-master-shipwork' || action.type === 'undo-alliance-payment'))
        this.themesPlayed[seatIndex] = (this.themesPlayed[seatIndex] ?? 0) + (action.type === 'undo-alliance-payment' ? -1 : 1);
      this.repeats = key === this.lastKey ? this.repeats + 1 : 0;
      this.lastKey = key;
      this.note(`${this.room.lobby!.seats[seatIndex].color} ${action.type}`);
      // An agent seat (one the loop guard knows) remembers the position it produced.
      const seat = auto ? undefined : agentMemory.get(this.memoryRoom ?? this.room)?.seats[seatIndex];
      if (seat && key.slice(key.indexOf(' ') + 1) !== seat.forced) notePosition(seat, this.room, action);
    }
    return changed;
  }

  /**
   * Every action the seat may send now. Each candidate (src/legal-actions.ts) is tried on a copy of
   * the room with its own random source, so the game itself does not change.
   */
  /** exact: list every candidate and try each on a full copy (slower; tests use it to check the fast way). */
  legalActions(seatIndex: number, {exact = false} = {}): RoomAction[] {
    return this.listLegal(seatIndex, exact ? candidateActions(this.room, seatIndex, {all: true}) : this.candidates(seatIndex), exact, {copy: null});
  }

  /**
   * The legal actions an agent (a learning bot) may choose: legalActions with the limits bots keep (a bot swaps
   * Helens at most once per Helen step) and the loop guard (guardForAgent), so every game is finite.
   * exact: list as legalActions({exact}) does (tests compare the two).
   */
  agentActions(seatIndex: number, {exact = false} = {}): RoomAction[] {
    const outcomes = outcomesFor(this.memoryRoom ?? this.room, this.room, seatIndex);
    const legal = this.listLegal(seatIndex, exact ? candidateActions(this.room, seatIndex, {all: true}) : this.candidates(seatIndex), exact, {copy: null}, outcomes);
    return guardForAgent(this.memoryRoom ?? this.room, this.room, seatIndex, exact && this.autoCargo ? legal.filter(action => !cargoMoves.has(action.type)) : legal, outcomes);
  }

  private candidates(seatIndex: number) {
    return candidateActions(this.room, seatIndex, {cargo: !this.autoCargo});
  }

  /** outcomes: also record what each tried action leads to (the agents' loop guard). */
  private listLegal(seatIndex: number, candidates: RoomAction[], exact: boolean, trial: TrialState, outcomes?: Outcomes): RoomAction[] {
    const legal: RoomAction[] = [], random = seededRandom(this.steps * 7919 + seatIndex);
    const color = this.room.lobby!.seats[seatIndex]?.color, quick = quickPrint(this.room);
    const error = () => {};
    let hero: unknown;
    // Discarding excess Theme cards is legal for every choice of cards or for none: one try answers for all.
    let discards: boolean | undefined;
    for (const action of candidates) {
      if (!exact && surelyLegal.has(action)) { legal.push(action); continue; }
      if (!exact && action.type === 'discard-excess-themes' && discards !== undefined) { if (discards) legal.push(action); continue; }
      if (!exact && action.type === 'discard-excess-themes') discards = false;
      if (!trial.copy) { trial.copy = exact ? cloneRoom(this.room) : trialRoom(this.room); trial.base ??= fingerprint(this.room); hero = undefined; }
      const copy = trial.copy;
      if (!applyAction(copy, seatIndex, action, random, {error, before: quick, quick: true})) continue;
      legal.push(action);
      if (outcomes) {
        const after = quickPrint(copy), prints = outcomes.prints.get(after);
        const progress = after !== quick || onwardType.test(action.type) || !seatDeciding(copy, seatIndex) || stepPrint(copy) !== outcomes.step;
        outcomes.map.set(action, {key: prints?.has(guardPrint(copy)) ? stateKey(copy) : null, progress});
      }
      if (action.type === 'discard-excess-themes') discards = true;
      // A cargo move changes only the hero, so a copy of the hero undoes it, which is far cheaper than a
      // new copy of the room. Anything else it changed shows in the fingerprint, and then the room is copied.
      if (!exact && cargoMoves.has(action.type) && fingerprint(copy) === trial.base) {
        hero ??= cloneData(this.room.game!.players[color]);
        copy.game.players[color] = cloneData(hero) as typeof copy.game.players[string];
      } else trial.copy = null;
    }
    return legal;
  }

  /** The room as this seat's player sees it: the view the server sends, with other hands and hidden Helens left out. */
  observe(seatIndex: number): RoomView {
    return JSON.parse(JSON.stringify(roomView(this.room, this.room.lobby!.seats[seatIndex], true, true)));
  }

  /**
   * The decisions open now, for an agent: settle(), then each deciding seat with its legal actions. When no
   * seat has one (a state the agent cannot act in, such as cargo the planner could not place), a bot moves
   * and it looks again, so the list is empty only when the game is over or truly stuck.
   * skipForced: a lone seat with a single legal action plays it at once, so the agent sees only real choices.
   */
  choices({limit = 200, skipForced = false} = {}): {seat: number; legal: RoomAction[]}[] {
    for (let tries = 0; tries < limit; tries++) {
      this.settle();
      if (this.complete) return [];
      // The seats share one copy of the room: a seat with nothing legal leaves it as it was.
      const trial: TrialState = {copy: null};
      const open = this.deciding().map(seat => { const outcomes = outcomesFor(this.memoryRoom ?? this.room, this.room, seat); return {seat, legal: guardForAgent(this.memoryRoom ?? this.room, this.room, seat, this.listLegal(seat, this.candidates(seat), false, trial, outcomes), outcomes)}; }).filter(choice => choice.legal.length);
      if (skipForced && open.length === 1 && open[0].legal.length === 1) { if (this.act(open[0].seat, open[0].legal[0], {auto: true})) { this.steps++; tries = -1; continue; } }
      if (open.length) return open;
      if (!this.botMove()) return [];
      this.steps++;
    }
    return [];
  }

  /** Run every pending automatic step (storm sweeps, Voyage card burns), so the next step is a decision. */
  settle(limit = 1000): number {
    let count = 0;
    while (count < limit && !this.complete) {
      if (this.automate()) { count++; this.steps++; continue; }
      if (!this.autoCargo) break;
      const moved = this.deciding().reduce((sum, seat) => sum + this.arrangeCargo(seat), 0);
      if (!moved) break;
      count += moved;
    }
    return count;
  }

  /** Let the level 3 cargo planner make the seat's cargo moves. Returns how many it made. */
  arrangeCargo(seatIndex: number, limit = 40): number {
    const seat = this.room.lobby!.seats[seatIndex];
    let moved = 0;
    while (moved < limit && seat && !this.complete) {
      // The planner moves cargo only while loading or with damage to place (src/bot-cargo.ts); skip it otherwise.
      const game = this.room.game, stage = game?.stormGroup?.players?.[seat.color]?.stage;
      if (game && !cargoLoading(this.room) && !(stage && ['result', 'cargo', 'shipwreck'].includes(stage)) && !game.players[seat.color]?.cargo?.some(gift => gift.kind === 'damage' && !gift.slot)) break;
      const moves = botActions(this.room, seat.color, seatIndex, cargoPlanner, seat).filter(action => cargoMoves.has(action.type));
      if (!moves.some(action => this.act(seatIndex, action, {auto: true}))) break;
      moved++; this.steps++;
    }
    return moved;
  }

  /** Run the steps the server runs on timers: one storm sweep step, or every docked Voyage card burn. */
  automate(): SimStep | null {
    const room = this.room;
    return withRandom(this.random, () => {
      if (sweepPending(room) && sweepStep(room)) { this.note('storm-sweep'); return {kind: 'sweep' as const}; }
      let burned = false;
      for (let step = 0; step < 64 && dockedVoyageRemains(room) && autoBurnStep(room); step++) { startSoloStormResponses(room); burned = true; }
      if (burned) { this.note('auto-burn'); return {kind: 'burn' as const}; }
      return null;
    });
  }

  /** Seats that have a decision to make now. */
  deciding(): number[] {
    const room = this.room, game = room.game;
    const seats = room.lobby!.seats;
    if (!game || room.lobby!.heroSelection) return seats.map((_, i) => i);
    const responder = respondingPlayer(game), open: number[] = [];
    for (let i = 0; i < seats.length; i++) if (botSeatDeciding(game,seats[i].color,responder)) open.push(i);
    return open;
  }

  /** One bot move: the first candidate of any deciding seat that the rules accept. */
  botMove(): SimStep | null {
    const room = this.room;
    for (const index of this.deciding()) {
      const seat = room.lobby!.seats[index];
      for (const action of botActions(room, seat.color, index, seat.botConfig, seat)) if (this.act(index, action, {auto: true})) { this.stuck.delete(seat.color); return {kind: 'action', seat: index, action}; }
      const game = room.game;
      if (game && game.phase !== 'complete' && !room.lobby!.heroSelection && playerHasTurn(game, seat.color))
        this.stuck.set(seat.color, [game.phase, game.voyageStage, game.encounterStep, game.encounter?.name, game.stormGroup?.stage, game.stormEncounter?.stage].filter(Boolean).join('/'));
    }
    return null;
  }

  /** One step of the game. kind 'idle' means nothing can happen: the game is complete or stalled. */
  step(): SimStep {
    if (this.complete) return {kind: 'idle'};
    const result = this.automate() ?? this.botMove() ?? {kind: 'idle' as const};
    if (result.kind !== 'idle') this.steps++;
    return result;
  }

  /** Play until the game ends, stalls, or reaches maxSteps. */
  run({maxSteps = 100_000, onStep}: {maxSteps?: number; onStep?: (game: SimGame) => void} = {}): 'complete' | 'stalled' | 'timeout' {
    while (this.steps < maxSteps) {
      if (this.step().kind === 'idle') return this.complete ? 'complete' : 'stalled';
      onStep?.(this);
    }
    return 'timeout';
  }

  private note(entry: string) {
    this.recent.push(entry);
    if (this.recent.length > 30) this.recent.shift();
  }
}

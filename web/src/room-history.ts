import { applyViewPatch, diffView, type ViewPatch } from './view-patch.ts';
import type { Room, Seat } from '../contracts.ts';

/** Full private snapshots make random draws and server-generated effects reversible. */
export type RoomSnapshot = Omit<Room, 'history'>;
export interface RoomHistory { states: RoomSnapshot[]; actions: string[]; index: number; patches?: ViewPatch[] }

export function snapshot(room: Room): RoomSnapshot {
  const { history, ...state } = room;
  return cloneData(state);
}
/**
 * A copy of the room to try an action on and throw away. As snapshot, but the cards and gifts in the decks
 * are shared: the rules never change a deck item in place (they copy one when they take it), so only the
 * piles themselves are copied. A gift's catalog data (names, weights, Fame) is shared too. freeze (sim.ts)
 * freezes what is shared, so a rule that changed it in place would fail.
 */
export function trialCopy(room: Room, freeze = false): RoomSnapshot {
  const { history, decks, ...state } = room;
  const copy = cloneData(state, catalogKeys, freeze) as RoomSnapshot;
  if (decks) {
    copy.decks = {};
    for (const key in decks) {
      const deck = decks[key] as unknown as Record<string, unknown>, piles: Record<string, unknown> = {};
      for (const field in deck) piles[field] = Array.isArray(deck[field]) ? (deck[field] as unknown[]).slice() : cloneData(deck[field]);
      copy.decks[key] = piles as unknown as Room['decks'][string];
    }
  }
  return copy;
}
/**
 * A deep copy of plain data (objects, arrays, primitives), as structuredClone makes but about three
 * times faster. Shared objects stay shared in the copy (a storm group's encounter is also stormEncounter).
 */
/** A gift's catalog data: the rules replace these objects but never change them. */
const catalogKeys = new Set(['names', 'weights', 'fame', 'themeFame', 'stacking', 'allianceCategories', 'combatRoles']);
export function cloneData<T>(root: T, shared?: Set<string>, freeze = false): T {
  const seen = new Map<object, unknown>();
  const walk = (value: unknown, key?: string): unknown => {
    if (typeof value !== 'object' || value === null) return value;
    if (shared && key !== undefined && shared.has(key)) { if (freeze && !Object.isFrozen(value)) Object.freeze(value); return value; }
    let copy = seen.get(value);
    if (copy) return copy;
    if (Array.isArray(value)) {
      const list = new Array(value.length);
      seen.set(value, list);
      for (let i = 0; i < value.length; i++) list[i] = walk(value[i]);
      return list;
    }
    const object: Record<string, unknown> = {};
    seen.set(value, object);
    for (const key in value) object[key] = walk((value as Record<string, unknown>)[key], key);
    return object;
  };
  return walk(root) as T;
}
/** Decks are usually the largest part of a room. Compare their serialized
 * contents separately so actions that leave them alone never parse or diff them. */
export type HistoryFrame = [state: string, decks?: string];
export function historyFrame(room: Room): HistoryFrame {
  const { history, ...state } = room;
  if (!state.decks) return [JSON.stringify(state)];
  const decks = JSON.stringify(state.decks);
  state.decks = null; // Preserve the position of the key in the snapshot.
  return [JSON.stringify(state), decks];
}

const lastDecks = new WeakMap<RoomHistory, {json:string; decks:RoomSnapshot['decks']}>();
function unpack([json, decks]: HistoryFrame, history?: RoomHistory): RoomSnapshot {
  const state: RoomSnapshot = JSON.parse(json);
  if (decks) {
    const cached = history && lastDecks.get(history);
    state.decks = cached?.json === decks ? cached.decks : JSON.parse(decks);
  }
  return state;
}

// History uses the same lossless patches as the game client. The in-memory
// states share unchanged branches, so stepping does not replay the whole game.
function appendState(history: RoomHistory, current: RoomSnapshot) {
  const previous = history.states.at(-1)!;
  const patch = diffView(previous, current) ?? {};
  history.patches.push(patch);
  history.states.push(applyViewPatch(previous, patch) as RoomSnapshot);
}

/** Disk stores only the first snapshot and the successive patches. Older rooms
 * with full snapshots are converted once when their history is first extended. */
export function restoreHistory(history: RoomHistory) {
  if (!history.patches || history.states.length !== 1) return;
  for (const patch of history.patches) {
    history.states.push(applyViewPatch(history.states.at(-1), patch) as RoomSnapshot);
  }
}

let historyLimit = Infinity;
/** Keep at most this many states per room. */
export function setHistoryLimit(limit: number) { historyLimit = limit > 1 ? limit : Infinity; }
export function recordChange(room: Room, before: RoomSnapshot | HistoryFrame, action: string) {
  const prior = Array.isArray(before) ? before : historyFrame(before);
  const current = historyFrame(room);
  if (prior[0] === current[0] && prior[1] === current[1]) return false;
  if (!room.history) room.history = { states: [unpack(prior)], actions: [], index: 0, patches: [] };
  const history = room.history;
  history.states.splice(history.index + 1);
  history.actions.splice(history.index);
  if (!history.patches) {
    history.patches = [];
    for (const state of history.states.splice(1)) appendState(history, state);
  }
  history.patches.splice(history.index);
  appendState(history, unpack(current, history));
  if (current[1]) lastDecks.set(history, {json:current[1], decks:history.states.at(-1).decks});
  history.actions.push(action);
  history.index++;
  const excess = history.states.length - historyLimit;
  if (excess > 0) {
    history.states.splice(0, excess);
    history.actions.splice(0, excess);
    history.patches.splice(0, excess);
    history.index -= excess;
  }
  return true;
}
export function stepHistory(room: Room, direction: -1 | 1) {
  const history = room.history;
  if (!history || history.index + direction < 0 || history.index + direction >= history.states.length) return false;
  const target = history.states[history.index + direction];
  // Older saves could include lobby renames. Never undo into a different membership.
  if (room.lobby && (!target.lobby?.started || target.lobby.seats.length !== room.lobby.seats.length ||
      target.lobby.seats.some((seat, i) => seat.token !== room.lobby.seats[i].token))) return false;
  const state = cloneData(target);
  // JSON splits the active encounter from its storm group. Restore the live reference.
  const group = state.game?.stormGroup;
  if (group && state.game.stormEncounter) {
    const encounter = group.players[group.activePlayer] ?? group.players[group.order[0]];
    if (encounter) state.game.stormEncounter = encounter;
  }
  // Keep connected sockets' seat references valid across restoration.
  if (state.lobby && room.lobby) {
    const seats = new Map(room.lobby.seats.map(seat => [seat.token, seat]));
    state.lobby.seats = state.lobby.seats.map(seat => {
      const existing: Seat = seats.get(seat.token) || seat;
      Object.assign(existing, seat);
      return existing;
    });
  }
  for (const key of Object.keys(room) as (keyof Room)[]) delete room[key];
  Object.assign(room, state, { history });
  history.index += direction;
  return true;
}

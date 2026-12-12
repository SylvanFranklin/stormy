/**
 * Planning at play time for a trained network (rl/policy.ts): a short determinized lookahead at the root of each
 * decision, in the style of Gumbel MuZero's root search, with the network as the model of every seat.
 *
 *   const {index} = searchChoose(policy, room, seat, legal, {ms: 300, random});
 *
 * 1. Candidates: the network scores the legal actions (logits l). With sampling, a Gumbel draw g per action
 *    (argmax of g + l is an exact sample from the policy); the top K of g + l are the candidates. When one action
 *    has nearly all the probability (skipProb), there is no search: the move is that sample.
 * 2. Worlds: each simulation copies the room and resamples what the seat cannot know (determinize below): draw
 *    piles, the other seats' Theme and Voyage hands and their face-down Voyage card, the Helen identities the seat
 *    has not seen, the deck shuffle seed and the dice. All candidates of one round play in the same world with the
 *    same random stream (common random numbers), so their difference has little noise.
 * 3. Rollout: the candidate is played, then every seat plays the network (sampled) until the seat's next decision
 *    (horizon), the end of the game, or maxDepth decisions. Score: the end rank (+1 first .. -1 last) plus
 *    shaping x relative fame at the end, or the value output plus shaping x relative fame now: both estimate the
 *    return the network was trained on (rl/train.py: rank reward, potential shaping that telescopes).
 * 4. Sequential halving over the candidates in time slices; the move is the argmax of g + l + sigma(q), with
 *    sigma(q) = (cVisit + max visits) x cScale x q (q in rank units, -1..1). Few simulations keep it near the policy.
 * The agents' loop guard (sim.ts guardForAgent) runs in the copies on a copy of the seat memory of the real room.
 * Fair: the copies never hold a fact the seat does not see (tests/rl-search.test.js checks it).
 */
import type { Gift, PlayerColor, Room, RoomAction } from '../contracts.ts';
import { SimGame, agentMemoryOf, type AgentMemory } from '../sim.ts';
import { snapshot } from '../src/room-history.ts';
import { HELEN_FAME, playerFame } from '../src/fame.ts';
import { seededRandom } from '../src/random.ts';
import { yearCardSeason } from '../src/seasons.ts';
import { cardId } from '../src/bot-pathing.ts';
import { voyageCardById } from '../src/voyage.ts';
import { ACTION_DIM, STATE_DIM, encodeAction, encodeState } from './encode.ts';
import type { Policy } from './policy.ts';

export interface SearchOptions {
  /** Time per decision in ms (default 300). 0: no search (the network's own move). */
  ms?: number;
  /** Fixed number of simulation rounds instead of a time budget (tests, reproducible runs). */
  sims?: number;
  /** Candidates (default 4). */
  maxCandidates?: number;
  /** Rollout ends at the seat's horizon-th next decision (default 1). */
  horizon?: number;
  /** Rollout ends after this many decisions of all seats (default 40). */
  maxDepth?: number;
  /** No search when the most likely action has at least this probability (default 0.9). */
  skipProb?: number;
  /** Sample (Gumbel) as the network plays (default true); false: argmax. */
  sample?: boolean;
  temperature?: number;
  /** Random source for the Gumbel noise and the seed of the worlds. */
  random?: () => number;
  cVisit?: number;
  cScale?: number;
  /** sigma grows with the visits (Gumbel MuZero, default true); false: sigma(q) = cVisit x cScale x q, a fixed trust in q. */
  visitScale?: boolean;
  /** Leaf value: own value minus the mean value of all seats (the rank scores sum to zero), so a shift common to all seats cancels (default true). */
  zeroSum?: boolean;
  /** Shaping per point of relative fame (default: the training schedule at the policy's update). */
  shaping?: number;
  /** The room the loop guard keys its memory on (sim.ts agentLegalActions: the server room; SimGame: sim.room). */
  memoryRoom?: Room;
  maxActions?: number;
}
export interface SearchCandidate { index: number; type: string; prior: number; visits: number; q: number }
export interface SearchResult {
  index: number; searched: boolean; ms: number; rounds: number; simulations: number;
  /** The move without search (same Gumbel draw): argmax of g + l. */
  policyIndex: number;
  candidates: SearchCandidate[];
  /** Why there was no search. */
  skipped?: 'single' | 'confident' | 'unsupported' | 'off';
  value: number;
}

const REAL = 'helen', PHANTOM = 'illusion';

// ---------- worlds ----------

/** Fisher-Yates in place. */
function shuffleList<T>(list: T[], random: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); const t = list[i]; list[i] = list[j]; list[j] = t; }
  return list;
}
const itemKey = (item: unknown) => typeof item === 'string' ? item : (item as Gift)?.id + '|' + (item as Gift)?.front;
/** A canonical order (independent of the hidden order the room has), then a shuffle. */
function canonicalShuffle<T>(items: T[], random: () => number): T[] {
  const keyed = items.map(item => [itemKey(item), item] as const).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  return shuffleList(keyed.map(([, item]) => item), random);
}
const voyageSeason = (path: string) => /-(winter|spring|summer|autumn)-\d+\.webp$/.exec(path)?.[1] ?? '';
const hex = (random: () => number, bytes: number) => { let s = ''; for (let i = 0; i < bytes; i++) s += Math.floor(random() * 256).toString(16).padStart(2, '0'); return s; };

/** True when the room is in a state determinize does not cover (a trial combat with hidden hands and dice). */
export function unsupported(room: Room): boolean { return !!room.trialCombat; }

/**
 * A copy of the room in which every fact the seat cannot see is drawn again from what it may be, given what the
 * seat sees (the roomView and encoder rules). The result depends only on the seat's view and random: two rooms
 * that differ only in hidden facts give equal copies. Null when unsupported.
 */
export function determinize(room: Room, seatIndex: number, random: () => number): Room | null {
  if (unsupported(room)) return null;
  const d = snapshot(room) as Room;
  d.shuffleState = {seed: hex(random, 32), counter: 0};
  const game = d.game, seats = d.lobby?.seats || [];
  const decks = (d.decks || {}) as Record<string, {draw: unknown[]; discard: unknown[]; faceUp?: boolean}>;
  const others = seats.filter((_, i) => i !== seatIndex).map(seat => seat.color as PlayerColor).filter(color => game?.players?.[color]);
  // Theme: the draw pile and the other hands are one pool of unseen cards.
  const theme = decks.theme;
  if (game && theme) {
    const pool = canonicalShuffle([...theme.draw as string[], ...others.flatMap(color => game.players[color].themeHand || [])], random);
    let at = 0;
    for (const color of others) { const player = game.players[color], n = player.themeHand?.length || 0; if (player.themeHand) player.themeHand = pool.slice(at, at + n); at += n; }
    theme.draw = pool.slice(at);
  }
  // Voyage cards, per season: the draw pile and the other hands' cards; a face-down card in play is part of the hand.
  if (game) {
    const revealed = game.voyageStage !== 'select', pools = new Map<string, string[]>();
    const unseen: {color: PlayerColor; cards: string[]; inPlay: string | null}[] = [];
    for (const color of others) {
      const player = game.players[color], hand = player.voyageHand || [];
      const inPlay = d.voyageInPlay?.[color] ?? null;
      const fixed = revealed && inPlay && hand.includes(inPlay) ? inPlay : null;
      const hidden = hand.filter(card => card !== fixed);
      unseen.push({color, cards: hidden, inPlay: !revealed && inPlay && hand.includes(inPlay) ? inPlay : null});
      for (const card of hidden) { const s = voyageSeason(card); if (!pools.has(s)) pools.set(s, []); pools.get(s)!.push(card); }
    }
    for (const key of Object.keys(decks)) if (key.startsWith('voyage-')) { const s = key.slice(7); if (!pools.has(s)) pools.set(s, []); pools.get(s)!.push(...decks[key].draw as string[]); }
    for (const [s, cards] of pools) pools.set(s, canonicalShuffle(cards, random));
    for (const {color, cards, inPlay} of unseen) {
      const player = game.players[color], fixed = player.voyageHand.filter(card => !cards.includes(card));
      // Canonical: the face-down card first, then the rest by season.
      const rest = cards.filter(card => card !== inPlay).map(voyageSeason).sort();
      const take = (s: string) => pools.get(s)!.pop()!;
      const next: string[] = [...fixed];
      if (inPlay) {
        const card = take(voyageSeason(inPlay));
        next.push(card);
        d.voyageInPlay![color] = card;
        if (d.voyages) d.voyages[color] = voyageCardById(cardId(card))?.id ?? d.voyages[color];
        if (game.voyageCommitted?.[color] === inPlay) game.voyageCommitted[color] = card;
      }
      for (const s of rest) next.push(take(s));
      player.voyageHand = next;
      if (player.priorityVoyage && cards.includes(player.priorityVoyage as unknown as string)) delete player.priorityVoyage;
    }
    for (const [s, cards] of pools) { const deck = decks['voyage-' + s]; if (deck) deck.draw = cards; }
  }
  // Other decks: a new order (a face-up top card stays). The Helen year deck keeps its season cards in place.
  for (const key of Object.keys(decks)) {
    if (key === 'theme' || key.startsWith('voyage-')) continue;
    const deck = decks[key];
    if (!deck?.draw?.length) continue;
    const draw = deck.draw, top = deck.faceUp ? draw.length - 1 : draw.length;
    if (key === 'helen-year') {
      const slots = [] as number[];
      for (let i = 0; i < top; i++) if (!yearCardSeason(draw[i] as string)) slots.push(i);
      const cards = canonicalShuffle(slots.map(i => draw[i]), random);
      slots.forEach((slot, k) => { draw[slot] = cards[k]; });
    } else {
      const cards = canonicalShuffle(draw.slice(0, top), random);
      for (let i = 0; i < top; i++) draw[i] = cards[i];
    }
  }
  // Helen identities the seat has not seen: exactly one real Helen among them, unless the seat knows where it is or
  // a token it did not know left the game (then the real one may be gone).
  if (game?.helens?.length) {
    const tokens = [...game.helens, ...((d as {disabledHelenTokens?: typeof game.helens}).disabledHelenTokens || [])];
    const memory = (seats[seatIndex]?.botMemory as {helen?: {tokens?: Record<string, {identity: string}>; lostUnknown?: boolean}} | undefined)?.helen;
    const knownIdentity = (token: typeof tokens[number]) => token.owner && token.faceUp ? token.identity : memory?.tokens?.[token.id]?.identity;
    const unknown = tokens.filter(token => !knownIdentity(token)).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const realKnown = tokens.some(token => knownIdentity(token) === REAL);
    if (unknown.length) {
      const reals = realKnown ? 0 : memory?.lostUnknown ? (random() < unknown.length / (unknown.length + 1) ? 1 : 0) : 1;
      shuffleList(unknown, random);
      unknown.forEach((token, i) => { token.identity = i < reals ? REAL : PHANTOM; });
      const byId = new Map(unknown.map(token => [token.id, token.identity]));
      // The other seats remember the new identities of the tokens they looked at.
      seats.forEach((seat, i) => {
        if (i === seatIndex) return;
        const known = (seat.botMemory as {helen?: {tokens?: Record<string, {identity: string}>}} | undefined)?.helen?.tokens;
        if (known) for (const id in known) { const identity = byId.get(id); if (identity) known[id].identity = identity; }
      });
      // A hero who left the board keeps hidden Helen fame: it follows the token aboard.
      for (const color of others) {
        const player = game.players[color];
        if (player.exitFame === undefined) continue;
        const aboard = tokens.find(token => token.owner === color);
        if (!aboard || byId.has(aboard.id)) player.exitHelenFame = aboard?.identity === REAL ? 2 * HELEN_FAME : 0;
      }
    }
  }
  return d;
}

// ---------- the network on buffers (no allocation per call) ----------

class Scratch {
  state = new Float32Array(STATE_DIM);
  actions = new Float32Array(ACTION_DIM * 64);
  logits = new Float64Array(256);
  logp = new Float64Array(1);
  /** Logits of the first count actions into this.logits; returns the value of the state for the seat. */
  score(policy: Policy, room: Room, seat: number, legal: RoomAction[], count: number, withValue: boolean): number {
    if (this.actions.length < count * ACTION_DIM) this.actions = new Float32Array(Math.max(count, this.actions.length / ACTION_DIM * 2) * ACTION_DIM);
    if (this.logits.length < count) this.logits = new Float64Array(count * 2);
    encodeState(room, seat, this.state);
    for (let i = 0; i < count; i++) encodeAction(room, seat, legal[i], this.actions.subarray(i * ACTION_DIM, (i + 1) * ACTION_DIM));
    return policy.evaluate(this.state, 0, this.actions, 0, count, this.logits, withValue);
  }
}
const scratch = new Scratch();

/** Sample from logits[0..count] at temperature 1 (no allocation). */
function sampleIndex(logits: Float64Array, count: number, random: () => number): number {
  let max = -Infinity;
  for (let i = 0; i < count; i++) if (logits[i] > max) max = logits[i];
  let total = 0;
  for (let i = 0; i < count; i++) total += Math.exp(logits[i] - max);
  let r = random() * total;
  for (let i = 0; i < count; i++) { r -= Math.exp(logits[i] - max); if (r <= 0) return i; }
  return count - 1;
}

/** The training schedule of the shaping coefficient (rl/train.py defaults: 0.01 -> 0.002 over 1300 updates). */
export const shapingAt = (update = 0) => 0.01 + (0.002 - 0.01) * Math.min(1, Math.max(0, update) / 1300);

/** The seat's value with the zero-sum correction: own value minus the mean value of every seat (rank scores sum to zero). */
function leafValue(policy: Policy, room: Room, seat: number, own: number, zeroSum: boolean): number {
  if (!zeroSum) return own;
  const n = room.lobby!.seats.length;
  let sum = own;
  for (let i = 0; i < n; i++) if (i !== seat) sum += scratch.score(policy, room, i, [], 0, true);
  return own - sum / n;
}

/** Rank score of each seat (+1 first .. -1 last, ties shared) and relative fame (own minus mean of the others). */
function outcome(room: Room, seat: number, shaping: number, terminal: boolean, value: number): number {
  const seats = room.lobby!.seats, fame = seats.map(s => room.game?.players?.[s.color] ? playerFame(room, s.color as PlayerColor) : 0);
  const own = fame[seat], n = fame.length;
  let rest = 0;
  for (let i = 0; i < n; i++) if (i !== seat) rest += fame[i];
  const phi = own - rest / Math.max(1, n - 1);
  if (!terminal) return value + shaping * phi;
  let beat = -0.5;
  for (let i = 0; i < n; i++) beat += fame[i] < own ? 1 : fame[i] === own ? 0.5 : 0;
  return 2 * beat / Math.max(1, n - 1) - 1 + shaping * phi;
}

// ---------- copies of the loop guard ----------

/** The guard memory of the copies is keyed on this object (its AgentMemory is filled from the real room's before each world). */
const memoryKey = {lobby: {seats: []}, pieces: {}, log: []} as unknown as Room;
function guardMemory(): AgentMemory {
  let memory = agentMemoryOf(memoryKey);
  if (!memory) {
    // sim.ts creates a room's memory on its first listing; a listing on an empty room makes one and then fails.
    try { view(memoryKey, Math.random).agentActions(0); } catch { /* expected */ }
    memory = agentMemoryOf(memoryKey);
    if (!memory) throw new Error('search: no loop guard memory');
  }
  return memory;
}
function copyMemory(from: AgentMemory | undefined, to: AgentMemory) {
  to.fallbacks = 0; to.capped = 0;
  to.seats = (from?.seats || []).map(seat => seat && {
    seen: new Set(seat.seen), prints: new Map([...seat.prints].map(([k, v]) => [k, new Set(v)])),
    step: seat.step, stepStates: seat.stepStates, forced: seat.forced, planned: seat.planned,
  });
}
/** A SimGame over a room copy (no new game), with the guard memory on memoryKey. */
function view(room: Room, random: () => number): SimGame {
  return Object.assign(Object.create(SimGame.prototype), {
    room, random, steps: 0, recent: [], stuck: new Map(), silent: [], errors: [], autoCargo: true, memoryRoom: memoryKey, lastKey: '', repeats: 0,
  }) as SimGame;
}

/** One world: play the candidate, then the network for every seat, until the horizon. Score for the seat, or NaN. */
function simulate(policy: Policy, world: Room, seat: number, action: RoomAction, random: () => number, o: Required<Pick<SearchOptions, 'horizon' | 'maxDepth' | 'maxActions' | 'zeroSum'>> & {shaping: number; stopAt: number}): number {
  const sim = view(world, random);
  if (!sim.act(seat, action)) return NaN;
  sim.steps++;
  let own = 0, depth = 0;
  for (let guard = 0; guard < 400; guard++) {
    // Time is checked at every step: forced moves and automatic steps cost time too.
    if (performance.now() > o.stopAt) break;
    sim.settle();
    if (sim.complete) return outcome(sim.room, seat, o.shaping, true, 0);
    let moved = false;
    for (const index of sim.deciding()) {
      const legal = sim.agentActions(index);
      if (!legal.length) continue;
      let choice = 0;
      if (legal.length > 1) {
        const count = Math.min(legal.length, o.maxActions);
        if (index === seat && ++own >= o.horizon) return outcome(sim.room, seat, o.shaping, false, leafValue(policy, sim.room, seat, scratch.score(policy, sim.room, seat, legal, count, true), o.zeroSum));
        if (++depth > o.maxDepth) break;
        scratch.score(policy, sim.room, index, legal, count, false);
        choice = sampleIndex(scratch.logits, count, random);
      }
      moved = sim.act(index, legal[choice]);
      if (moved) { sim.steps++; break; }
    }
    if (depth > o.maxDepth) break;
    if (moved) continue;
    if (!sim.botMove()) break;
    sim.steps++;
  }
  // Depth reached or stalled: the value of the seat's view now.
  return outcome(sim.room, seat, o.shaping, false, leafValue(policy, sim.room, seat, scratch.score(policy, sim.room, seat, [], 0, true), o.zeroSum));
}

const gumbel = (random: () => number) => -Math.log(-Math.log(Math.min(1 - 1e-12, Math.max(1e-12, random()))));

/**
 * The search seat's move: index into legal. legal is the seat's agent list (agentLegalActions or SimGame.agentActions).
 */
export function searchChoose(policy: Policy, room: Room, seatIndex: number, legal: RoomAction[], options: SearchOptions = {}): SearchResult {
  const started = performance.now();
  const {ms = 300, sims, maxCandidates = 4, horizon = 1, maxDepth = 24, skipProb = 0.9, sample = true, temperature = 1,
    random = Math.random, cVisit = 50, cScale = 1, maxActions = 256, zeroSum = true, visitScale = true} = options;
  const shaping = options.shaping ?? shapingAt(policy.update);
  const count = Math.min(legal.length, maxActions);
  const done = (index: number, extra: Partial<SearchResult>): SearchResult => ({index, searched: false, ms: performance.now() - started, rounds: 0, simulations: 0, policyIndex: index, candidates: [], value: NaN, ...extra});
  if (count <= 1) return done(0, {skipped: 'single'});
  const value = scratch.score(policy, room, seatIndex, legal, count, true);
  // The root value (with the same correction) stands in for the q of a candidate without simulations.
  const rootValue = room.game ? outcome(room, seatIndex, shaping, false, leafValue(policy, room, seatIndex, value, zeroSum)) : value;
  const logits = new Float64Array(count), g = new Float64Array(count);
  let max = -Infinity;
  for (let i = 0; i < count; i++) { logits[i] = scratch.logits[i] / temperature; if (logits[i] > max) max = logits[i]; }
  let total = 0;
  for (let i = 0; i < count; i++) total += Math.exp(logits[i] - max);
  const prior = (i: number) => Math.exp(logits[i] - max) / total;
  let policyIndex = 0;
  for (let i = 0; i < count; i++) { g[i] = sample ? gumbel(random) : 0; if (g[i] + logits[i] > g[policyIndex] + logits[policyIndex]) policyIndex = i; }
  let top = 0;
  for (let i = 1; i < count; i++) if (logits[i] > logits[top]) top = i;
  if ((ms <= 0 && !sims) || prior(top) >= skipProb || unsupported(room)) return done(policyIndex, {policyIndex, value, skipped: ms <= 0 && !sims ? 'off' : unsupported(room) ? 'unsupported' : 'confident'});
  // Candidates: the top K of g + l.
  const order = Array.from({length: count}, (_, i) => i).sort((a, b) => (g[b] + logits[b]) - (g[a] + logits[a]));
  let alive = order.slice(0, Math.min(maxCandidates, count));
  const visits = new Map<number, number>(), sums = new Map<number, number>();
  for (const a of alive) { visits.set(a, 0); sums.set(a, 0); }
  const memory = guardMemory(), realMemory = agentMemoryOf(options.memoryRoom ?? room);
  const worldSeed = Math.floor(random() * 2 ** 31);
  const o = {horizon, maxDepth, maxActions, zeroSum, shaping, stopAt: Infinity};
  let rounds = 0, simulations = 0;
  const q = (a: number) => (visits.get(a) || 0) ? sums.get(a)! / visits.get(a)! : rootValue;
  const sigma = (a: number) => { let n = 0; if (visitScale) for (const v of visits.values()) n = Math.max(n, v); return (cVisit + n) * cScale * q(a); };
  const key = (a: number) => g[a] + logits[a] + sigma(a);
  const phases = Math.max(1, Math.ceil(Math.log2(alive.length)));
  for (let phase = 0; phase < phases && alive.length > 1; phase++) {
    const deadline = started + ms * (phase + 1) / phases;
    const quota = sims ? Math.max(1, Math.floor(sims / phases / alive.length)) : Infinity;
    // A rollout that runs past the end of the budget stops early and takes the value where it is.
    o.stopAt = sims ? Infinity : started + ms;
    for (let r = 0; r < quota; r++) {
      const roundStart = performance.now();
      // One round: every candidate in the same world, with the same random stream.
      const seed = worldSeed + 7919 * rounds++;
      for (const a of alive) {
        // Hard limit: past twice the budget, the candidates left keep the q they have.
        if (!sims && performance.now() > started + 2 * ms) break;
        const world = determinize(room, seatIndex, seededRandom(seed));
        if (!world) continue;
        copyMemory(realMemory, memory);
        const score = simulate(policy, world, seatIndex, legal[a], seededRandom(seed ^ 0x5bd1e995), o);
        simulations++;
        if (Number.isFinite(score)) { visits.set(a, visits.get(a)! + 1); sums.set(a, sums.get(a)! + score); }
      }
      // Stop when the next round would end after the deadline (as long as this one took).
      if (!sims && 2 * performance.now() - roundStart >= deadline) break;
    }
    alive = alive.sort((a, b) => key(b) - key(a)).slice(0, Math.max(1, Math.ceil(alive.length / 2)));
  }
  const index = alive.sort((a, b) => key(b) - key(a))[0];
  const candidates = [...visits.keys()].map(a => ({index: a, type: legal[a].type, prior: +prior(a).toFixed(4), visits: visits.get(a)!, q: +q(a).toFixed(4)}));
  return {index, searched: true, ms: performance.now() - started, rounds, simulations, policyIndex, candidates, value};
}

/**
 * RL worker: K headless games (sim.ts) behind a binary pipe. See rl/protocol.md.
 * Run: node --import tsx rl/worker.ts (cwd web). Frames go over the descriptor in RL_FD (a socket env.py passes),
 * or stdin/stdout when RL_FD is unset. Console output goes to stderr.
 */
import { mkdirSync, readSync, writeFileSync, writeSync } from 'node:fs';
import type { RoomAction } from '../contracts.ts';
import { SimGame, agentTurns } from '../sim.ts';
import { botActions } from '../src/bot.ts';
import { botPreset } from '../src/bot-config.ts';
import { playerFame } from '../src/fame.ts';
import { heroes } from '../src/heroes.ts';
import { type Policy, policyFromBinary, sampleLogits } from './policy.ts';
import { ACTION_DIM, STATE_DIM, ACTION_TYPES, encodeAction, encodeState } from './encode.ts';

const IN = process.env.RL_FD ? Number(process.env.RL_FD) : 0, OUT = process.env.RL_FD ? Number(process.env.RL_FD) : 1;
// Keep stdout free for frames when it carries them.
const toErr = (...args: unknown[]) => { try { writeSync(2, args.map(String).join(' ') + '\n'); } catch { /* ignore */ } };

export const CMD = {INIT: 1, RESET: 2, STEP: 3, CLOSE: 4, STATS: 5, SET_POLICY: 6, DROP_POLICY: 7, ROLLOUT: 8} as const;
export const META = 10; // int32 per env: seat, nLegal, done, endReason, nLegalRaw, agentBits, gameIndex, decisions, workerStepUs, endedHeroes
/** Hero names in a fixed order; endedHeroes packs (index + 1) of each seat's hero in 4 bits per seat (0: unknown). */
export const HERO_NAMES = [...new Set(heroes.map(hero => hero.name))];
const heroCode = (color: string | undefined) => { const hero = heroes.find(item => item.color === color); return hero ? HERO_NAMES.indexOf(hero.name) + 1 : 0; };
export const END = {NONE: 0, COMPLETE: 1, STALLED: 2, TRUNCATED: 3} as const;

export interface WorkerConfig {
  envs: number; seed: number; envOffset: number; numEnvs: number;
  agentSeats: number[] | 'all'; botDifficulty: number; maxActions: number;
  /** Agent decisions per game before it is cut off (truncated). */
  maxDecisions?: number;
  /** Simulator steps (all seats, automatic steps) per game before it is cut off. */
  maxSteps?: number;
}

const stats = {eagain: 0, steps: 0, stepMsMax: 0, games: 0, complete: 0, stalled: 0, truncated: 0, decisions: 0, forced: 0, botMoves: 0, capped: 0, rejected: 0, badChoice: 0, errors: 0, gameMs: 0, encodeMs: 0};
let cappedLogs = 0, lastStepUs = 0;

class Env {
  sim!: SimGame;
  game = -1;
  decisions = 0;
  seat = -1;
  legal: RoomAction[] = [];
  agentBits = 0;
  // Set when the previous game ended during the last advance.
  done = false; endReason: number = END.NONE; finalFame = new Float32Array(4); endedBits = 0; endedHeroes = 0;
  readonly index: number; readonly cfg: WorkerConfig;
  constructor(index: number, cfg: WorkerConfig) { this.index = index; this.cfg = cfg; }

  private agent(seat: number) { return this.cfg.agentSeats === 'all' || this.cfg.agentSeats.includes(seat); }

  start() {
    this.game++;
    const cfg = this.cfg, global = cfg.envOffset + this.index;
    const seed = ((cfg.seed * 1_000_003 + global + this.game * cfg.numEnvs) >>> 0) + 1;
    const preset = botPreset(cfg.botDifficulty);
    // Agent seats carry full Helen memory: the encoder reads what the seat has seen from it.
    const seatConfig = (seat: number) => this.agent(seat) ? {...preset, helenMemory: 2} : preset;
    this.sim = new SimGame({seed, hostBot: seatConfig(0), bots: [seatConfig(1), seatConfig(2), seatConfig(3)], autoCargo: true});
    this.decisions = 0;
    this.agentBits = 0;
    for (let s = 0; s < 4; s++) if (this.agent(s)) this.agentBits |= 1 << s;
  }

  finish(reason: number) {
    const room = this.sim.room, seats = room.lobby!.seats;
    for (let s = 0; s < 4; s++) this.finalFame[s] = seats[s] && room.game ? playerFame(room, seats[s].color) : 0;
    this.done = true; this.endReason = reason; this.endedBits = this.agentBits;
    this.endedHeroes = 0;
    for (let s = 0; s < 4; s++) this.endedHeroes |= heroCode(seats[s]?.color) << (4 * s);
    stats.games++;
    if (reason === END.COMPLETE) stats.complete++; else if (reason === END.STALLED) stats.stalled++; else stats.truncated++;
    if (reason !== END.COMPLETE) toErr('[rl-worker] game ' + (reason === END.STALLED ? 'stalled' : 'truncated') + ' env ' + (this.cfg.envOffset + this.index) + ' turn ' + room.game?.turn + ' phase ' + room.game?.phase + ' steps ' + this.sim.steps + ' recent ' + this.sim.recent.slice(-4).join(', '));
  }

  /** One move by a built-in bot seat. True when it moved. */
  private botMoveFor(seat: number): boolean {
    const room = this.sim.room, s = room.lobby!.seats[seat];
    for (const action of botActions(room, s.color, seat, s.botConfig, s)) if (this.sim.act(seat, action)) { this.sim.steps++; stats.botMoves++; return true; }
    return false;
  }

  /** Run the game until an agent seat has a real decision. Starts new games as games end. */
  advance() {
    const cfg = this.cfg, maxSteps = cfg.maxSteps ?? 40_000, maxDecisions = cfg.maxDecisions ?? 4_000;
    for (let restarts = 0; restarts < 50; restarts++) {
      const sim = this.sim;
      let ended = 0;
      for (;;) {
        if (sim.steps > maxSteps || this.decisions >= maxDecisions) { ended = END.TRUNCATED; break; }
        sim.settle();
        if (sim.complete) { ended = END.COMPLETE; break; }
        const deciding = sim.deciding();
        let moved = false;
        for (const seat of deciding) if (!this.agent(seat) && this.botMoveFor(seat)) { moved = true; break; }
        if (moved) continue;
        let found = false;
        for (const seat of deciding) {
          if (!this.agent(seat)) continue;
          const legal = sim.agentActions(seat);
          if (!legal.length) continue;
          if (legal.length === 1) { if (sim.act(seat, legal[0])) { sim.steps++; stats.forced++; moved = true; break; } continue; }
          this.seat = seat; this.legal = legal; found = true; break;
        }
        if (found) return;
        if (moved) continue;
        // Nobody can act through the agent lists: any bot move, as SimGame.choices does.
        if (sim.botMove()) { sim.steps++; stats.botMoves++; continue; }
        ended = END.STALLED; break;
      }
      this.finish(ended);
      this.start();
    }
    throw new Error('rl worker: games keep ending before any decision');
  }

  /** Play the agent's choice (an index into this.legal), then advance to the next decision. */
  choose(choice: number) {
    this.done = false; this.endReason = END.NONE;
    const legal = this.legal, sim = this.sim;
    if (!(choice >= 0 && choice < legal.length && choice < this.cfg.maxActions)) { stats.badChoice++; choice = 0; }
    this.decisions++; stats.decisions++;
    let accepted = sim.act(this.seat, legal[choice]);
    if (!accepted) { stats.rejected++; for (const action of legal) if (action !== legal[choice] && sim.act(this.seat, action)) { accepted = true; break; } }
    if (accepted) sim.steps++;
    this.advance();
  }
}


// ---------- Actor mode (version 2): the worker holds the policy weights and plays its games alone ----------
/** Owner of a seat in an actor game: the current policy (slot 0, recorded), a built-in bot, or k >= 1 a pool slot. */
export const OWNER = {AGENT: -1, BOT: -2} as const;
export const KIND = {SELF: 0, POOL: 1, BOT: 2} as const;
const room0 = (sim: SimGame) => sim.room;
/** Seats in order, the active player's seat first. */
export function activeFirst(room: SimGame['room'], seats: number[]): number[] {
  const color = room.game?.activePlayer, at = seats.findIndex(seat => room.lobby?.seats[seat]?.color === color);
  return at > 0 ? [seats[at], ...seats.slice(0, at), ...seats.slice(at + 1)] : seats;
}

/** STORMY_RL_DUMP_DIR: save the room of each stalled or truncated game there (at most 50 per worker) to find rule loops. */
let dumps = 0;
function dumpRoom(room: unknown, name: string, recent: string[]) {
  const dir = process.env.STORMY_RL_DUMP_DIR;
  if (!dir || dumps >= 50) return;
  try {
    mkdirSync(dir, {recursive: true});
    writeFileSync(`${dir}/${name}-pid${process.pid}.json`, JSON.stringify({recent, room}));
    dumps++;
  } catch { /* a dump is only a help */ }
}

/** Agent decisions kept to find the seat that stalls a truncated game. */
const STALL_WINDOW = 200;

export interface ActorConfig {
  envs: number; seed: number; envOffset: number; numEnvs: number;
  /** Share of the envs that play bot games; the same local envs in every worker do (see botEnv). */
  botShare: number;
  /** Current-policy seats in a bot game (random seats per game); the others are built-in bots of botDifficulty. */
  botAgentSeats: number; botDifficulty: number;
  /** When set, each built-in bot seat of a bot game draws its difficulty from this list (varied opponents). */
  botDifficulties?: number[];
  /** Self-play game: with this chance (when pool slots are loaded) 1 to 3 random seats go to one pool slot. */
  poolProb: number;
  maxActions: number; maxDecisions: number; maxSteps: number;
  /** Between rollouts, play on towards the next one (needs a non-blocking descriptor; ActorPool sets one). */
  workAhead?: boolean;
}

/** True for the local envs that play bot games: the same pattern in every worker, so the workers are alike. */
export function botEnv(local: number, share: number): boolean {
  return Math.floor((local + 1) * share + 1e-9) - Math.floor(local * share + 1e-9) > 0;
}

/** Seeded generator (mulberry32). */
export function seededRandom32(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const mix = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ b; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };

const growF32 = (a: Float32Array, n: number) => { if (a.length >= n) return a; const b = new Float32Array(Math.max(n, a.length * 2)); b.set(a); return b; };
const growI32 = (a: Int32Array, n: number) => { if (a.length >= n) return a; const b = new Int32Array(Math.max(n, a.length * 2)); b.set(a); return b; };

/** The recorded decisions and game ends of one rollout, as columns (see SPEC "Rollout"). */
export class Recorder {
  D = 0; M = 0; G = 0;
  env = new Int32Array(256); game = new Int32Array(256); seat = new Int32Array(256); nLegal = new Int32Array(256);
  action = new Int32Array(256); version = new Int32Array(256); logp = new Float32Array(256); value = new Float32Array(256);
  fame = new Float32Array(1024); state = new Float32Array(256 * STATE_DIM); actions = new Float32Array(2048 * ACTION_DIM);
  endEnv = new Int32Array(64); endGame = new Int32Array(64); endReason = new Int32Array(64); endDecisions = new Int32Array(64);
  stallSeat = new Int32Array(64); kind = new Int32Array(64); owners = new Int32Array(256); heroes = new Int32Array(256); finalFame = new Float32Array(256);
  reset() { this.D = 0; this.M = 0; this.G = 0; }
  /** Room for one more decision with rows action rows. */
  reserve(rows: number) {
    const d = this.D + 1;
    if (this.env.length < d) {
      this.env = growI32(this.env, d); this.game = growI32(this.game, d); this.seat = growI32(this.seat, d); this.nLegal = growI32(this.nLegal, d);
      this.action = growI32(this.action, d); this.version = growI32(this.version, d); this.logp = growF32(this.logp, d); this.value = growF32(this.value, d);
      this.fame = growF32(this.fame, d * 4);
    }
    this.state = growF32(this.state, d * STATE_DIM);
    this.actions = growF32(this.actions, (this.M + rows) * ACTION_DIM);
  }
  reserveEnd() {
    const g = this.G + 1;
    if (this.endEnv.length >= g) return;
    this.endEnv = growI32(this.endEnv, g); this.endGame = growI32(this.endGame, g); this.endReason = growI32(this.endReason, g);
    this.endDecisions = growI32(this.endDecisions, g); this.stallSeat = growI32(this.stallSeat, g); this.kind = growI32(this.kind, g);
    this.owners = growI32(this.owners, g * 4); this.heroes = growI32(this.heroes, g * 4); this.finalFame = growF32(this.finalFame, g * 4);
  }
}

export interface ActorStats {
  games: number; complete: number; stalled: number; truncated: number; errors: number;
  /** Only current-policy seats in completed games contribute to exit rates. */
  exitSeats: number; exitChoices: number; exits: number;
  /** Agent decisions of all slots (two or more legal actions); recorded: slot-0 decisions kept. */
  decisions: number; recorded: number; poolDecisions: number; forced: number; botMoves: number;
  rejected: number; rejectedPool: number; capped: number;
  busyMs: number; waitMs: number; forwardMs: number; encodeMs: number; rollouts: number;
  /** Recorded decisions played ahead (before their rollout command came). */
  ahead: number;
}
export const newActorStats = (): ActorStats => ({games: 0, complete: 0, stalled: 0, truncated: 0, errors: 0, decisions: 0, recorded: 0, poolDecisions: 0, forced: 0,
  exitSeats: 0, exitChoices: 0, exits: 0,
  botMoves: 0, rejected: 0, rejectedPool: 0, capped: 0, busyMs: 0, waitMs: 0, forwardMs: 0, encodeMs: 0, rollouts: 0, ahead: 0});

interface Slot { policy: Policy; version: number }

/** One game slot of an actor worker. Its kind (bot game or self-play) is fixed by its index. */
class ActorEnv {
  sim!: SimGame;
  game = -1; decisions = 0; kind: number = KIND.SELF;
  readonly owners = new Int8Array(4);
  private ring = new Int8Array(STALL_WINDOW); private ringN = 0;
  readonly global: number; readonly bot: boolean; readonly actor: Actor; readonly local: number;
  constructor(actor: Actor, local: number) {
    this.actor = actor; this.local = local;
    const cfg = actor.cfg;
    this.global = cfg.envOffset + local;
    this.bot = botEnv(local, cfg.botShare);
  }

  start() {
    this.game++;
    const actor = this.actor, cfg = actor.cfg;
    const seed = ((cfg.seed * 1_000_003 + this.global + this.game * cfg.numEnvs) >>> 0) + 1;
    const random = seededRandom32(mix(seed, 0x51ed270b));
    const seats = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [seats[i], seats[j]] = [seats[j], seats[i]]; }
    if (this.bot) {
      this.kind = KIND.BOT;
      this.owners.fill(OWNER.BOT);
      const n = Math.max(1, Math.min(4, cfg.botAgentSeats));
      for (let i = 0; i < n; i++) this.owners[seats[i]] = OWNER.AGENT;
    } else {
      this.kind = KIND.SELF;
      this.owners.fill(OWNER.AGENT);
      const draw = random(), slot = actor.drawPoolSlot(random());
      if (slot > 0 && draw < cfg.poolProb) {
        this.kind = KIND.POOL;
        const n = 1 + Math.floor(random() * 3);
        for (let i = 0; i < n; i++) this.owners[seats[i]] = slot;
      }
    }
    const preset = botPreset(cfg.botDifficulty), levels = cfg.botDifficulties?.length ? cfg.botDifficulties : null;
    const botLevels = [0, 1, 2, 3].map(() => levels ? levels[Math.floor(random() * levels.length)] : cfg.botDifficulty);
    // Policy seats carry full Helen memory: the encoder reads what the seat has seen from it.
    const seatConfig = (seat: number) => this.owners[seat] !== OWNER.BOT ? {...preset, helenMemory: 2} : levels ? botPreset(botLevels[seat]) : preset;
    this.sim = new SimGame({seed, hostBot: seatConfig(0), bots: [seatConfig(1), seatConfig(2), seatConfig(3)], autoCargo: true});
    this.decisions = 0; this.ringN = 0;
  }

  finish(reason: number) {
    const actor = this.actor, rec = actor.rec, st = actor.stats, room = this.sim.room, seats = room.lobby!.seats;
    rec.reserveEnd();
    const g = rec.G++;
    rec.endEnv[g] = this.global; rec.endGame[g] = this.game; rec.endReason[g] = reason; rec.endDecisions[g] = this.decisions; rec.kind[g] = this.kind;
    for (let s = 0; s < 4; s++) {
      rec.finalFame[g * 4 + s] = seats[s] && room.game ? playerFame(room, seats[s].color) : 0;
      rec.owners[g * 4 + s] = this.owners[s];
      rec.heroes[g * 4 + s] = heroCode(seats[s]?.color) - 1;
      if (reason === END.COMPLETE && this.owners[s] === OWNER.AGENT && seats[s]) {
        st.exitSeats++;
        if (this.sim.choseExit(s)) st.exitChoices++;
        if (room.game.players[seats[s].color]?.exitedBoard) st.exits++;
      }
    }
    let stall = -1;
    if (reason === END.TRUNCATED && this.ringN) {
      const count = [0, 0, 0, 0], n = Math.min(this.ringN, STALL_WINDOW);
      for (let i = 0; i < n; i++) count[this.ring[i]]++;
      stall = 0;
      for (let s = 1; s < 4; s++) if (count[s] > count[stall]) stall = s;
    }
    rec.stallSeat[g] = stall;
    st.games++;
    if (reason === END.COMPLETE) st.complete++; else if (reason === END.STALLED) st.stalled++; else st.truncated++;
    if (reason !== END.COMPLETE && actor.logEnds) toErr('[rl-actor] game ' + (reason === END.STALLED ? 'stalled' : 'truncated') + ' env ' + this.global + ' turn ' + room.game?.turn + ' phase ' + room.game?.phase + ' steps ' + this.sim.steps + ' decisions ' + this.decisions + ' stall seat ' + stall + ' recent ' + this.sim.recent.slice(-4).join(', '));
    if (reason !== END.COMPLETE) dumpRoom(room, `${reason === END.STALLED ? 'stalled' : 'truncated'}-env${this.global}-game${this.game}`, this.sim.recent.slice(-60));
  }

  private botMoveFor(seat: number): boolean {
    const room = this.sim.room, s = room.lobby!.seats[seat];
    for (const action of botActions(room, s.color, seat, s.botConfig, s)) if (this.sim.act(seat, action)) { this.sim.steps++; this.actor.stats.botMoves++; return true; }
    return false;
  }

  /** Play until a slot-0 decision is recorded. Games that end on the way are recorded and restart. */
  run() {
    const cfg = this.actor.cfg, st = this.actor.stats;
    if (this.game < 0) this.start();
    for (let restarts = 0; restarts < 50; restarts++) {
      let ended = 0;
      try {
        const sim = this.sim;
        for (;;) {
          if (sim.steps > cfg.maxSteps || this.decisions >= cfg.maxDecisions) { ended = END.TRUNCATED; break; }
          sim.settle();
          if (sim.complete) { ended = END.COMPLETE; break; }
          // The seat whose turn it is goes first: in the simultaneous Voyage card choice another seat may change its
          // pre-selection again and again (each a new position for its loop guard) and would keep the active seat waiting.
          const deciding = activeFirst(room0(sim), sim.deciding());
          let moved = false;
          for (const seat of deciding) if (this.owners[seat] === OWNER.BOT && this.botMoveFor(seat)) { moved = true; break; }
          if (moved) continue;
          // A seat whose list only rearranges (a Voyage card choice, its turn, cargo) waits while another seat can act:
          // it could change its arrangement without end and keep the others waiting.
          for (const {seat, legal} of agentTurns(deciding.filter(seat => this.owners[seat] !== OWNER.BOT), seat => sim.agentActions(seat))) {
            if (legal.length === 1) { if (sim.act(seat, legal[0])) { sim.steps++; st.forced++; moved = true; break; } continue; }
            if (this.decide(seat, legal)) return;
            moved = true; break;
          }
          if (moved) continue;
          // Nobody can act through the agent lists: any bot move, as SimGame.choices does.
          if (sim.botMove()) { sim.steps++; st.botMoves++; continue; }
          ended = END.STALLED; break;
        }
      } catch (err) {
        st.errors++; toErr('[rl-actor] error', (err as Error)?.stack || err);
        ended = END.STALLED;
      }
      this.finish(ended);
      this.start();
    }
    throw new Error('rl actor: games keep ending before any recorded decision');
  }

  /** One policy decision of seat (two or more legal actions). True when it was recorded (slot 0, accepted). */
  private decide(seat: number, legal: RoomAction[]): boolean {
    const actor = this.actor, cfg = actor.cfg, st = actor.stats, rec = actor.rec, sim = this.sim, room = sim.room;
    const n = Math.min(legal.length, cfg.maxActions);
    if (legal.length > cfg.maxActions) st.capped++;
    const owner = this.owners[seat];
    const record = owner === OWNER.AGENT;
    // A pool slot dropped during the game: slot 0 plays its seats on, not recorded.
    const slot = record ? actor.slots.get(0) : actor.slots.get(owner) ?? actor.slots.get(0);
    if (!slot) throw new Error('rl actor: no policy in slot 0');
    let state: Float32Array, stateAt: number, actions: Float32Array, actionsAt: number;
    if (record) { rec.reserve(n); state = rec.state; stateAt = rec.D * STATE_DIM; actions = rec.actions; actionsAt = rec.M * ACTION_DIM; }
    else { actor.scratch(n); state = actor.stateBuf; stateAt = 0; actions = actor.actBuf; actionsAt = 0; }
    const t0 = performance.now();
    encodeState(room, seat, state.subarray(stateAt, stateAt + STATE_DIM));
    for (let i = 0; i < n; i++) encodeAction(room, seat, legal[i], actions.subarray(actionsAt + i * ACTION_DIM, actionsAt + (i + 1) * ACTION_DIM));
    const t1 = performance.now();
    const value = slot.policy.evaluate(state, stateAt, actions, actionsAt, n, actor.logits, record);
    const t2 = performance.now();
    st.encodeMs += t1 - t0; st.forwardMs += t2 - t1;
    const choice = sampleLogits(actor.logits, n, actor.random, actor.logp);
    st.decisions++; this.decisions++;
    this.ring[this.ringN++ % STALL_WINDOW] = seat;
    if (record) {
      const d = rec.D;
      for (let s = 0; s < 4; s++) { const c = room.lobby!.seats[s]; rec.fame[d * 4 + s] = c && room.game ? playerFame(room, c.color) : 0; }
      rec.env[d] = this.global; rec.game[d] = this.game; rec.seat[d] = seat; rec.nLegal[d] = n; rec.action[d] = choice;
      rec.version[d] = slot.version; rec.logp[d] = actor.logp[0]; rec.value[d] = value;
    } else st.poolDecisions++;
    if (sim.act(seat, legal[choice])) {
      sim.steps++;
      if (record) { rec.D++; rec.M += n; st.recorded++; }
      return record;
    }
    // Rejected: play another legal action as version 1 does; the decision is not recorded.
    if (record) st.rejected++; else st.rejectedPool++;
    for (const action of legal) if (action !== legal[choice] && sim.act(seat, action)) { sim.steps++; break; }
    return false;
  }
}

/** The actor side of a worker: policy slots, envs and the rollout loop. Tests use it without the frames. */
export class Actor {
  readonly slots = new Map<number, Slot>();
  readonly envs: ActorEnv[];
  readonly rec = new Recorder();
  stats = newActorStats();
  readonly random: () => number;
  readonly logits = new Float64Array(1024); readonly logp = new Float64Array(1);
  stateBuf = new Float32Array(STATE_DIM); actBuf = new Float32Array(64 * ACTION_DIM);
  logEnds = true;
  private weights: number[] = [];
  private cursor = 0;
  /** The recorder was handed out: clear it before the next decision is recorded. */
  private handedOut = false;
  /** Quota of the last rollout: how far playAhead may fill the recorder before the next rollout command. */
  private lastQuota = 0;
  readonly cfg: ActorConfig;

  constructor(cfg: Partial<ActorConfig> & {envs: number}) {
    this.cfg = {seed: 0, envOffset: 0, numEnvs: cfg.envs, botShare: 0.25, botAgentSeats: 1, botDifficulty: 4, poolProb: 0.3,
      maxActions: 256, maxDecisions: 2000, maxSteps: 40_000, ...cfg};
    this.random = seededRandom32(mix(this.cfg.seed, this.cfg.envOffset + 0x2545f491));
    this.envs = Array.from({length: this.cfg.envs}, (_, i) => new ActorEnv(this, i));
  }

  setPolicy(slot: number, policy: Policy, version = 0) {
    if (policy.stateDim !== STATE_DIM || policy.actionDim !== ACTION_DIM) throw new Error('rl actor: policy dimensions do not match encode.ts');
    this.slots.set(slot, {policy, version});
  }
  dropPolicy(slot: number) { this.slots.delete(slot); }

  scratch(rows: number) { if (this.actBuf.length < rows * ACTION_DIM) this.actBuf = new Float32Array(rows * ACTION_DIM); }

  /** A pool slot (>= 1) by the rollout's slot weights (default equal), from u in [0, 1); 0 when no pool slot is loaded. */
  drawPoolSlot(u: number): number {
    let total = 0;
    for (const slot of this.slots.keys()) if (slot > 0) total += this.weights.length ? (this.weights[slot] ?? 0) : 1;
    if (!(total > 0)) return 0;
    let r = u * total, last = 0;
    for (const slot of [...this.slots.keys()].sort((a, b) => a - b)) {
      if (slot <= 0) continue;
      const w = this.weights.length ? (this.weights[slot] ?? 0) : 1;
      if (w <= 0) continue;
      last = slot; r -= w;
      if (r < 0) return slot;
    }
    return last;
  }

  /**
   * Play on (round robin over the envs, games continue across rollouts) until quota slot-0 decisions are recorded.
   * weights[k]: chance of pool slot k when a game gets a pool opponent (empty: equal). Returns the filled recorder.
   */
  rollout(quota: number, weights: number[] = []): Recorder {
    if (!this.slots.has(0)) throw new Error('rl actor: set a policy in slot 0 before a rollout');
    this.weights = weights;
    this.lastQuota = quota;
    this.stats.ahead += this.fresh().D;
    while (this.rec.D < quota) this.playOne();
    this.stats.rollouts++;
    this.handedOut = true;
    return this.rec;
  }

  /**
   * Work ahead between rollouts: one env step towards the next rollout (same quota, the policies loaded now).
   * False when the recorder already holds the last quota or no rollout ran yet.
   */
  playAhead(): boolean {
    if (!this.lastQuota || !this.slots.has(0) || this.fresh().D >= this.lastQuota) return false;
    this.playOne();
    return true;
  }

  private fresh(): Recorder { if (this.handedOut) { this.rec.reset(); this.handedOut = false; } return this.rec; }

  private playOne() {
    const t = performance.now();
    this.envs[this.cursor].run();
    this.cursor = (this.cursor + 1) % this.envs.length;
    this.stats.busyMs += performance.now() - t;
  }
}

/** Rollout reply payload (see protocol.md): int32 header[8], then the columns, then UTF-8 JSON info. */
export const ROLLOUT_HEADER = 8;
function rolloutParts(rec: Recorder, info: unknown): Uint8Array[] {
  const {D, M, G} = rec;
  const infoBytes = new TextEncoder().encode(JSON.stringify(info));
  const header = new Int32Array(ROLLOUT_HEADER);
  header.set([D, M, G, STATE_DIM, ACTION_DIM, infoBytes.length]);
  const u8 = (a: Int32Array | Float32Array, n: number) => new Uint8Array(a.buffer, a.byteOffset, n * 4);
  const pad = new Uint8Array((4 - (infoBytes.length & 3)) & 3);
  return [u8(header, ROLLOUT_HEADER),
    u8(rec.env, D), u8(rec.game, D), u8(rec.seat, D), u8(rec.nLegal, D), u8(rec.action, D), u8(rec.version, D), u8(rec.logp, D), u8(rec.value, D),
    u8(rec.fame, D * 4), u8(rec.state, D * STATE_DIM), u8(rec.actions, M * ACTION_DIM),
    u8(rec.endEnv, G), u8(rec.endGame, G), u8(rec.endReason, G), u8(rec.endDecisions, G), u8(rec.stallSeat, G), u8(rec.kind, G),
    u8(rec.owners, G * 4), u8(rec.heroes, G * 4), u8(rec.finalFame, G * 4), infoBytes, pad];
}

// ---------- Frames ----------
let envs: Env[] = [];
let cfg: WorkerConfig;
let out = new ArrayBuffer(0);
let outU8 = new Uint8Array(out);
const head = new Uint8Array(4), headView = new DataView(head.buffer);
let inBuf = new Uint8Array(1 << 16);

/** Sleep between reads of a non-blocking descriptor with no data (ms). */
let pollMs = 1;
function readExact(buf: Uint8Array, length: number, got = 0): boolean {
  while (got < length) {
    let n: number;
    try { n = readSync(IN, buf, got, length - got, null); }
    catch (err) { if ((err as NodeJS.ErrnoException).code === 'EAGAIN') { stats.eagain++; Atomics.wait(sleeper, 0, 0, pollMs); continue; } throw err; }
    if (n === 0) return false;
    got += n;
  }
  return true;
}
const sleeper = new Int32Array(new SharedArrayBuffer(4));
/**
 * Read a frame's length if one has started to arrive: null when no byte is waiting (non-blocking descriptor),
 * -1 at the end of input. ActorPool makes the worker's socket non-blocking so it can work ahead between commands.
 */
function pollHead(): number | null {
  let n: number;
  try { n = readSync(IN, head, 0, 4, null); }
  catch (err) { if ((err as NodeJS.ErrnoException).code === 'EAGAIN') return null; throw err; }
  if (n === 0) return -1;
  if (n < 4 && !readExact(head, 4, n)) return -1;
  return headView.getUint32(0, true);
}
function writeAll(buf: Uint8Array) {
  let sent = 0;
  while (sent < buf.length) {
    try { sent += writeSync(OUT, buf, sent, buf.length - sent); }
    catch (err) { if ((err as NodeJS.ErrnoException).code === 'EAGAIN') { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1); continue; } throw err; }
  }
}
function sendJson(value: unknown) {
  const body = new TextEncoder().encode(JSON.stringify(value));
  const frame = new Uint8Array(4 + body.length);
  new DataView(frame.buffer).setUint32(0, body.length, true);
  frame.set(body, 4);
  writeAll(frame);
}

/** Batch reply: [u32 len] int32 meta[K*META] f32 fame[K*4] f32 final[K*4] f32 state[K*STATE_DIM] f32 actions[sum(nLegal)*ACTION_DIM]. */
function sendBatch() {
  const K = envs.length, t0 = performance.now();
  const metaBytes = K * META * 4, fameBytes = K * 16, stateBytes = K * STATE_DIM * 4;
  const fixed = 4 + metaBytes + 2 * fameBytes + stateBytes;
  let rows = 0;
  for (const env of envs) rows += Math.min(env.legal.length, cfg.maxActions);
  const total = fixed + rows * ACTION_DIM * 4;
  if (out.byteLength < total) { out = new ArrayBuffer(Math.max(total, fixed + K * cfg.maxActions * ACTION_DIM * 4)); outU8 = new Uint8Array(out); }
  new DataView(out).setUint32(0, total - 4, true);
  const meta = new Int32Array(out, 4, K * META);
  const fame = new Float32Array(out, 4 + metaBytes, K * 4);
  const final = new Float32Array(out, 4 + metaBytes + fameBytes, K * 4);
  const state = new Float32Array(out, 4 + metaBytes + 2 * fameBytes, K * STATE_DIM);
  const actions = new Float32Array(out, fixed, rows * ACTION_DIM);
  let row = 0;
  for (let i = 0; i < K; i++) {
    const env = envs[i], room = env.sim.room, seats = room.lobby!.seats;
    const n = Math.min(env.legal.length, cfg.maxActions);
    if (env.legal.length > cfg.maxActions) { stats.capped++; if (cappedLogs++ < 20) toErr('[rl-worker] ' + env.legal.length + ' legal actions, kept ' + cfg.maxActions); }
    const m = i * META;
    meta[m] = env.seat; meta[m + 1] = n; meta[m + 2] = env.done ? 1 : 0; meta[m + 3] = env.endReason; meta[m + 4] = env.legal.length;
    meta[m + 5] = env.done ? env.endedBits : env.agentBits; meta[m + 6] = env.game; meta[m + 7] = env.decisions; meta[m + 8] = lastStepUs; meta[m + 9] = env.done ? env.endedHeroes : 0;
    for (let s = 0; s < 4; s++) { fame[i * 4 + s] = seats[s] && room.game ? playerFame(room, seats[s].color) : 0; final[i * 4 + s] = env.done ? env.finalFame[s] : 0; }
    encodeState(room, env.seat, state.subarray(i * STATE_DIM, (i + 1) * STATE_DIM));
    for (let a = 0; a < n; a++, row++) encodeAction(room, env.seat, env.legal[a], actions.subarray(row * ACTION_DIM, (row + 1) * ACTION_DIM));
  }
  stats.encodeMs += performance.now() - t0;
  writeAll(outU8.subarray(0, total));
}

let actor: Actor | null = null;
let replySent = performance.now();
let lastReply: ActorStats = newActorStats();
const actorOf = () => { if (!actor) throw new Error('rl worker: INIT with mode "actor" first'); return actor; };

function rolloutCommand(length: number) {
  const a = actorOf(), view = new DataView(inBuf.buffer, inBuf.byteOffset, length);
  const quota = view.getUint32(4, true), count = view.getUint32(8, true);
  const weights: number[] = [];
  for (let i = 0; i < count; i++) weights.push(view.getFloat32(12 + 4 * i, true));
  const rec = a.rollout(quota, weights);
  // Since the last reply: busyMs = time playing (ahead and now), waitMs = the rest of the wall time (idle or writing).
  const now = performance.now();
  a.stats.waitMs += Math.max(0, now - replySent - (a.stats.busyMs - lastReply.busyMs));
  const info: Record<string, number> = {};
  for (const key of Object.keys(lastReply) as (keyof ActorStats)[]) info[key] = a.stats[key] - lastReply[key];
  info.decisionsTotal = a.stats.decisions;
  lastReply = {...a.stats};
  const parts = rolloutParts(rec, info);
  let total = 0;
  for (const part of parts) total += part.length;
  const head = new Uint8Array(4);
  new DataView(head.buffer).setUint32(0, total, true);
  // Time spent writing counts as waiting (the next rollout's waitMs starts here).
  replySent = performance.now();
  writeAll(head);
  for (const part of parts) if (part.length) writeAll(part);
}

function main() {
  for (;;) {
    let length: number | null;
    if (actor?.cfg.workAhead) {
      // Play ahead while no command waits (the socket is non-blocking in this mode).
      while ((length = pollHead()) === null) if (!actor.playAhead()) Atomics.wait(sleeper, 0, 0, pollMs);
      if (length < 0) return;
    } else {
      if (!readExact(head, 4)) return;
      length = headView.getUint32(0, true);
    }
    if (inBuf.length < length) inBuf = new Uint8Array(length);
    if (length && !readExact(inBuf, length)) return;
    const cmd = inBuf[0];
    if (cmd === CMD.INIT) {
      cfg = JSON.parse(new TextDecoder().decode(inBuf.subarray(1, length)));
      cfg.maxActions ||= 256;
      if ((cfg as {mode?: string}).mode === 'actor') {
        actor = new Actor(cfg as unknown as ActorConfig);
        pollMs = 0.2;
        replySent = performance.now();
        sendJson({stateDim: STATE_DIM, actionDim: ACTION_DIM, actionTypes: ACTION_TYPES, envs: cfg.envs, heroes: HERO_NAMES, actor: true});
        continue;
      }
      envs = Array.from({length: cfg.envs}, (_, i) => new Env(i, cfg));
      sendJson({stateDim: STATE_DIM, actionDim: ACTION_DIM, actionTypes: ACTION_TYPES, meta: META, envs: cfg.envs, heroes: HERO_NAMES});
    } else if (cmd === CMD.RESET) {
      const t = performance.now();
      for (const env of envs) { env.game = -1; env.done = false; env.endReason = END.NONE; env.start(); env.advance(); }
      stats.gameMs += performance.now() - t;
      sendBatch();
    } else if (cmd === CMD.STEP) {
      const t = performance.now();
      const choices = new Int32Array(inBuf.buffer.slice(inBuf.byteOffset + 4, inBuf.byteOffset + 4 + envs.length * 4));
      for (let i = 0; i < envs.length; i++) {
        try { envs[i].choose(choices[i]); }
        catch (err) {
          stats.errors++; toErr('[rl-worker] error', (err as Error)?.stack || err);
          const env = envs[i]; env.finish(END.STALLED); env.start(); env.advance();
        }
      }
      const ms = performance.now() - t;
      lastStepUs = Math.round(ms * 1000);
      stats.gameMs += ms; stats.steps++; if (ms > stats.stepMsMax) stats.stepMsMax = ms;
      sendBatch();
    } else if (cmd === CMD.SET_POLICY) {
      const view = new DataView(inBuf.buffer, inBuf.byteOffset, length);
      // A copy: the policy keeps the float arrays, and inBuf is reused for the next frame.
      actorOf().setPolicy(view.getUint32(4, true), policyFromBinary(inBuf.slice(12, length)), view.getUint32(8, true));
    } else if (cmd === CMD.DROP_POLICY) {
      actorOf().dropPolicy(new DataView(inBuf.buffer, inBuf.byteOffset, length).getUint32(4, true));
    } else if (cmd === CMD.ROLLOUT) {
      rolloutCommand(length);
    } else if (cmd === CMD.STATS) {
      sendJson(actor ? {...actor.stats, eagain: stats.eagain} : stats);
    } else if (cmd === CMD.CLOSE) {
      return;
    } else throw new Error('rl worker: unknown command ' + cmd);
  }
}
// Run as a worker process (not when a test imports this file).
if (process.argv[1]?.endsWith('worker.ts')) {
  console.log = toErr; console.info = toErr; console.warn = toErr; console.debug = toErr;
  main();
}

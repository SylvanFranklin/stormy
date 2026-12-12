/**
 * Strength of a trained policy, in JS only: play fixed-seed games of Stormy Seas with the policy (rl/export.py JSON)
 * in some seats and built-in bots (or a second policy, --vs) in the others. How to measure and read it: rl/EVAL.md.
 *
 * Usage (from web/; plain node, no tsx):
 *   node rl/eval.ts --policy FILE|bot|random [--games 200] [--seats 0|0,2|all] [--rotate] [--layout 1v3|2v2|3v1]
 *        [--sample [--temperature 1] | --greedy] [--difficulty 4] [--seed 1] [--jobs 6] [--json]
 *        [--baseline] [--vs FILE] [--force-hero NAME] [--max-decisions 4000] [--max-steps 200000] [--check]
 *        [--search MS] [--vs-search MS] [--compare-nosearch] [--search-scale 1] [--search-k 4] [--search-horizon 1] [--search-skip 0.9] [--search-sims N]
 *
 * Seeds and seats: the games form blocks. A block plays one seed once for each seat layout of the rotation:
 * game g uses seed (--seed + floor(g / R)) and layout (g mod R), with R layouts. Without --rotate R = 1 (the --seats
 * layout). With --rotate the --seats layout shifts round the table (R = 4 for one seat), and --layout KvN uses every
 * set of K seats (1v3: 4, 2v2: 6, 3v1: 4). So with --rotate, --games 400 plays seeds 1..100, each in all 4 seats.
 * The same --seed, --games and layout always play the same games (also with another --jobs).
 *
 * Scoring: an agent seat wins a complete game when its fame is the highest (ties split). Against built-in bots a
 * truncated game (--max-decisions policy decisions or --max-steps steps) or a stalled game is a loss for the agent.
 * With --vs the side that made most of the last 200 decisions of a truncated game (the stall seat) loses and the
 * other side wins; a stalled game gives each side its fair share. completeWinRate counts complete games only.
 *
 * --baseline: the built-in bot (--difficulty) also plays the agent seats of the same games; prints the paired
 * difference. --force-hero NAME: the agent seats pick NAME when it is free at their pick (forceHero.rate says how often).
 * --search MS: the policy side plans at play time (rl/search.ts) with MS per decision; --vs-search MS gives the --vs side
 * a search. --compare-nosearch also plays the same games without the search and prints the paired difference. --search-sims N plays N rounds per decision instead of a time budget (reproducible).
 * --check: compare the TypeScript forward pass with the PyTorch numbers stored in the export, then exit.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SimGame, agentTurns } from '../sim.ts';
import { playerFame } from '../src/fame.ts';
import { botActions } from '../src/bot.ts';
import { botPreset } from '../src/bot-config.ts';
import { heroes } from '../src/heroes.ts';
import { palaces } from '../src/palaces.ts';
import { seededRandom } from '../src/random.ts';
import { Policy, policyFromJson, selfTest, type PolicyJson } from './policy.ts';
import { searchChoose, type SearchOptions } from './search.ts';
import type { RoomAction } from '../contracts.ts';

// ---------- games ----------

/** Who plays a group of seats: a policy file, the built-in bot of a difficulty, or a uniform random legal action. */
/** search: ms per decision of planning at play time (rl/search.ts), 0 or absent: the network alone; searchOptions: its other settings. */
export interface SideSpec { kind: 'policy' | 'bot' | 'random'; file?: string; difficulty: number; sample?: boolean; temperature?: number; name?: string; search?: number; searchOptions?: Partial<SearchOptions> }
/** Per side with search: time of every decision (ms), searched decisions, and those where the search changed the move, by action type. */
export interface SearchStats { ms: number[]; searched: number; changed: number; byType: Record<string, [number, number]> }
/** A policy object that tests can pass in place of a file (in-process runs only). */
export interface Chooser { choose(room: SimGame['room'], seat: number, legal: RoomAction[], options: {sample: boolean; temperature: number; random: () => number; maxActions: number}): number }
export interface Task {
  id: number; seed: number;
  /** owner[seat]: index into sides. Side 0 is the side being measured. */
  owner: number[]; sides: SideSpec[];
  maxDecisions: number; maxSteps: number; maxActions: number;
  /** Side 0 picks this hero color when it is free at its pick. */
  forceHero?: string;
}
export type EndReason = 'complete' | 'truncated' | 'stalled';
export interface SeatDetail { sacked: number; alliances: number; gifts: number; helen: boolean; wrecked: boolean }
export interface GameResult {
  id: number; seed: number; owner: number[]; fame: number[]; heroes: string[]; result: EndReason;
  /** Policy decisions (more than one legal action) per side. */
  decisions: number[]; stallSeat: number; steps: number; seconds: number; detail: SeatDetail[];
  /** Per side: search statistics (sides with --search), else null. */
  search?: (SearchStats | null)[];
}

const heroName = (color: string | undefined) => heroes.find(hero => hero.color === color)?.name ?? '?';
export function heroColor(name: string): string {
  const hero = heroes.find(item => item.name.toLowerCase() === name.toLowerCase() || item.color === name.toLowerCase());
  if (!hero) throw new Error('unknown hero ' + name + ' (one of ' + heroes.filter(h => h.playable).map(h => h.name).join(', ') + ')');
  return hero.color;
}

const loaded = new Map<string, Policy>();
export const injected = new Map<string, Chooser>();
function loadPolicy(file: string): Chooser {
  const stub = injected.get(file);
  if (stub) return stub;
  let policy = loaded.get(file);
  if (!policy) { policy = policyFromJson(JSON.parse(readFileSync(file, 'utf8')) as PolicyJson); loaded.set(file, policy); }
  return policy;
}

/** Play one game. Built-in bot seats move first whenever they can; then the first policy seat with a legal action. */
export function playGame(task: Task): GameResult {
  const started = Date.now(), {seed, owner, sides} = task;
  const sideOf = (seat: number) => sides[owner[seat]];
  // As in rl/worker.ts: policy seats carry full Helen memory, which the encoder reads.
  const seatConfig = (seat: number) => { const side = sideOf(seat), preset = botPreset(side.difficulty); return side.kind === 'bot' ? preset : {...preset, helenMemory: 2}; };
  const heroPicks = task.forceHero ? owner.map(side => side === 0 && sides[0].kind === 'bot' ? task.forceHero! : null) : undefined;
  const sim = new SimGame({seed, hostBot: seatConfig(0), bots: [seatConfig(1), seatConfig(2), seatConfig(3)], autoCargo: true, heroes: heroPicks as never});
  const random = seededRandom(seed * 31 + 7 + owner.reduce((key, side, seat) => key + side * (seat + 1) * 1009, 0));
  const choosers = sides.map(side => side.kind === 'policy' ? loadPolicy(side.file!) : null);
  const decisions = sides.map(() => 0), recent: number[] = [];
  const searchStats: (SearchStats | null)[] = sides.map(side => side.kind === 'policy' && side.search ? {ms: [] as number[], searched: 0, changed: 0, byType: {}} : null);
  let total = 0, result: EndReason = 'complete';
  for (;;) {
    sim.settle();
    if (sim.complete) break;
    if (total >= task.maxDecisions || sim.steps >= task.maxSteps) { result = 'truncated'; break; }
    const deciding = sim.deciding();
    let moved = false;
    for (const index of deciding) {
      if (sideOf(index).kind !== 'bot') continue;
      const seat = sim.room.lobby!.seats[index];
      for (const action of botActions(sim.room, seat.color, index, seat.botConfig, seat)) if (sim.act(index, action)) { sim.steps++; moved = true; break; }
      if (moved) break;
    }
    if (!moved) {
      // A seat whose list only rearranges goes last (agentTurns, as in rl/worker.ts): it could keep the others waiting.
      for (let {seat: index, legal} of agentTurns(deciding.filter(index => sideOf(index).kind !== 'bot'), index => sim.agentActions(index))) {
        const side = sideOf(index);
        if (task.forceHero && owner[index] === 0) {
          const forced = legal.filter(action => action.type === 'pick-hero' && (action as {hero?: string}).hero === task.forceHero);
          if (forced.length) legal = forced;
        }
        let choice = 0;
        if (legal.length > 1) {
          decisions[owner[index]]++; total++;
          recent.push(index); if (recent.length > 200) recent.shift();
          const chooser = choosers[owner[index]];
          const stats = searchStats[owner[index]];
          if (stats && chooser instanceof Policy) {
            const r = searchChoose(chooser, sim.room, index, legal, {...side.searchOptions, ms: side.search, sample: side.sample ?? true, temperature: side.temperature ?? 1, random, memoryRoom: sim.room, maxActions: task.maxActions});
            choice = r.index;
            stats.ms.push(Math.round(r.ms * 10) / 10);
            if (r.searched) {
              const row = stats.byType[legal[choice].type] ??= [0, 0];
              stats.searched++; row[0]++;
              if (r.index !== r.policyIndex) { stats.changed++; row[1]++; }
            }
          } else choice = chooser ? chooser.choose(sim.room, index, legal, {sample: side.sample ?? true, temperature: side.temperature ?? 1, random, maxActions: task.maxActions})
            : Math.floor(random() * Math.min(legal.length, task.maxActions));
        }
        moved = sim.act(index, legal[choice]);
        if (moved) { sim.steps++; break; }
      }
    }
    if (moved) continue;
    if (!sim.botMove()) { result = 'stalled'; break; }
    sim.steps++;
  }
  let stallSeat = -1;
  if (result === 'truncated' && recent.length) {
    const counts = [0, 0, 0, 0];
    for (const seat of recent) counts[seat]++;
    stallSeat = counts.indexOf(Math.max(...counts));
  }
  const state = sim.room.game, seats = sim.room.lobby!.seats;
  const fame = seats.map(seat => state?.players ? playerFame(sim.room, seat.color) : 0);
  const detail = seats.map(seat => {
    const player = state?.players?.[seat.color];
    return {
      sacked: palaces.filter(p => state?.sackedPalaces?.[p.id]?.includes(seat.color)).length,
      alliances: palaces.filter(p => state?.alliances?.[p.id]?.includes(seat.color)).length,
      gifts: (player?.cargo || []).filter(g => g.slot && g.kind !== 'damage' && g.kind !== 'expert').length,
      helen: (state?.helens || []).some(t => t.owner === seat.color && t.identity === 'helen'),
      wrecked: !!player?.shipwrecked,
    };
  });
  return {id: task.id, seed, owner, fame, heroes: seats.map(seat => state ? heroName(seat.color) : '?'), result, decisions, stallSeat, steps: sim.steps, seconds: (Date.now() - started) / 1000, detail,
    ...(searchStats.some(Boolean) ? {search: searchStats} : {})};
}

// ---------- parallel runs ----------

const selfPath = fileURLToPath(import.meta.url);

/** Play the tasks in jobs child processes (each takes the next task when it is free), or in this process (jobs <= 1). */
export async function runTasks(tasks: Task[], jobs: number, progress?: (done: number, total: number) => void): Promise<GameResult[]> {
  const results: GameResult[] = new Array(tasks.length);
  if (jobs <= 1 || tasks.length <= 1) {
    tasks.forEach((task, i) => { results[i] = playGame(task); progress?.(i + 1, tasks.length); });
    return results;
  }
  let next = 0, done = 0;
  // Long games first is unknown in advance; hand out one task at a time so the children stay busy.
  await Promise.all(Array.from({length: Math.min(jobs, tasks.length)}, () => new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [...process.execArgv, selfPath, '--worker'], {stdio: ['pipe', 'pipe', 'inherit']});
    let current = -1, buffer = '';
    const feed = () => {
      if (next >= tasks.length) { child.stdin.end(); return; }
      current = next++;
      child.stdin.write(JSON.stringify(tasks[current]) + '\n');
    };
    child.stdout.on('data', data => {
      buffer += data;
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline); buffer = buffer.slice(newline + 1);
        if (!line.startsWith('{')) continue;
        results[current] = JSON.parse(line); done++; progress?.(done, tasks.length);
        feed();
      }
    });
    child.on('exit', code => code === 0 ? resolve() : reject(new Error('eval worker exit ' + code)));
    feed();
  })));
  return results;
}

async function workerMain() {
  // The parent may stop (the trainer stops its evaluation at exit): end quietly when the pipe closes.
  process.stdout.on('error', () => process.exit(0));
  const lines = createInterface({input: process.stdin});
  for await (const line of lines) if (line.trim()) process.stdout.write(JSON.stringify(playGame(JSON.parse(line))) + '\n');
}

// ---------- statistics ----------

const Z = 1.96;
/** Wilson score interval (95%) for wins out of n (wins may be fractional: ties split). */
export function wilson(wins: number, n: number, z = Z): [number, number] {
  if (n <= 0) return [0, 1];
  const p = wins / n, z2 = z * z, denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom, half = z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n)) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}
const mean = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
/** Standard error of the mean. */
export function stderr(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1) / xs.length);
}
/** Two-sided p-value of a normal z score. */
export function pValue(z: number): number {
  // Abramowitz-Stegun 7.1.26 erfc approximation (error < 1.5e-7).
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erfc = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return erfc;
}
const round = (x: number, digits = 3) => Number.isFinite(x) ? +x.toFixed(digits) : null;

export type ScoreMode = 'bots' | 'h2h';
/** Share of the win that one seat gets (the agent side's rules: see the header). */
export function seatScore(r: GameResult, seat: number, mode: ScoreMode): number {
  const side = r.owner[seat], agents = r.owner.filter(o => o === side).length;
  if (r.result === 'stalled') return mode === 'bots' && side === 0 ? 0 : agents / 4 / agents;
  if (r.result === 'truncated') {
    if (mode === 'bots') return side === 0 ? 0 : 1 / (4 - agents);   // the bots share the agent's lost game
    return r.owner[r.stallSeat] === side ? 0 : 1 / agents;
  }
  const best = Math.max(...r.fame), top = r.fame.map((f, i) => f === best ? i : -1).filter(i => i >= 0);
  return top.includes(seat) ? 1 / top.length : 0;
}
/** Share of the win that side 0 (the agent side) gets in a game. */
export function gameScore(r: GameResult, mode: ScoreMode): number {
  return r.owner.reduce((sum, side, seat) => side === 0 ? sum + seatScore(r, seat, mode) : sum, 0);
}
/** Fame of a seat minus the best fame of the other side's seats. */
const seatMargin = (r: GameResult, seat: number) => r.fame[seat] - Math.max(...r.fame.filter((_, i) => r.owner[i] !== r.owner[seat]));

interface Row { score: number; fame: number; margin: number; complete: boolean }
function group(rows: Row[]) {
  const wins = rows.reduce((s, r) => s + r.score, 0), [lo, hi] = wilson(wins, rows.length);
  const complete = rows.filter(r => r.complete);
  return {games: rows.length, winRate: round(wins / rows.length), winLo: round(lo), winHi: round(hi),
    completeWinRate: complete.length ? round(mean(complete.map(r => r.score))) : null,
    fame: round(mean(rows.map(r => r.fame)), 1), margin: round(mean(rows.map(r => r.margin)), 1), marginSE: round(stderr(rows.map(r => r.margin)), 1)};
}

/** Per game (side 0 averaged over its seats) and per agent seat-game rows. */
function rowsOf(results: GameResult[], mode: ScoreMode) {
  const games = results.map(r => {
    const seats = r.owner.flatMap((o, i) => o === 0 ? [i] : []);
    return {score: gameScore(r, mode), fame: mean(seats.map(s => r.fame[s])), margin: mean(seats.map(s => seatMargin(r, s))), complete: r.result === 'complete'};
  });
  const seats = results.flatMap(r => r.owner.flatMap((o, seat) => o === 0 ? [{r, seat, row: {score: seatScore(r, seat, mode), fame: r.fame[seat], margin: seatMargin(r, seat), complete: r.result === 'complete'}}] : []));
  return {games, seats};
}

export function summarize(results: GameResult[], mode: ScoreMode, extra: Record<string, unknown> = {}) {
  const {games, seats} = rowsOf(results, mode);
  const all = group(games), n = results.length;
  const count = (reason: EndReason) => results.filter(r => r.result === reason).length;
  const complete = results.filter(r => r.result === 'complete');
  const completeWins = complete.reduce((s, r) => s + gameScore(r, mode), 0), [cLo, cHi] = wilson(completeWins, complete.length);
  const sideSeats = results.length ? results[0].owner.filter(o => o === 0).length : 0;
  const otherFame = results.flatMap(r => r.fame.filter((_, i) => r.owner[i] !== 0));
  const byKey = (key: (x: typeof seats[number]) => string) => {
    const out: Record<string, ReturnType<typeof group>> = {};
    for (const name of [...new Set(seats.map(key))].sort()) out[name] = group(seats.filter(x => key(x) === name).map(x => x.row));
    return out;
  };
  const style = (agent: boolean) => {
    const rows = results.flatMap(r => r.detail.filter((_, i) => (r.owner[i] === 0) === agent));
    const avg = (f: (d: SeatDetail) => number) => rows.length ? round(rows.reduce((s, d) => s + f(d), 0) / rows.length, 2) : null;
    return {sacked: avg(d => d.sacked), alliances: avg(d => d.alliances), shipGifts: avg(d => d.gifts), realHelen: avg(d => +d.helen), wrecked: avg(d => +d.wrecked)};
  };
  return {
    ...extra,
    games: n, winRate: all.winRate, winLo: all.winLo, winHi: all.winHi, fairWinRate: round(sideSeats / 4),
    completeWinRate: complete.length ? round(completeWins / complete.length) : null, completeWinLo: complete.length ? round(cLo) : null, completeWinHi: complete.length ? round(cHi) : null,
    complete: complete.length, truncated: count('truncated'), stalled: count('stalled'),
    agentFame: all.fame, botFame: round(mean(otherFame), 1), margin: all.margin, marginSE: all.marginSE,
    completeMargin: round(mean(games.filter(g => g.complete).map(g => g.margin)), 1), completeMarginSE: round(stderr(games.filter(g => g.complete).map(g => g.margin)), 1),
    decisionsPerGame: round(mean(results.map(r => r.decisions[0])), 1), allDecisionsPerGame: round(mean(results.map(r => r.decisions.reduce((a, b) => a + b, 0))), 1),
    secondsPerGame: round(mean(results.map(r => r.seconds)), 2),
    perSeatFame: [0, 1, 2, 3].map(s => round(mean(results.map(r => r.fame[s])), 1)),
    bySeat: byKey(x => String(x.seat)), byHero: byKey(x => x.r.heroes[x.seat]),
    agentStyle: style(true), botStyle: style(false),
  };
}

/** Difference of the agent and the baseline (bot in the agent seats) on the same games: paired where both have the row. */
export function compare(agent: GameResult[], base: GameResult[], mode: ScoreMode) {
  const a = rowsOf(agent, mode), b = rowsOf(base, mode);
  const paired = (x: Row[], y: Row[]) => {
    const dw = x.map((r, i) => r.score - y[i].score), dm = x.map((r, i) => r.margin - y[i].margin);
    const w = mean(dw), se = stderr(dw), m = mean(dm), mse = stderr(dm);
    return {n: x.length, paired: true, win: round(w), winLo: round(w - Z * se), winHi: round(w + Z * se), p: round(pValue(w / se), 5),
      margin: round(m, 1), marginLo: round(m - Z * mse, 1), marginHi: round(m + Z * mse, 1)};
  };
  const unpaired = (x: Row[], y: Row[]) => {
    const se = Math.sqrt(stderr(x.map(r => r.score)) ** 2 + stderr(y.map(r => r.score)) ** 2);
    const mse = Math.sqrt(stderr(x.map(r => r.margin)) ** 2 + stderr(y.map(r => r.margin)) ** 2);
    const w = mean(x.map(r => r.score)) - mean(y.map(r => r.score)), m = mean(x.map(r => r.margin)) - mean(y.map(r => r.margin));
    return {n: x.length, nBase: y.length, paired: false, win: round(w), winLo: round(w - Z * se), winHi: round(w + Z * se), p: round(pValue(w / se), 5),
      margin: round(m, 1), marginLo: round(m - Z * mse, 1), marginHi: round(m + Z * mse, 1)};
  };
  const seatRows = (rows: typeof a.seats, f: (x: typeof a.seats[number]) => boolean) => rows.filter(f).sort((p, q) => p.r.id - q.r.id || p.seat - q.seat).map(x => x.row);
  const bySeat: Record<string, ReturnType<typeof paired>> = {}, byHero: Record<string, ReturnType<typeof unpaired>> = {};
  for (const seat of [...new Set(a.seats.map(x => x.seat))].sort()) bySeat[seat] = paired(seatRows(a.seats, x => x.seat === seat), seatRows(b.seats, x => x.seat === seat));
  for (const hero of [...new Set([...a.seats, ...b.seats].map(x => x.r.heroes[x.seat]))].sort()) {
    const x = seatRows(a.seats, s => s.r.heroes[s.seat] === hero), y = seatRows(b.seats, s => s.r.heroes[s.seat] === hero);
    if (x.length && y.length) byHero[hero] = unpaired(x, y);
  }
  return {all: paired(a.games, b.games), bySeat, byHero};
}

/** Search statistics of one side over games: decisions, share searched, share changed, time per decision, action types the search changed most. */
export function searchSummary(results: GameResult[], side: number) {
  const stats = results.map(r => r.search?.[side]).filter((s): s is SearchStats => !!s);
  if (!stats.length) return null;
  const ms = stats.flatMap(s => s.ms).sort((a, b) => a - b), byType: Record<string, [number, number]> = {};
  for (const s of stats) for (const [type, [n, c]] of Object.entries(s.byType)) { const row = byType[type] ??= [0, 0]; row[0] += n; row[1] += c; }
  const searched = stats.reduce((n, s) => n + s.searched, 0), changed = stats.reduce((n, s) => n + s.changed, 0);
  return {decisions: ms.length, searched, changed, searchedShare: round(searched / Math.max(1, ms.length)), changedShare: round(changed / Math.max(1, searched)),
    msMean: round(mean(ms), 1), msP50: ms[Math.floor(ms.length * 0.5)] ?? null, msP95: ms[Math.floor(ms.length * 0.95)] ?? null, msMax: ms.at(-1) ?? null,
    changedByType: Object.fromEntries(Object.entries(byType).filter(([, [, c]]) => c > 0).sort((a, b) => b[1][1] - a[1][1]).map(([type, [n, c]]) => [type, {searched: n, changed: c}]))};
}

// ---------- plans ----------

export interface Plan { games: number; seed: number; layouts: number[][]; scheme: string }
/** The seat layouts of the rotation and the seed of each game (see the header). */
export function planGames(games: number, seed: number, seats: number[], rotate: boolean, layout?: number): Plan {
  let layouts: number[][];
  if (layout) {
    layouts = [];
    for (let mask = 0; mask < 16; mask++) { const set = [0, 1, 2, 3].filter(s => mask & (1 << s)); if (set.length === layout) layouts.push(set); }
    layouts.sort((p, q) => p.join().localeCompare(q.join()));
  } else if (rotate) {
    const keys = new Set<string>();
    layouts = [0, 1, 2, 3].map(k => seats.map(s => (s + k) % 4).sort()).filter(set => { const key = set.join(); return keys.has(key) ? false : (keys.add(key), true); });
  } else layouts = [seats];
  const r = layouts.length;
  return {games, seed, layouts, scheme: 'game g: seed ' + seed + ' + floor(g/' + r + '), agent seats layouts[g mod ' + r + ']'};
}
export const seedOf = (plan: Plan, g: number) => plan.seed + Math.floor(g / plan.layouts.length);
export const seatsOf = (plan: Plan, g: number) => plan.layouts[g % plan.layouts.length];

// ---------- command line ----------

function formatTable(header: string[], rows: (string | number | null)[][]): string {
  const cells = [header, ...rows.map(row => row.map(c => c === null || c === undefined ? '-' : String(c)))];
  const widths = header.map((_, i) => Math.max(...cells.map(row => row[i].length)));
  return cells.map(row => row.map((c, i) => i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i])).join('  ')).join('\n');
}
const pct = (x: number | null) => x === null ? '-' : (100 * x).toFixed(1);
const ci = (lo: number | null, hi: number | null, f = pct) => f(lo) + '..' + f(hi);
const signed = (x: number | null, digits = 1) => x === null ? '-' : (x >= 0 ? '+' : '') + x.toFixed(digits);

type Summary = ReturnType<typeof summarize>;
export function summaryTable(s: Summary): string {
  const row = (name: string, g: ReturnType<typeof group>) => [name, g.games, pct(g.winRate), ci(g.winLo, g.winHi), pct(g.completeWinRate), g.fame, signed(g.margin) + '±' + (g.marginSE ?? '-')];
  const rows = [row('all', {games: s.games, winRate: s.winRate, winLo: s.winLo, winHi: s.winHi, completeWinRate: s.completeWinRate, fame: s.agentFame, margin: s.margin, marginSE: s.marginSE})];
  for (const [k, g] of Object.entries(s.bySeat)) rows.push(row('seat ' + k, g));
  for (const [k, g] of Object.entries(s.byHero)) rows.push(row(k, g));
  return formatTable(['', 'games', 'win%', '95% CI', 'win% complete', 'fame', 'margin±se'], rows);
}
export function compareTable(agent: Summary, base: Summary, d: ReturnType<typeof compare>): string {
  const rows: (string | number | null)[][] = [];
  const line = (name: string, a: {games: number; winRate: number | null} | undefined, b: {games: number; winRate: number | null} | undefined, x: ReturnType<typeof compare>['all']) =>
    rows.push([name, (a?.games ?? 0) + '/' + (b?.games ?? 0), pct(a?.winRate ?? null), pct(b?.winRate ?? null), signed(x.win === null ? null : 100 * x.win), ci(x.winLo, x.winHi), x.p === null ? null : x.p < 1e-4 ? '<1e-4' : x.p.toFixed(4), signed(x.margin), ci(x.marginLo, x.marginHi, v => v === null ? '-' : v.toFixed(1)), x.paired ? 'paired' : '']);
  line('all', agent, base, d.all);
  for (const [k, x] of Object.entries(d.bySeat)) line('seat ' + k, agent.bySeat[k], base.bySeat[k], x);
  for (const [k, x] of Object.entries(d.byHero)) line(k, agent.byHero[k], base.byHero[k], x);
  return formatTable(['', 'games a/b', 'win% a', 'win% bot', 'Δwin pts', '95% CI', 'p', 'Δmargin', '95% CI', ''], rows);
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (name: string, fallback?: string) => { const i = argv.indexOf(name); return i < 0 ? fallback : argv[i + 1]; };
  const flag = (name: string) => argv.includes(name);
  const policyArg = arg('--policy', 'random')!;
  if (flag('--check')) {
    const diff = selfTest(JSON.parse(readFileSync(policyArg, 'utf8')) as PolicyJson);
    console.log('max |TS - PyTorch| = ' + diff.toExponential(2) + ' ' + (diff < 1e-3 ? 'OK' : 'MISMATCH'));
    process.exit(diff < 1e-3 ? 0 : 1);
  }
  const games = Number(arg('--games', '20')), seed = Number(arg('--seed', '1')), jobs = Number(arg('--jobs', '1'));
  const difficulty = Number(arg('--difficulty', '4'));
  const sample = !flag('--greedy'), temperature = Number(arg('--temperature', '1'));
  const vs = arg('--vs');
  const layoutArg = arg('--layout'), layout = layoutArg ? Number(layoutArg[0]) : undefined;
  const seatsArg = arg('--seats', '0')!, seats = seatsArg === 'all' ? [0, 1, 2, 3] : seatsArg.split(',').map(Number);
  const plan = planGames(games, seed, seats, flag('--rotate') || !!layout, layout);
  const forceHero = arg('--force-hero') ? heroColor(arg('--force-hero')!) : undefined;
  const limits = {maxDecisions: Number(arg('--max-decisions', '4000')), maxSteps: Number(arg('--max-steps', '200000')), maxActions: Number(arg('--max-actions', '256'))};
  // --search MS: planning at play time for the --policy side; --vs-search MS for the --vs side (rl/search.ts).
  const searchMs = Number(arg('--search', '0')), vsSearchMs = Number(arg('--vs-search', '0'));
  const searchOptions: Partial<SearchOptions> = {};
  for (const [flagName, key] of [['--search-scale', 'cScale'], ['--search-k', 'maxCandidates'], ['--search-horizon', 'horizon'], ['--search-skip', 'skipProb'], ['--search-sims', 'sims'], ['--search-depth', 'maxDepth']] as const)
    if (arg(flagName) !== undefined) searchOptions[key] = Number(arg(flagName));
  if (flag('--search-raw-value')) searchOptions.zeroSum = false;
  if (flag('--search-fixed-scale')) searchOptions.visitScale = false;
  const sideFor = (p: string, search = 0): SideSpec => p === 'bot' ? {kind: 'bot', difficulty, name: 'bot-d' + difficulty} : p === 'random' ? {kind: 'random', difficulty, name: 'random'}
    : {kind: 'policy', file: p, difficulty, sample, temperature, name: basename(p) + (search || searchOptions.sims ? '+search' + search : ''), ...(search || searchOptions.sims ? {search, searchOptions} : {})};
  if (policyArg !== 'bot' && policyArg !== 'random') policyFromJson(JSON.parse(readFileSync(policyArg, 'utf8')) as PolicyJson);   // fail early on a bad file
  const opponent: SideSpec = vs ? sideFor(vs, vsSearchMs) : {kind: 'bot', difficulty, name: 'bot-d' + difficulty};
  const mode: ScoreMode = opponent.kind === 'bot' ? 'bots' : 'h2h';
  const tasksFor = (side: SideSpec, offset: number): Task[] => Array.from({length: games}, (_, g) => {
    const agents = seatsOf(plan, g);
    return {id: offset + g, seed: seedOf(plan, g), owner: [0, 1, 2, 3].map(s => agents.includes(s) ? 0 : 1), sides: [side, opponent], forceHero, ...limits};
  });
  const baseline = flag('--baseline') && policyArg !== 'bot';
  // --compare-nosearch: the same games with the policy side without search (paired difference of the search).
  const noSearch = flag('--compare-nosearch') && !!(searchMs || searchOptions.sims);
  const tasks = [...tasksFor(sideFor(policyArg, searchMs), 0), ...(baseline ? tasksFor(sideFor('bot'), games) : []), ...(noSearch ? tasksFor(sideFor(policyArg), 2 * games) : [])];
  const started = Date.now(), tty = process.stderr.isTTY;
  const results = await runTasks(tasks, jobs, tty ? (done, total) => process.stderr.write('\r' + done + '/' + total + ' games') : undefined);
  if (tty) process.stderr.write('\r');
  const wall = (Date.now() - started) / 1000;
  const extra = (side: SideSpec, rs: GameResult[]) => ({
    policy: side.kind === 'policy' ? side.file : side.kind, opponent: opponent.name, difficulty, mode: side.kind === 'policy' ? (sample ? 'sample' : 'greedy') : side.kind, temperature,
    seed, layouts: plan.layouts, scheme: plan.scheme, maxDecisions: limits.maxDecisions,
    ...(side.search || opponent.search ? {search: searchSummary(rs, 0), opponentSearch: searchSummary(rs, 1)} : {}),
    ...(forceHero ? {forceHero: {hero: heroName(forceHero), games: rs.filter(r => r.owner.some((o, i) => o === 0 && r.heroes[i] === heroName(forceHero))).length,
      rate: round(mean(rs.map(r => +r.owner.every((o, i) => o !== 0 || r.heroes[i] === heroName(forceHero)))))}} : {}),
  });
  const agentResults = results.slice(0, games), s = {...summarize(agentResults, mode, extra(sideFor(policyArg, searchMs), agentResults)), seconds: round(wall, 1), jobs};
  let out: Record<string, unknown> = s, text = '';
  const head = (x: Summary & {policy?: unknown}) => (x.policy) + ' vs ' + opponent.name + ': ' + x.games + ' games (' + x.complete + ' complete, ' + x.truncated + ' truncated, ' + x.stalled + ' stalled), ' +
    x.decisionsPerGame + ' decisions/game, fair win ' + pct(x.fairWinRate) + '%';
  text += head(s) + ', margin in complete games ' + signed(s.completeMargin) + '±' + s.completeMarginSE + ', ' + s.secondsPerGame + ' s/game, ' + wall.toFixed(1) + ' s on ' + jobs + ' jobs\n' + summaryTable(s) + '\n';
  if (baseline) {
    const baseResults = results.slice(games, 2 * games), b = summarize(baseResults, mode, extra(sideFor('bot'), baseResults)), d = compare(agentResults, baseResults, mode);
    out = {...s, baseline: b, diff: d};
    text += '\nbaseline: ' + head(b) + '\n' + summaryTable(b) + '\n\npolicy minus bot (Δ: win points and fame margin; seats paired by seed, heroes unpaired)\n' + compareTable(s, b, d) + '\n';
  }
  if (noSearch) {
    const plainAt = baseline ? 2 * games : games, plain = results.slice(plainAt, plainAt + games), b = summarize(plain, mode, extra(sideFor(policyArg), plain)), d = compare(agentResults, plain, mode);
    out = {...out, noSearch: b, searchDiff: d};
    text += '\nwithout search: ' + head(b) + '\n' + summaryTable(b) + '\n\nsearch minus no search (same games; Δ: win points and fame margin; seats paired by seed)\n' + compareTable(s, b, d).replace('win% bot', 'win% plain') + '\n';
  }
  text += 'agent seats: ' + JSON.stringify(s.agentStyle) + '\nother seats: ' + JSON.stringify(s.botStyle);
  const searchLine = (name: string, x: ReturnType<typeof searchSummary> | undefined) => x ? '\nsearch (' + name + '): ' + x.decisions + ' decisions, ' + pct(x.searchedShare) + '% searched, ' + pct(x.changedShare) +
    '% of those changed; ms per decision mean ' + x.msMean + ', p50 ' + x.msP50 + ', p95 ' + x.msP95 + ', max ' + x.msMax + '; changed most: ' + JSON.stringify(x.changedByType) : '';
  const found = s as unknown as Record<string, ReturnType<typeof searchSummary> | undefined>;
  text += searchLine('policy side', found.search) + searchLine('vs side', found.opponentSearch);
  console.log(flag('--json') ? JSON.stringify(out) : text);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--worker')) await workerMain();
  else await main();
}

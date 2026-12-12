/**
 * League of Stormy Seas policies and built-in bots: who is stronger, with intervals. Each match plays two entrants
 * 2 vs 2 (each takes two seats; all 6 seat sets rotate on each seed, as rl/eval.ts --layout 2v2), on the same seeds
 * for every pair. A Bradley-Terry fit of the match scores gives an Elo-like rating with a 95% interval.
 * How to read it: rl/EVAL.md.
 *
 * Usage (from web/):
 *   node rl/league.ts A.json B.json ... [--bots 1,2,3,4] [--games 48] [--seed 1] [--jobs 6] [--greedy] [--json]
 *        [--swiss] [--rounds R]       Swiss pairing (automatic above 8 entrants): R rounds, neighbours in the current table meet
 *   node rl/league.ts --promote NEW.json --best BEST.json [--games 240] [--alpha 0.05] [--json]
 *        Promotion test: NEW beats BEST 2 vs 2 with one-sided p < alpha (seed blocks as the unit). Exit code 0 promote, 2 not.
 * Planning at play time (rl/search.ts): FILE@MS plays that file with MS per decision of search; --search MS is the default
 * for every file without @ (so --promote FILE@300 --best FILE tests the search against the same weights without it).
 * Entrants: weight files (rl/export.py JSON), "bot-dN" for the built-in bot of difficulty N (--bots adds them), "random".
 * Score: a game gives 1 to the side whose seat has the most fame (ties split); a truncated game (--max-decisions)
 * gives 0 to the side that made most of the last 200 decisions and 1 to the other; a stalled game 0.5 each.
 */
import { basename } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gameScore, planGames, pValue, runTasks, searchSummary, seatsOf, seedOf, stderr, wilson, type GameResult, type SideSpec, type Task } from './eval.ts';
import { policyFromJson, type PolicyJson } from './policy.ts';

export interface Entrant { name: string; side: SideSpec }
export interface Match { a: number; b: number; scores: number[]; blocks: number[]; truncated: number; stalled: number }

const ELO = 400 / Math.LN10;

/** spec FILE@MS: that policy with MS of planning at play time per decision (rl/search.ts); options.search: the default MS for files without @. */
export function entrant(spec: string, options: {sample: boolean; temperature: number; search?: number}): Entrant {
  const bot = /^bot-d(\d)$/.exec(spec);
  if (bot) return {name: spec, side: {kind: 'bot', difficulty: Number(bot[1]), name: spec}};
  if (spec === 'random') return {name: spec, side: {kind: 'random', difficulty: 4, name: spec}};
  const at = /^(.+)@(\d+)$/.exec(spec), file = at ? at[1] : spec, search = at ? Number(at[2]) : options.search ?? 0;
  policyFromJson(JSON.parse(readFileSync(file, 'utf8')) as PolicyJson);   // fail early on a file that does not fit encode.ts
  return {name: basename(file).replace(/\.json$/, '') + (search ? '@' + search : ''), side: {kind: 'policy', file, difficulty: 4, sample: options.sample, temperature: options.temperature, name: spec, ...(search ? {search} : {})}};
}

/** The tasks of one match: games rounded up to whole blocks of 6 seat sets; seeds seed, seed+1, ... */
export function matchTasks(a: Entrant, b: Entrant, games: number, seed: number, limits: {maxDecisions: number; maxSteps: number; maxActions: number}, firstId = 0): Task[] {
  const plan = planGames(Math.ceil(games / 6) * 6, seed, [0, 1], true, 2);
  return Array.from({length: plan.games}, (_, g) => {
    const seats = seatsOf(plan, g);
    return {id: firstId + g, seed: seedOf(plan, g), owner: [0, 1, 2, 3].map(s => seats.includes(s) ? 0 : 1), sides: [a.side, b.side], ...limits};
  });
}

/** Score of side a per game, and per seed block (mean of its 6 seat sets). */
export function matchOf(a: number, b: number, results: GameResult[]): Match {
  const scores = results.map(r => gameScore(r, 'h2h')), bySeed = new Map<number, number[]>();
  results.forEach((r, i) => { const list = bySeed.get(r.seed) ?? []; list.push(scores[i]); bySeed.set(r.seed, list); });
  const blocks = [...bySeed.values()].map(list => list.reduce((s, x) => s + x, 0) / list.length);
  return {a, b, scores, blocks, truncated: results.filter(r => r.result === 'truncated').length, stalled: results.filter(r => r.result === 'stalled').length};
}

/** Solve A x = y (small dense, Gauss-Jordan with pivoting); returns A^-1 too. */
function invert(m: number[][]): number[][] {
  const n = m.length, a = m.map((row, i) => [...row, ...Array.from({length: n}, (_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c];
    for (let k = 0; k < 2 * n; k++) a[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = a[r][c]; for (let k = 0; k < 2 * n; k++) a[r][k] -= f * a[c][k]; }
  }
  return a.map(row => row.slice(n));
}

/**
 * Bradley-Terry fit: P(i beats j) = 1 / (1 + exp(theta_j - theta_i)), from fractional wins. The anchor's theta is 0.
 * A weak normal prior (sd 10 in theta, so about 4000 Elo) keeps an unbeaten entrant finite. SE from the observed information.
 */
export function bradleyTerry(count: number, matches: {a: number; b: number; wins: number; games: number}[], anchor = 0) {
  const theta = new Array(count).fill(0), prior = 1 / 100;
  const free = Array.from({length: count}, (_, i) => i).filter(i => i !== anchor);
  let cov: number[][] = [];
  for (let iter = 0; iter < 100; iter++) {
    const grad = new Array(count).fill(0), info = Array.from({length: count}, () => new Array(count).fill(0));
    for (let i = 0; i < count; i++) { grad[i] -= prior * theta[i]; info[i][i] += prior; }
    for (const {a, b, wins, games} of matches) {
      const p = 1 / (1 + Math.exp(theta[b] - theta[a])), w = games * p * (1 - p);
      grad[a] += wins - games * p; grad[b] -= wins - games * p;
      info[a][a] += w; info[b][b] += w; info[a][b] -= w; info[b][a] -= w;
    }
    cov = invert(free.map(i => free.map(j => info[i][j])));
    let step = 0;
    free.forEach((i, x) => { const d = free.reduce((s, j, y) => s + cov[x][y] * grad[j], 0); theta[i] += d; step = Math.max(step, Math.abs(d)); });
    if (step < 1e-9) break;
  }
  const se = new Array(count).fill(0);
  free.forEach((i, x) => { se[i] = Math.sqrt(cov[x][x]); });
  return {theta, se};
}

function pairings(order: number[], played: Set<string>): [number, number][] {
  const left = [...order], out: [number, number][] = [];
  while (left.length > 1) {
    const a = left.shift()!;
    let k = left.findIndex(b => !played.has(key(a, b)));
    if (k < 0) k = 0;
    out.push([a, left.splice(k, 1)[0]]);
  }
  return out;
}
const key = (a: number, b: number) => Math.min(a, b) + '-' + Math.max(a, b);

export async function runLeague(entrants: Entrant[], options: {games: number; seed: number; jobs: number; swiss: boolean; rounds: number; limits: {maxDecisions: number; maxSteps: number; maxActions: number}; progress?: (text: string) => void}) {
  const matches: Match[] = [], played = new Set<string>();
  const anchor = Math.max(0, entrants.findIndex(e => e.name === 'bot-d4'));
  const fit = () => {
    const rows = new Map<string, {a: number; b: number; wins: number; games: number}>();
    for (const m of matches) {
      const k = m.a + '-' + m.b, row = rows.get(k) ?? {a: m.a, b: m.b, wins: 0, games: 0};
      row.wins += m.scores.reduce((s, x) => s + x, 0); row.games += m.scores.length; rows.set(k, row);
    }
    return bradleyTerry(entrants.length, [...rows.values()], anchor);
  };
  const play = async (pairs: [number, number][]) => {
    const tasks: Task[] = [], index: [number, number, number, number][] = [];
    for (const [a, b] of pairs) {
      const list = matchTasks(entrants[a], entrants[b], options.games, options.seed, options.limits, tasks.length);
      index.push([a, b, tasks.length, list.length]); tasks.push(...list); played.add(key(a, b));
    }
    const results = await runTasks(tasks, options.jobs, (done, total) => options.progress?.(done + '/' + total + ' games'));
    for (const [a, b, start, n] of index) matches.push(matchOf(a, b, results.slice(start, start + n)));
  };
  if (!options.swiss) {
    const pairs: [number, number][] = [];
    for (let a = 0; a < entrants.length; a++) for (let b = a + 1; b < entrants.length; b++) pairs.push([a, b]);
    await play(pairs);
  } else {
    for (let round = 0; round < options.rounds; round++) {
      const {theta} = fit();
      const order = entrants.map((_, i) => i).sort((x, y) => theta[y] - theta[x] || x - y);
      await play(pairings(order, played));
    }
  }
  const {theta, se} = fit();
  const table = entrants.map((e, i) => {
    const mine = matches.filter(m => m.a === i || m.b === i);
    const games = mine.reduce((s, m) => s + m.scores.length, 0);
    const score = mine.reduce((s, m) => s + (m.a === i ? m.scores.reduce((x, y) => x + y, 0) : m.scores.length - m.scores.reduce((x, y) => x + y, 0)), 0);
    return {name: e.name, elo: Math.round(theta[i] * ELO), eloLo: Math.round((theta[i] - 1.96 * se[i]) * ELO), eloHi: Math.round((theta[i] + 1.96 * se[i]) * ELO), se: Math.round(se[i] * ELO), games, score: games ? +(score / games).toFixed(3) : null};
  }).sort((x, y) => y.elo - x.elo);
  const pairs = matches.map(m => {
    const wins = m.scores.reduce((s, x) => s + x, 0), [lo, hi] = wilson(wins, m.scores.length);
    return {a: entrants[m.a].name, b: entrants[m.b].name, games: m.scores.length, scoreA: +(wins / m.scores.length).toFixed(3), lo: +lo.toFixed(3), hi: +hi.toFixed(3), truncated: m.truncated, stalled: m.stalled};
  });
  return {anchor: entrants[anchor].name, table, pairs};
}

/** Promotion: NEW vs BEST, 2 vs 2. One-sided test of mean block score > 0.5 (a block = one seed, all 6 seat sets). */
export async function promote(next: Entrant, best: Entrant, options: {games: number; seed: number; jobs: number; alpha: number; limits: {maxDecisions: number; maxSteps: number; maxActions: number}}) {
  const results = await runTasks(matchTasks(next, best, options.games, options.seed, options.limits), options.jobs);
  const m = matchOf(0, 1, results), wins = m.scores.reduce((s, x) => s + x, 0), [lo, hi] = wilson(wins, m.scores.length);
  const mean = m.blocks.reduce((s, x) => s + x, 0) / m.blocks.length, se = stderr(m.blocks), z = (mean - 0.5) / se;
  const p = z > 0 ? pValue(z) / 2 : 1 - pValue(z) / 2;
  return {next: next.name, best: best.name, games: m.scores.length, blocks: m.blocks.length, score: +(wins / m.scores.length).toFixed(3), lo: +lo.toFixed(3), hi: +hi.toFixed(3),
    blockSE: +se.toFixed(4), p: +p.toFixed(4), alpha: options.alpha, promote: p < options.alpha, truncated: m.truncated, stalled: m.stalled,
    ...(next.side.search || best.side.search ? {search: searchSummary(results, 0), bestSearch: searchSummary(results, 1)} : {})};
}

function pad(rows: (string | number | null)[][]) {
  const cells = rows.map(row => row.map(c => c === null ? '-' : String(c)));
  const widths = cells[0].map((_, i) => Math.max(...cells.map(row => row[i].length)));
  return cells.map(row => row.map((c, i) => i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i])).join('  ')).join('\n');
}

async function main() {
  const argv = process.argv.slice(2);
  const valued = new Set(['--search', '--bots', '--games', '--seed', '--jobs', '--rounds', '--promote', '--best', '--alpha', '--temperature', '--max-decisions', '--max-steps', '--max-actions']);
  const arg = (name: string, fallback?: string) => { const i = argv.indexOf(name); return i < 0 ? fallback : argv[i + 1]; };
  const flag = (name: string) => argv.includes(name);
  const files = argv.filter((a, i) => !a.startsWith('--') && !valued.has(argv[i - 1]));
  const options = {sample: !flag('--greedy'), temperature: Number(arg('--temperature', '1')), search: Number(arg('--search', '0'))};
  const limits = {maxDecisions: Number(arg('--max-decisions', '4000')), maxSteps: Number(arg('--max-steps', '200000')), maxActions: Number(arg('--max-actions', '256'))};
  const seed = Number(arg('--seed', '1')), jobs = Number(arg('--jobs', '6'));
  const tty = process.stderr.isTTY, progress = tty ? (text: string) => process.stderr.write('\r' + text) : undefined;
  if (arg('--promote')) {
    const r = await promote(entrant(arg('--promote')!, options), entrant(arg('--best')!, options), {games: Number(arg('--games', '240')), seed, jobs, alpha: Number(arg('--alpha', '0.05')), limits});
    console.log(flag('--json') ? JSON.stringify(r) : r.next + ' vs ' + r.best + ' (2 vs 2, ' + r.games + ' games, ' + r.blocks + ' seeds): score ' + (100 * r.score).toFixed(1) + '% [' + (100 * r.lo).toFixed(1) + ', ' + (100 * r.hi).toFixed(1) + '], one-sided p = ' + r.p + ' -> ' + (r.promote ? 'PROMOTE' : 'keep ' + r.best) + (r.truncated ? ' (' + r.truncated + ' truncated)' : ''));
    process.exit(r.promote ? 0 : 2);
  }
  const bots = (arg('--bots', '1,2,3,4') || '').split(',').filter(Boolean).map(d => 'bot-d' + d);
  const entrants = [...files, ...bots.filter(b => !files.includes(b))].map(spec => entrant(spec, options));
  if (entrants.length < 2) throw new Error('give at least two entrants');
  const swiss = flag('--swiss') || entrants.length > 8;
  const league = await runLeague(entrants, {games: Number(arg('--games', '48')), seed, jobs, swiss, rounds: Number(arg('--rounds', String(Math.ceil(Math.log2(entrants.length)) + 2))), limits, progress});
  if (tty) process.stderr.write('\r');
  if (flag('--json')) { console.log(JSON.stringify(league)); return; }
  console.log('Bradley-Terry rating (Elo scale, ' + league.anchor + ' = 0), 2 vs 2 matches' + (swiss ? ', Swiss' : ', round robin'));
  console.log(pad([['', 'elo', '95% CI', 'games', 'score%'], ...league.table.map((t, i) => [(i + 1) + '. ' + t.name, t.elo, t.eloLo + '..' + t.eloHi, t.games, t.score === null ? null : (100 * t.score).toFixed(1)])]));
  console.log('\nmatches (score of a, Wilson 95%)');
  console.log(pad([['a', 'b', 'games', 'score a%', '95% CI', 'trunc'], ...league.pairs.map(p => [p.a, p.b, p.games, (100 * p.scoreA).toFixed(1), (100 * p.lo).toFixed(1) + '..' + (100 * p.hi).toFixed(1), p.truncated])]));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();

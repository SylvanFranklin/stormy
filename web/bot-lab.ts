/**
 * Bot lab: run many all-bot games one after another and collect statistics. A development tool:
 * the server serves it only when STORMY_DEV_TOOLS is set (scripts/dev.js sets it). Each game runs
 * headless (scripts/bot-sim.js and sim.ts), with no server, so the lab never touches saved rooms.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { normalizeBotConfig, type BotConfig } from './src/bot-config.ts';
import { roomDirectory } from './storage.ts';

/** seed replays the game: scripts/bot-sim.js --seed N with the same settings. */
export interface BotLabGame { result: string; seed?: number; steps?: number; turn: number; phase: string; seconds: number; players: Record<string, unknown>[] }
/** A game still running: the last PROGRESS line of its simulation. game is its start number (1-based). */
export interface BotLabLive { game: number; turn?: number; phase?: string; seconds: number; players: {seat: number; color?: string; fame: number}[] }
export interface BotLabJob { id: number; status: 'running' | 'done' | 'cancelled' | 'interrupted'; started?: string; games: number; parallel: number; seconds: number; seats: BotConfig[]; heroes?: (string | null)[]; results: ((BotLabGame | {error: string}) & {game?: number})[]; live?: BotLabLive[] }

const DEFAULT_SECONDS = 600;
const webDir = fileURLToPath(new URL('.', import.meta.url));
// Runs are kept in a file, so they survive the restarts that node --watch makes when source files change.
// A run that was going when the server stopped is marked interrupted.
// The file sits beside the saved rooms (its name is not a room id, so rooms ignore it), so test servers keep their own.
const store = join(roomDirectory(process.env.STORMY_STATE || undefined), '.bot-lab.json'), KEEP = 30;
let jobs: BotLabJob[] = [];
try { jobs = JSON.parse(readFileSync(store, 'utf8')); for (const old of jobs) if (old.status === 'running') old.status = 'interrupted'; } catch {}
let job: BotLabJob | null = jobs.at(-1) ?? null, nextId = Math.max(0, ...jobs.map(old => old.id)) + 1;
// Live games change many times a second, so they stay in memory and are not saved.
/** Each seat of a run for the gallery: bot difficulty, hero color and mean final fame. */
function lineup(seats: BotConfig[], heroes: BotLabJob['heroes'], results: BotLabJob['results']) {
  const games = results.filter((game): game is BotLabGame & {game?: number} => !('error' in game));
  return seats.map((config, seat) => ({difficulty: config.difficulty, policy: config.policy, hero: (games.at(-1)?.players[seat]?.color as string | undefined) ?? heroes?.[seat] ?? null,
    fame: games.length ? games.reduce((sum, game) => sum + (Number(game.players[seat]?.fame) || 0), 0) / games.length : null}));
}
function persist() { try { writeFileSync(store, JSON.stringify(jobs.slice(-KEEP), (key, value) => key === 'live' ? undefined : value)); } catch (err) { console.error('Unable to save Bot lab runs:', err); } }
const children = new Set<ChildProcess>();
// A running game must not outlive the server that started it.
process.on('exit', () => { for (const child of children) child.kill(); });

/**
 * A worker: one bot-sim process (--serve) that plays the games sent to it one after another, so a
 * game does not pay for starting Node. live receives the game's PROGRESS lines while it runs.
 */
function startWorker(parallel: number) {
  // Node strips TypeScript types itself when it can, which runs faster than the tsx loader.
  const loader = process.features.typescript ? [] : ['--import', 'tsx'];
  const child = spawn(process.execPath, [...loader, 'scripts/bot-sim.js', '--serve'], {cwd: webDir, stdio: ['pipe', 'pipe', 'pipe'], env: {...process.env, STORMY_SIM_SLOTS: String(parallel)}});
  children.add(child);
  let pending: {live: BotLabLive; resolve: (result: BotLabGame | {error: string}) => void} | null = null, partial = '', errors = '';
  // A chunk can end mid-line.
  child.stdout!.on('data', data => {
    const lines = (partial + data).split('\n');
    partial = lines.pop()!;
    for (const line of lines) {
      if (!pending) continue;
      if (line.startsWith('PROGRESS ')) try { const {game: _game, ...progress} = JSON.parse(line.slice(9)); Object.assign(pending.live, progress); } catch {}
      if (line.startsWith('STATS ')) {
        const done = pending; pending = null;
        try { const {game: _game, ...result} = JSON.parse(line.slice(6)); done.resolve(result); } catch { done.resolve({error: 'Unreadable result'}); }
      }
    }
  });
  child.stderr!.on('data', data => { errors = (errors + data).slice(-2000); });
  child.on('close', () => { children.delete(child); pending?.resolve({error: errors.slice(-500) || 'The simulation stopped'}); pending = null; });
  return {
    play(request: {game: number; seconds: number; config: unknown}, live: BotLabLive) {
      return new Promise<BotLabGame | {error: string}>(resolve => {
        if (child.exitCode !== null || child.killed) return resolve({error: 'The simulation stopped'});
        pending = {live, resolve};
        child.stdin!.write(JSON.stringify(request) + '\n');
      });
    },
    stop() { child.stdin!.end(); },
  };
}
/** parallel workers take games until all have started; results keep finishing order. */
async function run(current: BotLabJob) {
  let started = 0;
  const config = {hostBot: current.seats[0], bots: current.seats.slice(1), heroes: current.heroes};
  const worker = async () => {
    const sim = startWorker(current.parallel);
    try {
      while (started < current.games && current.status === 'running') {
        const live: BotLabLive = {game: ++started, seconds: 0, players: []};
        (current.live ??= []).push(live);
        const result = await sim.play({game: live.game, seconds: current.seconds, config}, live);
        current.live = current.live.filter(other => other !== live);
        current.results.push({...result, game: live.game}); persist();
      }
    } finally { sim.stop(); }
  };
  await Promise.all(Array.from({length: current.parallel}, worker));
  if (current.status === 'running') current.status = 'done';
  current.live = [];
  persist();
}
const reply = (res: ServerResponse, status: number, body: unknown) => { res.writeHead(status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}); res.end(JSON.stringify(body)); };

/** GET: the current or last job. POST {games, seconds, seats}: start a job. DELETE: cancel it. */
export function botLab(req: IncomingMessage, res: ServerResponse) {
  // GET: the newest run (or ?id=N) and a short list of past runs.
  if (req.method === 'GET') {
    const id = Number(new URL(req.url || '', 'http://localhost').searchParams.get('id'));
    const chosen = id ? jobs.find(old => old.id === id) ?? null : job;
    return reply(res, 200, {job: chosen, runs: jobs.slice(-KEEP).reverse().map(({id, status, games, results, seats, heroes, started}) => ({id, status, games, done: results.length, seats: seats.length, started, lineup: lineup(seats, heroes, results)}))});
  }
  if (req.method === 'DELETE') { if (job?.status === 'running') { job.status = 'cancelled'; for (const child of children) child.kill(); persist(); } return reply(res, 200, {job}); }
  if (req.method !== 'POST') return reply(res, 405, {error: 'Method not allowed'});
  let body = '';
  req.on('data', chunk => { body += chunk; if (body.length > 16384) req.destroy(); });
  req.on('end', () => {
    if (job?.status === 'running') return reply(res, 409, {error: `run ${job.id} is still running (${job.results.length} of ${job.games} games); cancel it first`});
    let input: {games?: unknown; seconds?: unknown; seats?: unknown; heroes?: unknown};
    try { input = JSON.parse(body); } catch { return reply(res, 400, {error: 'Invalid JSON'}); }
    // A game ends at turn 12 or when it stalls; the time limit only stops a game that loops for good.
    const games = Number(input.games), seconds = input.seconds === undefined ? DEFAULT_SECONDS : Number(input.seconds);
    if (!Number.isInteger(games) || games < 1 || games > 1000) return reply(res, 400, {error: `games must be a whole number from 1 to 1000 (got ${JSON.stringify(input.games)})`});
    if (!Number.isInteger(seconds) || seconds < 10 || seconds > 900) return reply(res, 400, {error: `seconds must be a whole number from 10 to 900 (got ${JSON.stringify(input.seconds)})`});
    // As many workers as the machine has cores, less one for the server, and no more than there are games.
    const parallel = Math.max(1, Math.min(games, availableParallelism() - 1));
    if (!Array.isArray(input.seats) || input.seats.length < 2 || input.seats.length > 4) return reply(res, 400, {error: `seats must list 2 to 4 bot settings (got ${Array.isArray(input.seats) ? input.seats.length : typeof input.seats})`});
    job = {id: nextId++, status: 'running', started: new Date().toISOString(), games, parallel, seconds, seats: input.seats.map(normalizeBotConfig), heroes: Array.isArray(input.heroes) ? input.heroes.slice(0, input.seats.length).map(hero => typeof hero === 'string' ? hero : null) : undefined, results: []};
    jobs.push(job); persist();
    void run(job);
    reply(res, 202, {job});
  });
}

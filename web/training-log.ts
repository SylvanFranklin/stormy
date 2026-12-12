/**
 * Training tab of the Bot lab (development only): reads PPO updates from rl/runs/*.jsonl and Captain
 * generations from rl/runs/NAME/progress.jsonl. GET /api/dev/training lists the runs. ?name=RUN&from=N also sends
 * that run's rows from row N, so the page can poll and add only what is new.
 * POST {action: 'start', name, minutes, workers, botFraction, resume} starts rl/train.py (actor workers; botFraction is
 * its --bot-share, the share of games against built-in bots; the other options keep train.py's defaults); POST {action: 'stop'} asks it
 * to stop (SIGTERM: it finishes the update, saves the checkpoint and exports the JSON weights). One run at a time.
 * POST {action: 'export', name} exports the run's latest checkpoint now, for a bot to use while the run goes on.
 * The run is a detached process, so it keeps going when the dev server restarts; rl/runs/.active.json remembers it.
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';

const web = dirname(fileURLToPath(import.meta.url)), runsDirectory = join(web, 'rl', 'runs'), checkpoints = join(web, 'rl', 'checkpoints');
const activeFile = join(runsDirectory, '.active.json'), python = join(web, 'rl', '.venv', 'bin', 'python');

interface ActiveRun { name: string; pid: number; started: number; minutes: number; workers: number; botFraction: number; resumed: boolean }
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** The training run this server started, while its process lives. */
export function activeRun(): (ActiveRun & {stopping?: boolean}) | null {
  if (!existsSync(activeFile)) return null;
  try {
    const run = JSON.parse(readFileSync(activeFile, 'utf8'));
    if (alive(run.pid)) return run;
  } catch { /* a broken file: no run */ }
  rmSync(activeFile, {force: true});
  return null;
}

export function startTraining(options: {name?: unknown; minutes?: unknown; workers?: unknown; botFraction?: unknown; resume?: unknown}): ActiveRun {
  if (activeRun()) throw Error('A training run is already going. Stop it first.');
  const name = String(options.name || '').trim();
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(name)) throw Error('Give the run a name of letters, digits, - and _ (at most 40).');
  if (!existsSync(python)) throw Error('No Python environment in web/rl/.venv. Set it up: see web/rl/README.md.');
  const minutes = Math.max(0, Number(options.minutes) || 0), workers = Math.min(17, Math.max(1, Math.round(Number(options.workers) || 14)));
  const botFraction = Math.min(1, Math.max(0, Number(options.botFraction ?? 0.25))), checkpoint = join(checkpoints, name + '.pt');
  const resumed = !!options.resume && existsSync(checkpoint);
  const args = ['rl/train.py', '--name', name, '--workers', String(workers), '--bot-share', String(botFraction)];
  if (minutes) args.push('--minutes', String(minutes));
  if (resumed) args.push('--resume', checkpoint);
  mkdirSync(runsDirectory, {recursive: true});
  const out = openSync(join(runsDirectory, name + '.out'), 'a');
  // Workers save the room of each stalled or truncated game here, to find rule loops (rl/worker.ts).
  const child = spawn(python, args, {cwd: web, detached: true, stdio: ['ignore', out, out], env: {...process.env, STORMY_RL_DUMP_DIR: join(runsDirectory, name + '-dumps')}});
  closeSync(out);
  child.unref();
  const run = {name, pid: child.pid!, started: Date.now(), minutes, workers, botFraction, resumed};
  writeFileSync(activeFile, JSON.stringify(run));
  return run;
}

/** Export the run's latest checkpoint to JSON weights now, so a bot can use them while the run goes on. */
export function exportWeights(name: unknown): Promise<string> {
  const run = String(name || ''), checkpoint = join(checkpoints, run + '.pt');
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(run) || !existsSync(checkpoint)) return Promise.reject(Error('That run has no checkpoint yet (it saves every 10 updates).'));
  return new Promise((resolve, reject) => {
    const child = spawn(python, ['rl/export.py', checkpoint], {cwd: web, stdio: ['ignore', 'pipe', 'pipe']});
    let output = '';
    child.stdout.on('data', data => { output += data; }); child.stderr.on('data', data => { output += data; });
    child.on('close', code => code === 0 ? resolve(run) : reject(Error('Export failed: ' + output.trim().split('\n').at(-1))));
  });
}

export function stopTraining() {
  const run = activeRun();
  if (!run) return false;
  process.kill(run.pid, 'SIGTERM');
  writeFileSync(activeFile, JSON.stringify({...run, stopping: true}));
  return true;
}

// A slash keeps Captain run ids distinct from PPO checkpoint names. The directory is always one component.
const captainRun = /^captain\/([A-Za-z0-9_-]+)$/;
const captainLog = (run: string) => join(runsDirectory, run, 'progress.jsonl');

/** The published runs are also available on checkouts without the local training files. */
function publishedRuns() {
  const file = join(web, 'rl', 'captain-history.csv');
  const runs = new Map<string, Record<string, unknown>[]>();
  if (!existsSync(file)) return runs;
  // Generated numeric columns and short run ids, with no quoted values.
  const [keys, ...rows] = readFileSync(file, 'utf8').trim().split(/\r?\n/).map(line => line.split(','));
  for (const row of rows) {
    const get = (key: string) => row[keys.indexOf(key)];
    const name = get('Run'), seats = Number(get('Ships')), exits = Number(get('Board exits'));
    if (!runs.has(name)) runs.set(name, []);
    runs.get(name)!.push({gen: Number(get('Generation')), complete: Number(get('Games completed')), seats, exits,
      stayed: seats - exits, exitRate: exits / seats, hospitality: Number(get('Hospitality choices')),
      diplomacy: Number(get('Diplomacy choices')), sack: Number(get('Sack choices')), challenges: Number(get('Challenges issued'))});
  }
  return runs;
}
let published: ReturnType<typeof publishedRuns> | undefined;

export function trainingRuns() {
  const files = existsSync(runsDirectory) ? readdirSync(runsDirectory, {withFileTypes: true}) : [];
  const runs = files.filter(f => f.isFile() && f.name.endsWith('.jsonl')).map(({name}) => {
    const info = statSync(join(runsDirectory, name));
    const run = name.slice(0, -'.jsonl'.length);
    return {name: run, modified: info.mtimeMs, bytes: info.size, checkpoint: existsSync(join(checkpoints, run + '.pt')), weights: existsSync(join(checkpoints, run + '.json'))};
  });
  const names = new Set((published ??= publishedRuns()).keys());
  for (const entry of files) {
    if (entry.isDirectory() && captainRun.test('captain/' + entry.name) && existsSync(captainLog(entry.name)))
      names.add(entry.name);
  }
  for (const name of names) {
    const info = statSync(captainLog(name), {throwIfNoEntry:false});
    runs.push({name: 'captain/' + name, modified: info?.mtimeMs ?? 0, bytes: info?.size ?? 0, checkpoint:false, weights:false});
  }
  return runs.sort((a, b) => b.modified - a.modified);
}

export function trainingRows(name: string, from = 0): Record<string, unknown>[] {
  const captain = captainRun.exec(name)?.[1];
  const file = captain ? captainLog(captain) : join(runsDirectory, basename(name) + '.jsonl');
  if (!existsSync(file)) return captain ? (published ??= publishedRuns()).get(captain)?.slice(from) ?? [] : [];
  const rows: Record<string, unknown>[] = [];
  const lines = readFileSync(file, 'utf8').split('\n');
  for (let index = from; index < lines.length; index++) {
    if (!lines[index].trim()) continue;
    try { rows.push(JSON.parse(lines[index])); } catch { break; } // a line the trainer is still writing
  }
  return rows;
}

/**
 * Play style of a run's best weights (rl/behavior.ts against built-in bots): where the fame comes from, trial combat,
 * alliances and sacks. Kept in rl/runs/NAME-style.json and played again in the background (2 jobs, low priority) when
 * the weights are newer than it, at most every 10 minutes.
 */
const styleJobs = new Map<string, number>();
export function trainingStyle(name: string) {
  if (captainRun.test(name)) return {refreshing:false};
  const run = basename(name), file = join(runsDirectory, run + '-style.json');
  const weights = [run + '-best.json', run + '.json'].map(f => join(checkpoints, f)).find(existsSync);
  let style: {generated: number; weights: string; profile: unknown} | null = null;
  try { if (existsSync(file)) style = JSON.parse(readFileSync(file, 'utf8')); } catch { style = null; }
  const stale = !!weights && (!style || statSync(weights).mtimeMs > style.generated);
  if (weights && stale && !styleJobs.has(run) && Date.now() - (style?.generated ?? 0) > 10 * 60_000) {
    styleJobs.set(run, Date.now());
    const games = 32, started = Date.now();
    const child = spawn('nice', ['-n', '15', process.execPath, 'rl/behavior.ts', '--policy', weights, '--mode', 'bots', '--games', String(games), '--jobs', '2', '--seed', '500'], {cwd: web, stdio: ['ignore', 'pipe', 'ignore']});
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.on('close', code => {
      styleJobs.delete(run);
      if (code !== 0) return;
      try { writeFileSync(file, JSON.stringify({generated: started, weights: basename(weights), games, profile: JSON.parse(output)})); } catch { /* a broken profile: try again later */ }
    });
  }
  return style ? {...style, refreshing: styleJobs.has(run)} : {refreshing: styleJobs.has(run)};
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
}

export function trainingLog(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const request = JSON.parse(body || '{}');
        if (request.action === 'start') send(res, 200, {active: startTraining(request)});
        else if (request.action === 'stop') send(res, 200, {stopped: stopTraining(), active: activeRun()});
        else if (request.action === 'export') exportWeights(request.name).then(name => send(res, 200, {exported: name}), err => send(res, 409, {error: err.message}));
        else send(res, 400, {error: 'Unknown action: send start or stop.'});
      } catch (err) { send(res, 409, {error: (err as Error).message}); }
    });
    return;
  }
  if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
  const url = new URL(req.url || '/', 'http://localhost'), name = url.searchParams.get('name');
  if (url.searchParams.has('style')) { send(res, 200, name ? trainingStyle(name) : {}); return; }
  send(res, 200, {now: Date.now(), active: activeRun(), runs: trainingRuns(), rows: name ? trainingRows(name, Math.max(0, Number(url.searchParams.get('from')) || 0)) : []});
}

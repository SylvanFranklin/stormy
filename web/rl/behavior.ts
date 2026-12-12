/**
 * Behavior profile of a trained policy: plays games and records every decision of every seat, then compares the
 * policy's choices with the built-in bot's (action types per game, encounter choices, hero picks, fame sources,
 * decision entropy, repeated actions).
 *
 *   node rl/behavior.ts --policy FILE [--mode bots|self|mixed] [--games 100] [--seed 1] [--jobs 8] [--greedy] [--out FILE.json]
 *
 * bots: one policy seat (rotating) and 3 built-in bots; self: 4 policy seats; mixed: 2 policy seats and 2 bots.
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { SimGame, agentTurns } from '../sim.ts';
import { playerFame, helenFame, fameBreakdown, type FameBreakdown } from '../src/fame.ts';
import { botActions } from '../src/bot.ts';
import { beliefs, type HelenMemory } from '../src/bot-helen.ts';
import { botPreset } from '../src/bot-config.ts';
import { heroes } from '../src/heroes.ts';
import { palaces } from '../src/palaces.ts';
import { seededRandom } from '../src/random.ts';
import { Policy, policyFromJson, type PolicyJson } from './policy.ts';
import type { RoomAction } from '../contracts.ts';

interface Task { id: number; seed: number; owner: number[]; file: string; difficulty: number; greedy: boolean; max: number }
interface Decision { seat: number; agent: boolean; key: string; type: string; n: number; ent: number; p: number; turn: number; repeat: number }

const seatsOf = (sim: SimGame) => sim.room.lobby!.seats;
const heroName = (color?: string) => heroes.find(h => h.color === color)?.name ?? '?';
let policy: Policy | null = null;

/** A short name for an action: its type and its main choice fields. */
function keyOf(a: RoomAction): string {
  const x = a as Record<string, unknown>, parts = [a.type];
  for (const f of ['choice', 'action', 'hero', 'palace', 'palaceId', 'oracle', 'response', 'kind', 'mode'])
    if (typeof x[f] === 'string' || typeof x[f] === 'number' || typeof x[f] === 'boolean') parts.push(f + '=' + x[f]);
  for (const f of ['card', 'cardId', 'theme'])
    if (typeof x[f] === 'string') parts.push(f + '=' + String(x[f]).replace(/^.*\/\d+-/, '').replace(/\.webp$/, ''));
  return parts.join(' ');
}

function play(task: Task) {
  policy ??= policyFromJson(JSON.parse(readFileSync(task.file, 'utf8')) as PolicyJson);
  const {seed, owner} = task;
  const cfg = (s: number) => { const p = botPreset(task.difficulty); return owner[s] === 1 ? p : {...p, helenMemory: 2}; };
  const sim = new SimGame({seed, hostBot: cfg(0), bots: [cfg(1), cfg(2), cfg(3)], autoCargo: true});
  const random = seededRandom(seed * 31 + 7 + owner.reduce((k, o, s) => k + o * (s + 1) * 1009, 0));
  const log: Decision[] = [], last: string[][] = [[], [], [], []];
  const turn = () => (sim.room.game as {turn?: number} | null)?.turn ?? 0;
  const note = (seat: number, agent: boolean, a: RoomAction, n: number, ent: number, p: number) => {
    const key = keyOf(a), mem = last[seat];
    const repeat = mem.filter(k => k === key).length;
    mem.push(key); if (mem.length > 12) mem.shift();
    log.push({seat, agent, key, type: a.type, n, ent, p, turn: turn(), repeat});
  };
  let total = 0, result = 'complete';
  // Trial combat per seat: meetings, challenges made, challenges declined, combats, wins and losses (from the meeting's stages).
  const trial = seatsOf(sim).map(() => ({meetings: 0, challenges: 0, declined: 0, combats: 0, wins: 0, losses: 0}));
  const seatOf = (color: string) => sim.room.lobby!.seats.findIndex(s => s.color === color);
  let prev: {key: string; stage: string; result: boolean} | null = null;
  // The turn each seat first knows which token is the real Helen (shown, or deduced: only one is real), and first carries it.
  const helen = seatsOf(sim).map(() => ({known: null as number | null, aboard: null as number | null}));
  const watchHelen = () => {
    const g = sim.room.game;
    if (!g?.helens) return;
    seatsOf(sim).forEach((seat, s) => {
      const h = helen[s];
      if (h.known === null) {
        const memory = (seat.botMemory as {helen?: HelenMemory} | undefined)?.helen;
        if ([...beliefs(g, memory, 2).values()].includes('helen') || g.helens.some(t => t.owner && t.faceUp && t.identity === 'helen')) h.known = g.turn ?? 0;
      }
      if (h.aboard === null && g.helens.some(t => t.owner === seat.color && t.identity === 'helen')) { h.aboard = g.turn ?? 0; h.known ??= g.turn ?? 0; }
    });
  };
  const act = sim.act.bind(sim);
  sim.act = (i, a, o) => {
    const done = act(i, a, o), m = sim.room.game?.trialMeeting;
    if (done) watchHelen();
    if (done && a.type === 'trial-challenge-response' && (a as {choice?: string}).choice === 'decline') trial[i].declined++;
    if (done && m) {
      const key = m.players.join('>') + ':' + m.route.join(','), [x, y] = m.players.map(seatOf);
      if (prev?.key !== key) { for (const s of [x, y]) if (s >= 0) trial[s].meetings++; prev = {key, stage: '', result: false}; }
      if (m.stage !== prev.stage) {
        if (m.stage === 'challenge' && m.challenger) trial[seatOf(m.challenger)].challenges++;
        if (m.stage === 'combat') for (const s of [x, y]) if (s >= 0) trial[s].combats++;
        prev.stage = m.stage;
      }
      const advanced = sim.room.trialCombat, winner = m.simple?.result ? m.simple.result.winner : advanced?.outcome ? (advanced.winner === 0 || advanced.winner === 1 ? m.players[advanced.winner] : null) : undefined;
      if (winner !== undefined && !prev.result) { prev.result = true; if (winner) { trial[seatOf(winner)].wins++; trial[seatOf(m.players.find(c => c !== winner)!)].losses++; } }
    } else if (done) prev = null;
    return done;
  };
  for (;;) {
    sim.settle();
    if (sim.complete) break;
    if (total >= task.max || sim.steps >= 200000) { result = 'truncated'; break; }
    const deciding = sim.deciding();
    let moved = false;
    for (const i of deciding) {
      if (owner[i] !== 1) continue;
      const seat = sim.room.lobby!.seats[i];
      const legalN = sim.agentActions(i).length;
      for (const a of botActions(sim.room, seat.color, i, seat.botConfig, seat)) if (sim.act(i, a)) { if (legalN > 1) note(i, false, a, legalN, NaN, NaN); sim.steps++; moved = true; break; }
      if (moved) break;
    }
    if (!moved) {
      for (const {seat: i, legal} of agentTurns(deciding.filter(i => owner[i] !== 1), i => sim.agentActions(i))) {
        let choice = 0;
        if (legal.length > 1) {
          total++;
          const {logits} = policy.scoreActions(sim.room, i, legal, 256);
          let mx = -Infinity; for (const l of logits) mx = Math.max(mx, l);
          const e = Array.from(logits, l => Math.exp(l - mx)), z = e.reduce((a, b) => a + b, 0), pr = e.map(v => v / z);
          if (task.greedy) choice = pr.indexOf(Math.max(...pr));
          else { let r = random(); choice = pr.length - 1; for (let k = 0; k < pr.length; k++) { r -= pr[k]; if (r <= 0) { choice = k; break; } } }
          const ent = -pr.reduce((s, q) => s + (q > 0 ? q * Math.log(q) : 0), 0);
          note(i, true, legal[choice], legal.length, ent, pr[choice]);
        }
        moved = sim.act(i, legal[choice]);
        if (moved) { sim.steps++; break; }
      }
    }
    if (moved) continue;
    if (!sim.botMove()) { result = 'stalled'; break; }
    sim.steps++;
  }
  const g = sim.room.game!, seats = sim.room.lobby!.seats;
  const out = seats.map((s, i) => {
    const p = g.players?.[s.color] as Record<string, unknown> | undefined;
    const cargo = (p?.cargo as {slot?: string; kind?: string}[] | undefined) || [];
    return {seat: i, agent: owner[i] !== 1, hero: heroName(s.color), fame: playerFame(sim.room, s.color), helenFame: helenFame(sim.room, s.color),
      sacked: palaces.filter(x => g.sackedPalaces?.[x.id]?.includes(s.color)).length,
      alliances: palaces.filter(x => g.alliances?.[x.id]?.includes(s.color)).length,
      gifts: cargo.filter(c => c.slot && c.kind !== 'damage' && c.kind !== 'expert').length,
      damage: cargo.filter(c => c.kind === 'damage').length,
      wrecked: !!p?.shipwrecked, sources: fameBreakdown(sim.room, s.color), trial: trial[i],
      helenKnownTurn: helen[i].known, helenAboardTurn: helen[i].aboard, helenAtEnd: (g.helens || []).some(t => t.owner === s.color && t.identity === 'helen')};
  });
  return {id: task.id, seed, result, turns: turn(), seats: out, log};
}

async function run(tasks: Task[], jobs: number) {
  const results: ReturnType<typeof play>[] = [];
  let next = 0;
  const self = fileURLToPath(import.meta.url);
  await Promise.all(Array.from({length: Math.min(jobs, tasks.length)}, () => new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [...process.execArgv, self, '--worker'], {stdio: ['pipe', 'pipe', 'inherit']});
    let buf = '';
    const feed = () => { if (next >= tasks.length) { child.stdin.end(); return; } child.stdin.write(JSON.stringify(tasks[next++]) + '\n'); };
    child.stdout.on('data', d => { buf += d; let k; while ((k = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, k); buf = buf.slice(k + 1); if (line.startsWith('{')) { results.push(JSON.parse(line)); process.stderr.write('.'); feed(); } } });
    child.on('exit', c => c === 0 ? resolve() : reject(new Error('worker exit ' + c)));
    feed();
  })));
  return results.sort((a, b) => a.id - b.id);
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const sources = (seats: {sources: FameBreakdown}[]) => {
  const out: Record<string, number> = {};
  for (const s of seats) for (const [k, v] of Object.entries(s.sources)) out[k] = (out[k] || 0) + v;
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, r3(v / Math.max(1, seats.length))]));
};
function profile(games: ReturnType<typeof play>[]) {
  const side = (agent: boolean) => {
    const seatGames = games.flatMap(g => g.seats.filter(s => s.agent === agent).map(s => ({g, s})));
    const n = seatGames.length, decs = games.flatMap(g => g.log.filter(d => d.agent === agent));
    const byType: Record<string, number> = {}, byKey: Record<string, number> = {}, entType: Record<string, [number, number]> = {};
    for (const d of decs) {
      byType[d.type] = (byType[d.type] || 0) + 1;
      if (/palace-action|pick-hero|choose-oracle|swap|play-|cancel-with|trial-meeting|choose-hostage|pay-hostage|dedicate|useful-contact|kothars/.test(d.type)) byKey[d.key] = (byKey[d.key] || 0) + 1;
      if (agent) { const e = entType[d.type] ??= [0, 0]; e[0] += d.ent; e[1]++; }
    }
    const per = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, r3(v / n)]));
    const wins = seatGames.filter(({g, s}) => s.fame === Math.max(...g.seats.map(x => x.fame))).length;
    const avg = (f: (s: typeof seatGames[number]['s']) => number) => r3(seatGames.reduce((t, x) => t + f(x.s), 0) / n);
    const heroesPicked: Record<string, number> = {};
    for (const {s} of seatGames) heroesPicked[s.hero] = (heroesPicked[s.hero] || 0) + 1;
    const winHero: Record<string, string> = {};
    for (const h of Object.keys(heroesPicked)) { const xs = seatGames.filter(x => x.s.hero === h); winHero[h] = xs.length + ' games, win ' + r3(xs.filter(({g, s}) => s.fame === Math.max(...g.seats.map(y => y.fame))).length / xs.length); }
    const repeats = decs.filter(d => d.repeat >= 3);
    const repKeys: Record<string, number> = {};
    for (const d of repeats) repKeys[d.key] = (repKeys[d.key] || 0) + 1;
    return {seatGames: n, winRate: r3(wins / n), fame: avg(s => s.fame), helenFame: avg(s => s.helenFame), nonHelenFame: avg(s => s.fame - s.helenFame),
      sacked: avg(s => s.sacked), alliances: avg(s => s.alliances), gifts: avg(s => s.gifts), damage: avg(s => s.damage), wrecked: avg(s => +s.wrecked),
      decisionsPerGame: r3(decs.length / n), heroes: winHero,
      // Mean fame per source, and the same for the winners only (which sources win games).
      fameSources: sources(seatGames.map(x => x.s)),
      winnerFameSources: sources(seatGames.filter(({g, s}) => s.fame === Math.max(...g.seats.map(y => y.fame))).map(x => x.s)),
      // Helen: share of seats that ever knew which token is real or carried it, the mean turn of that (over those seats), and who ends with it.
      helen: (() => {
        const known = seatGames.filter(x => x.s.helenKnownTurn != null), aboard = seatGames.filter(x => x.s.helenAboardTurn != null);
        const mean = (xs: typeof seatGames, f: (s: typeof seatGames[number]['s']) => number) => xs.length ? r3(xs.reduce((t, x) => t + f(x.s), 0) / xs.length) : null;
        return {knownShare: r3(known.length / n), knownTurn: mean(known, s => s.helenKnownTurn!), aboardShare: r3(aboard.length / n), aboardTurn: mean(aboard, s => s.helenAboardTurn!),
          atEndShare: avg(s => +s.helenAtEnd)};
      })(),
      trialPerGame: Object.fromEntries((['meetings', 'challenges', 'declined', 'combats', 'wins', 'losses'] as const).map(k => [k, avg(s => s.trial[k])])),
      typesPerGame: per(byType), choicesPerGame: per(byKey),
      repeatShare: r3(repeats.length / Math.max(1, decs.length)), repeatedPerGame: per(repKeys),
      entropyByType: agent ? Object.fromEntries(Object.entries(entType).sort((a, b) => b[1][1] - a[1][1]).map(([k, [s, c]]) => [k, r3(s / c)])) : undefined,
      lowConfidenceShare: agent ? r3(decs.filter(d => d.p < 0.5).length / Math.max(1, decs.length)) : undefined};
  };
  return {games: games.length, results: Object.fromEntries(['complete', 'truncated', 'stalled'].map(k => [k, games.filter(g => g.result === k).length])),
    turns: r3(games.reduce((t, g) => t + g.turns, 0) / games.length), agent: side(true), bot: games.some(g => g.seats.some(s => !s.agent)) ? side(false) : null};
}

async function main() {
  const arg = (name: string, d?: string) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : d; };
  const mode = arg('--mode', 'bots')!, games = Number(arg('--games', '100')), seed = Number(arg('--seed', '1')), jobs = Number(arg('--jobs', '8'));
  const layouts = mode === 'self' ? [[0, 0, 0, 0]] : mode === 'mixed' ? [[0, 1, 0, 1], [1, 0, 1, 0], [0, 0, 1, 1], [1, 1, 0, 0]] : [0, 1, 2, 3].map(a => [0, 1, 2, 3].map(s => s === a ? 0 : 1));
  const tasks: Task[] = Array.from({length: games}, (_, id) => ({id, seed: seed + Math.floor(id / layouts.length), owner: layouts[id % layouts.length],
    file: arg('--policy')!, difficulty: Number(arg('--difficulty', '4')), greedy: process.argv.includes('--greedy'), max: 4000}));
  const results = await run(tasks, jobs);
  const out = arg('--out');
  if (out) writeFileSync(out, JSON.stringify(results));
  console.log(JSON.stringify(profile(results), null, 1));
}

if (process.argv.includes('--worker')) {
  for await (const line of createInterface({input: process.stdin})) if (line.trim()) process.stdout.write(JSON.stringify(play(JSON.parse(line))) + '\n');
} else await main();

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ACTION_DIM, STATE_DIM } from '../rl/encode.ts';
import { compare, gameScore, injected, planGames, playGame, seatsOf, seedOf, summarize, wilson } from '../rl/eval.ts';
import { bradleyTerry } from '../rl/league.ts';

// A small network with random weights, in the format rl/export.py writes.
const folder = mkdtempSync(join(tmpdir(), 'stormy-eval-'));
const weights = join(folder, 'tiny.json');
{
  let seed = 11;
  const tensor = (shape) => {
    const values = new Float32Array(shape.reduce((a, b) => a * b, 1)).map(() => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 0.2; });
    return {shape, data: Buffer.from(values.buffer).toString('base64')};
  };
  const layer = (name, out, inp) => ({[name + '.weight']: tensor([out, inp]), [name + '.bias']: tensor([out])});
  const hidden = 8, emb = 4;
  const tensors = {...layer('state_net.0', hidden, STATE_DIM), ...layer('state_net.2', hidden, hidden), ...layer('action_net.0', emb, ACTION_DIM), ...layer('action_net.2', emb, emb),
    ...layer('value_net.0', hidden, hidden), ...layer('value_net.2', 1, hidden), ...layer('query', emb, hidden), ...layer('join', emb, hidden), ...layer('score', 1, emb)};
  writeFileSync(weights, JSON.stringify({format: 'stormy-policy-1', config: {state_dim: STATE_DIM, action_dim: ACTION_DIM, hidden, emb, layers: 2}, tensors}));
}
const cwd = new URL('..', import.meta.url).pathname;
const evalJson = (...args) => {
  const out = JSON.parse(execFileSync(process.execPath, [...process.execArgv, 'rl/eval.ts', '--policy', weights, '--json', ...args], {cwd, encoding: 'utf8'}));
  for (const key of ['seconds', 'secondsPerGame', 'jobs']) delete out[key];
  return out;
};
const limits = {maxDecisions: 4000, maxSteps: 200000, maxActions: 256};
const result = (fields) => ({id: 0, seed: 1, owner: [0, 1, 1, 1], fame: [10, 5, 5, 5], heroes: ['Paris', 'Odysseus', 'Menelaos', 'Talthybius'], result: 'complete', decisions: [3, 0], stallSeat: -1, steps: 1, seconds: 0,
  detail: Array(4).fill({sacked: 0, alliances: 0, gifts: 0, helen: false, wrecked: false}), ...fields});

test('the same seed plays the same games, also with another number of jobs', () => {
  const one = evalJson('--games', '4', '--rotate', '--seed', '5', '--jobs', '1');
  const two = evalJson('--games', '4', '--rotate', '--seed', '5', '--jobs', '2');
  assert.deepEqual(two, one);
  assert.equal(one.complete + one.truncated + one.stalled, 4);
});

test('--json has every field of SPEC "Fixed interfaces"', () => {
  const out = evalJson('--games', '2', '--rotate', '--baseline', '--force-hero', 'Paris', '--greedy', '--max-decisions', '400');
  for (const key of ['games', 'winRate', 'winLo', 'winHi', 'completeWinRate', 'complete', 'truncated', 'stalled', 'agentFame', 'botFame', 'decisionsPerGame', 'byHero', 'margin', 'marginSE', 'bySeat'])
    assert.ok(key in out, key);
  for (const hero of Object.values(out.byHero)) for (const key of ['games', 'winRate', 'fame', 'margin']) assert.ok(key in hero, key);
  assert.ok(out.winLo <= out.winRate && out.winRate <= out.winHi);
  assert.equal(out.mode, 'greedy');
  assert.equal(out.forceHero.hero, 'Paris');
  assert.equal(out.baseline.games, 2);
  assert.ok('all' in out.diff && 'byHero' in out.diff);
});

test('rotation gives each seat equally often, and each seed all four seats', () => {
  const plan = planGames(12, 7, [0], true);
  const seats = [0, 0, 0, 0];
  for (let g = 0; g < 12; g++) seats[seatsOf(plan, g)[0]]++;
  assert.deepEqual(seats, [3, 3, 3, 3]);
  for (let block = 0; block < 3; block++)
    assert.deepEqual([0, 1, 2, 3].map(k => seatsOf(plan, block * 4 + k)[0]).sort(), [0, 1, 2, 3]), assert.ok([0, 1, 2, 3].every(k => seedOf(plan, block * 4 + k) === 7 + block));
  assert.equal(planGames(12, 1, [0, 1], true, 2).layouts.length, 6);
  assert.deepEqual(planGames(4, 1, [2], false).layouts, [[2]]);
});

test('a policy that stalls the game is scored as a loss, even when it leads', () => {
  // The stub always plays the first legal action; the decision cap truncates the game.
  injected.set('stub', {choose: () => 0});
  const r = playGame({id: 0, seed: 3, owner: [0, 1, 1, 1], sides: [{kind: 'policy', file: 'stub', difficulty: 4}, {kind: 'bot', difficulty: 4}], ...limits, maxDecisions: 5});
  assert.equal(r.result, 'truncated');
  assert.equal(r.stallSeat, 0);
  assert.equal(gameScore(r, 'bots'), 0);
  const leading = result({result: 'truncated', stallSeat: 0, fame: [200, 5, 5, 5]});
  assert.equal(gameScore(leading, 'bots'), 0);
  assert.equal(gameScore(result({result: 'stalled', fame: [200, 5, 5, 5]}), 'bots'), 0);
  assert.equal(gameScore(result({}), 'bots'), 1);
  // Head to head: the side that stalls loses, the other side wins.
  assert.equal(gameScore(result({result: 'truncated', stallSeat: 2}), 'h2h'), 1);
  const s = summarize([leading, result({})], 'bots');
  assert.equal(s.winRate, 0.5);
  assert.equal(s.completeWinRate, 1);
  assert.deepEqual([s.complete, s.truncated, s.stalled], [1, 1, 0]);
});

test('Wilson interval', () => {
  const [lo, hi] = wilson(30, 100);
  assert.ok(Math.abs(lo - 0.2189) < 1e-3 && Math.abs(hi - 0.3958) < 1e-3, lo + ' ' + hi);
  assert.deepEqual(wilson(0, 0), [0, 1]);
  const [zlo, zhi] = wilson(0, 10);
  assert.equal(zlo, 0);
  assert.ok(Math.abs(zhi - 0.2775) < 1e-3);
});

test('the baseline difference is paired by game', () => {
  const agent = [result({}), result({id: 1, fame: [1, 5, 5, 5]})], base = [result({fame: [1, 5, 5, 5]}), result({id: 1, fame: [1, 5, 5, 5]})];
  const d = compare(agent, base, 'bots');
  assert.equal(d.all.win, 0.5);
  assert.equal(d.all.paired, true);
});

test('Bradley-Terry: 75% wins is ln 3 in theta', () => {
  const {theta, se} = bradleyTerry(2, [{a: 0, b: 1, wins: 750, games: 1000}], 1);
  assert.ok(Math.abs(theta[0] - Math.log(3)) < 0.01, String(theta[0]));
  assert.ok(se[0] > 0.05 && se[0] < 0.1);
});

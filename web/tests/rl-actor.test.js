import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Actor, END, OWNER, KIND, botEnv } from '../rl/worker.ts';
import { Policy, policyFromBinary, randomPolicyJson } from '../rl/policy.ts';
import { ACTION_DIM, STATE_DIM } from '../rl/encode.ts';

const policy = (seed, config = {hidden: 32, emb: 16, layers: 2}) => new Policy(randomPolicyJson(config, seed));
const copy = rec => ({D: rec.D, M: rec.M, G: rec.G, env: rec.env.slice(0, rec.D), game: rec.game.slice(0, rec.D), seat: rec.seat.slice(0, rec.D),
  nLegal: rec.nLegal.slice(0, rec.D), action: rec.action.slice(0, rec.D), logp: rec.logp.slice(0, rec.D), value: rec.value.slice(0, rec.D),
  state: rec.state.slice(0, rec.D * STATE_DIM), actions: rec.actions.slice(0, rec.M * ACTION_DIM), version: rec.version.slice(0, rec.D),
  endEnv: rec.endEnv.slice(0, rec.G), endGame: rec.endGame.slice(0, rec.G), endReason: rec.endReason.slice(0, rec.G), kind: rec.kind.slice(0, rec.G),
  owners: rec.owners.slice(0, rec.G * 4), stallSeat: rec.stallSeat.slice(0, rec.G), endDecisions: rec.endDecisions.slice(0, rec.G)});
function actor(cfg) { const a = new Actor({envs: 3, seed: 2, ...cfg}); a.logEnds = false; return a; }

test('PPO exit counters exclude unfinished games, built-in bots and past policies', () => {
  const a = actor({envs:1});
  const env = a.envs[0];
  env.start();
  while (env.sim.room.lobby.heroSelection) assert.notEqual(env.sim.step().kind, 'idle');
  env.owners.set([OWNER.AGENT, OWNER.BOT, OWNER.AGENT, 2]);
  // Seat 0 tried to leave but stayed. Every other seat successfully left.
  env.sim.choseExit = () => true;
  env.sim.room.lobby.seats.forEach(({color}, i) => { env.sim.game.players[color].exitedBoard = i !== 0; });
  env.finish(END.COMPLETE);
  assert.deepEqual([a.stats.exitSeats, a.stats.exitChoices, a.stats.exits], [2, 2, 1]);
  env.start();
  env.finish(END.TRUNCATED);
  assert.deepEqual([a.stats.exitSeats, a.stats.exitChoices, a.stats.exits], [2, 2, 1]);
});

test('binary weights load the same policy as JSON', () => {
  const json = randomPolicyJson({hidden: 48, emb: 24, layers: 3}, 5);
  const names = Object.keys(json.tensors);
  const head = new TextEncoder().encode(JSON.stringify({config: json.config, tensors: names.map(name => ({name, shape: json.tensors[name].shape}))}));
  const start = (4 + head.length + 3) & ~3, floats = names.reduce((n, k) => n + json.tensors[k].data.length, 0);
  const bytes = new Uint8Array(start + floats * 4);
  new DataView(bytes.buffer).setUint32(0, head.length, true);
  bytes.set(head, 4);
  let at = start;
  for (const k of names) { bytes.set(new Uint8Array(json.tensors[k].data.buffer), at); at += json.tensors[k].data.length * 4; }
  const a = new Policy(json), b = policyFromBinary(bytes);
  const state = new Float32Array(STATE_DIM).map((_, i) => i % 7 === 0 ? (i % 3) - 1 : 0), actions = new Float32Array(3 * ACTION_DIM).map((_, i) => i % 11 === 0 ? 0.5 : 0);
  const x = a.forward(state, actions, 3), y = b.forward(state, actions, 3);
  assert.deepEqual([...x.logits], [...y.logits]);
  assert.equal(x.value, y.value);
});

test('the wasm kernels and the JS loops agree', () => {
  const json = randomPolicyJson({hidden: 64, emb: 32, layers: 3}, 11);
  const a = new Policy(json, {wasm: true}), b = new Policy(json, {wasm: false});
  assert.equal(a.engine, 'wasm');
  assert.equal(b.engine, 'js');
  const state = new Float32Array(STATE_DIM).map((_, i) => i % 5 === 0 ? Math.sin(i) : 0), actions = new Float32Array(9 * ACTION_DIM).map((_, i) => i % 13 === 0 ? Math.cos(i) : 0);
  const x = a.forward(state, actions, 9), y = b.forward(state, actions, 9);
  for (let i = 0; i < 9; i++) assert.ok(Math.abs(x.logits[i] - y.logits[i]) < 1e-4);
  assert.ok(Math.abs(x.value - y.value) < 1e-4);
});

test('bot envs: the same local pattern in every worker', () => {
  assert.deepEqual(Array.from({length: 16}, (_, i) => botEnv(i, 0.25)).map(Number).join(''), '0001000100010001');
  assert.equal(Array.from({length: 16}, (_, i) => botEnv(i, 0)).filter(Boolean).length, 0);
  assert.equal(Array.from({length: 16}, (_, i) => botEnv(i, 1)).filter(Boolean).length, 16);
});

test('a rollout with a fixed seed is deterministic; recorded actions lie inside the legal rows', () => {
  const run = () => { const a = actor({poolProb: 0.5}); a.setPolicy(0, policy(1), 4); a.setPolicy(1, policy(2)); return copy(a.rollout(120)); };
  const x = run(), y = run();
  assert.deepEqual(x, y);
  assert.ok(x.D >= 120);
  let rows = 0;
  for (let d = 0; d < x.D; d++) {
    assert.ok(x.nLegal[d] >= 2 && x.action[d] >= 0 && x.action[d] < x.nLegal[d]);
    assert.ok(x.logp[d] <= 0 && Number.isFinite(x.value[d]));
    assert.equal(x.version[d], 4);
    rows += x.nLegal[d];
  }
  assert.equal(rows, x.M);
});

test('trajectories link by (env, game, seat); every ended game has one end record', () => {
  const a = actor({envs: 4, maxDecisions: 40, botShare: 0.25, poolProb: 0.5});
  a.setPolicy(0, policy(3)); a.setPolicy(2, policy(4));
  const ended = new Set(), newest = new Map();
  let truncated = 0;
  for (let r = 0; r < 4; r++) {
    const x = copy(a.rollout(60));
    for (let d = 0; d < x.D; d++) {
      const key = x.env[d] + ':' + x.game[d];
      assert.ok(!ended.has(key), 'decision after the end of ' + key);
      assert.ok(x.game[d] >= (newest.get(x.env[d]) ?? 0), 'games of an env in order');
      newest.set(x.env[d], x.game[d]);
    }
    for (let g = 0; g < x.G; g++) {
      const key = x.endEnv[g] + ':' + x.endGame[g];
      assert.ok(!ended.has(key), 'two ends for ' + key);
      ended.add(key);
      assert.ok(x.endDecisions[g] <= 40);
      if (x.endReason[g] === 3) { truncated++; assert.ok(x.stallSeat[g] >= 0 && x.stallSeat[g] < 4); } else assert.equal(x.stallSeat[g], -1);
      // A recorded seat is a current-policy seat.
      for (let d = 0; d < x.D; d++) if (x.env[d] === x.endEnv[g] && x.game[d] === x.endGame[g]) assert.equal(x.owners[g * 4 + x.seat[d]], OWNER.AGENT);
    }
  }
  for (const [env, game] of newest) for (let g = 0; g < game; g++) assert.ok(ended.has(env + ':' + g), 'no end record for ' + env + ':' + g);
  assert.ok(truncated > 0);
});

test('bot games rotate the agent seat; pool slots play and are not recorded', () => {
  const bots = actor({envs: 2, botShare: 1, botAgentSeats: 1, maxDecisions: 15});
  bots.setPolicy(0, policy(5));
  const seats = new Set();
  for (let r = 0; r < 4; r++) {
    const x = copy(bots.rollout(30));
    for (let g = 0; g < x.G; g++) {
      assert.equal(x.kind[g], KIND.BOT);
      const owners = [...x.owners.slice(g * 4, g * 4 + 4)];
      assert.equal(owners.filter(o => o === OWNER.AGENT).length, 1);
      assert.equal(owners.filter(o => o === OWNER.BOT).length, 3);
      seats.add(owners.indexOf(OWNER.AGENT));
    }
  }
  assert.ok(seats.size >= 2, 'agent seats ' + [...seats]);

  const pool = actor({envs: 2, botShare: 0, poolProb: 1, maxDecisions: 30});
  pool.setPolicy(0, policy(6)); pool.setPolicy(3, policy(7));
  const x = copy(pool.rollout(80));
  assert.ok(pool.stats.poolDecisions > 0);
  assert.equal(pool.stats.recorded, x.D);
  for (let g = 0; g < x.G; g++) {
    assert.equal(x.kind[g], KIND.POOL);
    const owners = [...x.owners.slice(g * 4, g * 4 + 4)], n = owners.filter(o => o === 3).length;
    assert.ok(n >= 1 && n <= 3 && owners.every(o => o === 3 || o === OWNER.AGENT));
  }
});

test('drop and replace of a pool slot', () => {
  const a = actor({envs: 2, botShare: 0, poolProb: 1, maxDecisions: 20});
  a.setPolicy(0, policy(8)); a.setPolicy(1, policy(9));
  a.rollout(40);
  a.dropPolicy(1);
  // Games that use the dropped slot play on (slot 0 plays its seats, unrecorded); new games are plain self-play.
  const x = copy(a.rollout(80));
  assert.ok(x.D >= 80);
  const plain = [...x.kind].filter(k => k === KIND.SELF).length;
  assert.ok(plain > 0, 'new games after the drop have no pool seats');
  a.setPolicy(1, policy(10), 2);
  const before = a.stats.poolDecisions;
  a.rollout(80);
  assert.ok(a.stats.poolDecisions > before, 'the replaced slot plays');
  assert.throws(() => { a.dropPolicy(0); a.rollout(1); }, /slot 0/);
});

const web = fileURLToPath(new URL('..', import.meta.url)), python = web + 'rl/.venv/bin/python';
test('worker frames through ActorPool: logp and value agree with PyTorch; VecEnv (version 1) still works', {skip: !existsSync(python) && 'no rl/.venv'}, () => {
  const run = spawnSync(python, ['rl/check_actor.py', '--decisions', '240'], {cwd: web, encoding: 'utf8', timeout: 240_000});
  const line = run.stdout.trim().split('\n').at(-1) || '';
  assert.equal(run.status, 0, line + run.stderr.slice(-2000));
  const res = JSON.parse(line);
  assert.deepEqual(res.fails, []);
  assert.ok(res.logp_diff < 1e-3 && res.value_diff < 1e-3);
});

test('the active seat decides first, so another seat that keeps changing its Voyage card choice cannot hold the game', async () => {
  // Saved from training (night1): green, not active, kept switching its pre-selected card; olive (active) never acted.
  const { readFileSync } = await import('node:fs');
  const { SimGame } = await import('../sim.ts');
  const { activeFirst } = await import('../rl/worker.ts');
  const room = JSON.parse(readFileSync(new URL('./helpers/voyage-preselect-room.json', import.meta.url), 'utf8'));
  const sim = SimGame.fromRoom(room, 1); sim.autoCargo = true;
  let decisions = 0;
  for (let step = 0; step < 5000 && !sim.complete && decisions < 1500; step++) {
    sim.settle();
    if (sim.complete) break;
    let moved = false;
    for (const seat of activeFirst(sim.room, sim.deciding())) {
      const legal = sim.agentActions(seat);
      if (!legal.length) continue;
      const choice = legal.find(action => action.type === 'play-voyage') ?? legal[step % legal.length]; // prefers switching cards
      if (sim.act(seat, choice)) { moved = true; if (legal.length > 1) decisions++; break; }
    }
    if (!moved && !sim.botMove()) break;
  }
  assert.ok(sim.complete, 'the game ends');
  assert.ok(decisions < 1500);
});

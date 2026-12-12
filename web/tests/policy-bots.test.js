import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { receive, startServer, waitFor } from './helpers/server.js';
import { ACTION_DIM, STATE_DIM } from '../rl/encode.ts';

// A small network with random weights, in the format rl/export.py writes.
const folder = mkdtempSync(join(tmpdir(), 'stormy-policies-'));
process.env.STORMY_POLICY_DIR = folder;
function tinyPolicy(name, hidden = 8, emb = 4) {
  let seed = 7;
  const tensor = (shape) => {
    const values = new Float32Array(shape.reduce((a, b) => a * b, 1)).map(() => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 0.2; });
    return {shape, data: Buffer.from(values.buffer).toString('base64')};
  };
  const layer = (name, out, inp) => ({[name + '.weight']: tensor([out, inp]), [name + '.bias']: tensor([out])});
  const tensors = {...layer('state_net.0', hidden, STATE_DIM), ...layer('state_net.2', hidden, hidden), ...layer('action_net.0', emb, ACTION_DIM), ...layer('action_net.2', emb, emb),
    ...layer('value_net.0', hidden, hidden), ...layer('value_net.2', 1, hidden), ...layer('query', emb, hidden), ...layer('join', emb, hidden), ...layer('score', 1, emb)};
  writeFileSync(join(folder, name + '.json'), JSON.stringify({format: 'stormy-policy-1', config: {state_dim: STATE_DIM, action_dim: ACTION_DIM, hidden, emb, layers: 2}, tensors}));
}
tinyPolicy('tiny');
const { SimGame } = await import('../sim.ts');
const { normalizeBotConfig, botLabel } = await import('../src/bot-config.ts');
const { policyNames } = await import('../policy-bots.ts');

test('a bot config keeps a valid network name and gives it full Helen memory', () => {
  assert.deepEqual(normalizeBotConfig({difficulty: 2, policy: 'tiny'}), {...normalizeBotConfig({difficulty: 2}), helenMemory: 2, policy: 'tiny'});
  assert.equal(normalizeBotConfig({policy: '../etc/passwd'}).policy, undefined);
  assert.equal(botLabel({difficulty: 3, policy: 'tiny'}), 'net tiny');
  assert.equal(botLabel({difficulty: 3}), '4');
  assert.deepEqual(policyNames().map(item => item.name), ['tiny']);
});

test('a network seat plays a whole headless game, and the same seed plays the same game', () => {
  const play = () => {
    const sim = new SimGame({seed: 3, hostBot: {difficulty: 4, policy: 'tiny'}, bots: [{difficulty: 4}, {difficulty: 4}, {difficulty: 4}]});
    assert.equal(sim.run({maxSteps: 20000}), 'complete');
    return JSON.stringify(sim.room.game.players);
  };
  assert.equal(play(), play());
});

test('a network whose weights are missing plays as its built-in difficulty', () => {
  const sim = new SimGame({seed: 4, hostBot: {difficulty: 2, policy: 'no-such-network'}, bots: [{difficulty: 2}]});
  assert.equal(sim.run({maxSteps: 20000}), 'complete');
});

test('the server lists the networks and plays a network seat', async () => {
  const server = await startServer({env: {STORMY_DEV_TOOLS: '1', STORMY_BOT_DELAY: '0', STORMY_HISTORY_LIMIT: '20', STORMY_POLICY_DIR: folder}});
  try {
    assert.deepEqual((await (await fetch(server.url + '/api/bot-policies')).json()).policies.map(item => item.name), ['tiny']);
    const { id } = await (await fetch(server.url + '/room', { method: 'POST' })).json();
    const { token } = await (await fetch(server.url + '/join', { method: 'POST', body: JSON.stringify({ room: id, name: 'Host' }) })).json();
    const socket = server.connect(`room=${id}&token=${token}&view=lobby`);
    await receive(socket);
    socket.send(JSON.stringify({ type: 'start-game', bots: [{difficulty: 4, policy: 'tiny'}, {difficulty: 4}, {difficulty: 4}], autoplay: true, hostBot: {difficulty: 4, policy: 'tiny'} }));
    const room = await waitFor(async () => {
      const state = await (await fetch(`${server.url}/api/state?room=${id}`, {headers:{Authorization:'Bearer ' + token}})).json();
      return state.game?.turn >= 2 && state;
    }, { timeout: 30000, interval: 100, label: 'the network bots did not reach turn 2' });
    assert.equal(room.lobby.seats.filter(seat => seat.botConfig?.policy === 'tiny').length, 2);
  } finally { await server.stop(); }
});

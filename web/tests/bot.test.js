import test from 'node:test';
import assert from 'node:assert/strict';
import { receive, startServer, waitFor, withServer } from './helpers/server.js';

// Bots hold every seat (autoplay), so the game must advance without any human action.
test('bots play a game through hero selection and into later turns', async () => {
  const server = await startServer({ env: { STORMY_DEV_TOOLS: '1', STORMY_BOT_DELAY: '0', STORMY_HISTORY_LIMIT: '20' } });
  try {
    const { id } = await (await fetch(server.url + '/room', { method: 'POST' })).json();
    const { token } = await (await fetch(server.url + '/join', { method: 'POST', body: JSON.stringify({ room: id, name: 'Host' }) })).json();
    const socket = server.connect(`room=${id}&token=${token}&view=lobby`);
    await receive(socket);
    socket.send(JSON.stringify({ type: 'start-game', bots: 3, autoplay: true }));
    const room = await waitFor(async () => {
      const state = await (await fetch(`${server.url}/api/state?room=${id}`, {headers:{Authorization:'Bearer ' + token}})).json();
      return state.game?.turn >= 2 && state;
    }, { timeout: 20000, interval: 100, label: 'bots did not reach turn 2' });
    assert.equal(room.lobby.seats.length, 4);
    assert.ok(room.lobby.seats.every(seat => seat.bot));
    assert.equal(room.lobby.heroSelection, undefined);
  } finally { await server.stop(); }
});

test('bots need a host seat and at most three opponents', async () => {
  const server = await startServer({ env: { STORMY_BOT_DELAY: '0' } });
  try {
    const { id } = await (await fetch(server.url + '/room', { method: 'POST' })).json();
    const { token } = await (await fetch(server.url + '/join', { method: 'POST', body: JSON.stringify({ room: id }) })).json();
    const socket = server.connect(`room=${id}&token=${token}&view=lobby`);
    await receive(socket);
    socket.send(JSON.stringify({ type: 'start-game', bots: 4 }));
    await new Promise(resolve => setTimeout(resolve, 200));
    const state = await (await fetch(`${server.url}/api/state?room=${id}`, {headers:{Authorization:'Bearer ' + token}})).json();
    assert.equal(state.lobby.started, false);
  } finally { await server.stop(); }
});

test('bot seats keep their settings, and the watcher of a demo cannot act for its bot', async () => {
  const server = await startServer({ env: { STORMY_DEV_TOOLS: '1', STORMY_BOT_DELAY: '3000' } });
  try {
    const { id } = await (await fetch(server.url + '/room', { method: 'POST' })).json();
    const { token } = await (await fetch(server.url + '/join', { method: 'POST', body: JSON.stringify({ room: id }) })).json();
    const socket = server.connect(`room=${id}&token=${token}&view=lobby`);
    await receive(socket);
    socket.send(JSON.stringify({ type: 'start-game', bots: [{ difficulty: 4 }, { difficulty: 0, pathing: 2 }], autoplay: true, hostBot: { difficulty: 1 }, botDelay: 2500 }));
    const state = await waitFor(async () => { const room = await (await fetch(`${server.url}/api/state?room=${id}`, {headers:{Authorization:'Bearer ' + token}})).json(); return room.lobby.started && room; }, { label: 'game did not start' });
    assert.equal(state.lobby.demo, true);
    assert.equal(state.lobby.botDelay, 2500);
    assert.deepEqual(state.lobby.seats.map(seat => seat.botConfig.difficulty), [1, 4, 0]);
    assert.equal(state.lobby.seats[2].botConfig.pathing, 2);
    // The watcher's own pick is ignored: the bot in seat 1 picks when its turn comes.
    const game = server.connect(`room=${id}&token=${token}`);
    await receive(game);
    game.send(JSON.stringify({ type: 'pick-hero', hero: 'random' }));
    await new Promise(resolve => setTimeout(resolve, 300));
    const after = await (await fetch(`${server.url}/api/state?room=${id}`, {headers:{Authorization:'Bearer ' + token}})).json();
    assert.deepEqual(after.lobby.heroSelection, state.lobby.heroSelection);
  } finally { await server.stop(); }
});

test('the Bot lab runs games only when development tools are on', async () => {
  const off = await startServer();
  try { assert.equal((await fetch(off.url + '/api/dev/bot-lab')).status, 404); } finally { await off.stop(); }
  const server = await startServer({ env: { STORMY_DEV_TOOLS: '1' } });
  try {
    const start = await fetch(server.url + '/api/dev/bot-lab', { method: 'POST', body: JSON.stringify({ games: 1, seats: [{ difficulty: 0 }, { difficulty: 1 }] }) });
    assert.equal(start.status, 202);
    const job = await waitFor(async () => { const { job } = await (await fetch(server.url + '/api/dev/bot-lab')).json(); return job.status !== 'running' && job; }, { timeout: 30000, interval: 250, label: 'lab run did not finish' });
    assert.equal(job.results.length, 1);
    assert.equal(job.results[0].players.length, 2);
    assert.equal(typeof job.results[0].players[0].fame, 'number');
    for (const player of job.results[0].players) {
      assert.equal(typeof player.choseExit, 'boolean');
      assert.equal(typeof player.exited, 'boolean');
    }
    // Runs survive a server restart (node --watch restarts the server when source files change).
    server.child.kill(); await new Promise(resolve => server.child.once('exit', resolve));
    const again = await startServer({ env: { STORMY_DEV_TOOLS: '1' }, statePath: server.statePath });
    try {
      const saved = await (await fetch(again.url + '/api/dev/bot-lab')).json();
      assert.equal(saved.job.id, job.id);
      assert.deepEqual(saved.job.results[0].players, job.results[0].players);
      assert.equal(saved.runs.length, 1);
    } finally { await again.stop(); }
  } finally { await server.stop(); }
});

test('demo games need development tools', async () => {
  const server = await startServer({ env: { STORMY_BOT_DELAY: '0' } });
  try {
    const { id } = await (await fetch(server.url + '/room', { method: 'POST' })).json();
    const { token } = await (await fetch(server.url + '/join', { method: 'POST', body: JSON.stringify({ room: id }) })).json();
    const socket = server.connect(`room=${id}&token=${token}&view=lobby`);
    await receive(socket);
    socket.send(JSON.stringify({ type: 'start-game', bots: 1, autoplay: true }));
    await new Promise(resolve => setTimeout(resolve, 200));
    const {lobby} = await (await fetch(`${server.url}/api/state?room=${id}`, {headers:{Authorization:'Bearer ' + token}})).json();
    assert.equal(lobby.started, false);
    assert.equal(lobby.seats.length, 1);
  } finally { await server.stop(); }
});

test('the Bot lab shows each running game live and saves only finished games', async () => {
  const server = await startServer({ env: { STORMY_DEV_TOOLS: '1' } });
  try {
    await fetch(server.url + '/api/dev/bot-lab', { method: 'POST', body: JSON.stringify({ games: 1, seats: [{ difficulty: 0 }, { difficulty: 0 }] }) });
    const first = (await (await fetch(server.url + '/api/dev/bot-lab')).json()).job;
    if (first.status === 'running') assert.equal(first.live[0].game, 1);
    const job = await waitFor(async () => { const { job } = await (await fetch(server.url + '/api/dev/bot-lab')).json(); return job.status !== 'running' && job; }, { timeout: 30000, interval: 250, label: 'lab run did not finish' });
    assert.deepEqual(job.live, []);
    assert.equal(job.results[0].game, 1);
    // Live data changes many times a second, so the saved file does not hold it.
    const { readFileSync } = await import('node:fs'), { join } = await import('node:path');
    const saved = JSON.parse(readFileSync(join(server.statePath, '.bot-lab.json'), 'utf8'));
    assert.equal(saved.at(-1).live, undefined);
  } finally { await server.stop(); }
});

test('a finished demo game starts a new game by itself', async () => {
  const player = { themeHand: [], voyageHand: [], voyageSeas: [], voyageThemePending: false, cargo: [] };
  const seats = ['blue', 'red'].map((color, i) => ({ color, name: `Bot ${i}`, token: `bot-${i}`, bot: true, botConfig: { difficulty: 0 } }));
  const room = { boardVersion: 2, pieces: {}, lobby: { started: true, demo: true, seats },
    game: { turn: 12, season: 'spring', phase: 'complete', activePlayer: 'red', playerOrder: ['blue', 'red'], players: { blue: player, red: player }, helens: [] } };
  await withServer({ rooms: { demo: room }, env: { STORMY_DEV_TOOLS: '1', STORMY_BOT_DELAY: '0', STORMY_DEMO_RESTART_DELAY: '100' } }, async server => {
    const state = await waitFor(async () => {
      const state = await (await fetch(`${server.url}/api/state?room=demo`, {headers:{Authorization:'Bearer bot-0'}})).json();
      return state.game && state.game.phase !== 'complete' && !state.lobby.heroSelection && state;
    }, { timeout: 10000, interval: 50, label: 'demo did not restart' });
    assert.equal(state.lobby.demo, true);
    assert.ok(state.lobby.seats.every(seat => seat.bot));
  });
});

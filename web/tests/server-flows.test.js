import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { gridNodes, normalizedNode, reachableNodes } from '../src/voyage.ts';
import { boardSize, normalized, stormSites } from '../src/board-sites.ts';
import { seaAt } from '../src/sea-geometry.ts';
import { chooseHeroes, startServer, receive, send } from './helpers/server.js';

const player = (themeHand, voyageThemePending = false) => ({ themeHand, voyageHand: [], voyageSeas: [], voyageThemePending, cargo: [] });
const encounterRoom = (palaceId, hand) => ({ boardVersion: 2, themeCatalogVersion: 6, pieces: {}, game: { turn: 1, season: 'winter', phase: 'hospitality', encounterStep: 'oracle', palaceId, activePlayer: 'blue', players: { blue: player(hand) }, helens: [] }, decks: { theme: { draw: ['draw-1', 'draw-2', 'draw-3'], discard: [] } } });
const held = n => Array.from({ length: n }, (_, i) => `held-${i + 1}`);

const doldrumsCard = '/cards/theme/019-doldrums.webp', voyageCard = '/cards/voyage/003-winter-03.webp';
const origin = normalizedNode(gridNodes.find(node => node.id === '0,3'));
const doldrumsStorm = { x: stormSites[0].x / boardSize.width, y: stormSites[0].y / boardSize.height };
const kinyras = '/cards/theme/034-kinyras.webp', kothar = '/cards/theme/033-kothar.webp', birdOmen = '/cards/theme/047-bird-omen.webp';
const hidden = '/cards/theme/030-hidden.webp', fairWind = '/cards/theme/022-fair-wind-and-smooth-seas.webp', fairWind2 = '/cards/theme/023-fair-wind-and-smooth-seas.webp';
const savedStorm = normalized(stormSites[0]);

const rooms = {
  doldrums: { boardVersion: 2, themeCatalogVersion: 4, pieces: { blue: origin }, storm: doldrumsStorm, game: { turn: 7, season: 'winter', phase: 'pre-voyage', roundPhase: 'voyage', voyageStage: 'select', voyageCommitted: {}, voyageResolution: [], activePlayer: 'blue', playerOrder: ['blue'], preVoyageQueue: ['blue'], preVoyageFirst: 'blue', players: { blue: player([doldrumsCard], true) }, helens: [] }, decks: { theme: { draw: [], discard: [] }, 'voyage-winter': { draw: [voyageCard], discard: [] } } },
  kinyras: encounterRoom('ura', [kinyras, ...held(5)]),
  kothar: encounterRoom('tyre', [kothar, ...held(5)]),
  bird: encounterRoom('ura', [birdOmen, ...held(7)]),
  preVoyage: { boardVersion: 2, themeCatalogVersion: 4, pieces: {}, lobby: { started: true, seats: [{ color: 'blue', name: 'Blue', token: 'blue' }, { color: 'red', name: 'Red', token: 'red' }] }, game: { turn: 1, season: 'winter', phase: 'pre-voyage', roundPhase: 'voyage', voyageStage: 'select', voyageCommitted: {}, voyageResolution: [], activePlayer: 'blue', playerOrder: ['blue', 'red'], preVoyageQueue: ['blue', 'red'], preVoyageFirst: 'blue', players: { blue: player([doldrumsCard, hidden]), red: player([fairWind, fairWind2]) }, helens: [] } },
  fresh: {},
  saved: { storm: savedStorm },
  rename: { boardVersion: 2, pieces: {}, log: [], lobby: { started: false, seats: [{ color: 'blue', name: 'Host', token: 'host' }, { color: 'red', name: 'Guest', token: 'guest' }] } },
};

let server;
before(async () => { server = await startServer({ rooms }); });
after(async () => { await server?.stop(); });

test('Doldrums can be played before voyage and applies to server movement', async () => {
  const { socket } = await server.open('room=doldrums');
  let state = await send(socket, { type: 'play-theme', path: doldrumsCard }); assert.equal(state.game.doldrums, true); assert.deepEqual(state.decks.theme.discard, [doldrumsCard]);
  assert.equal(state.game.phase, 'voyage'); assert.equal(state.game.voyageStage, 'select'); assert.equal(state.voyages.blue, 'winter-3');
  state = await send(socket, { type: 'commit-voyage' }); assert.equal(state.game.voyageStage, 'resolve');
  const target = reachableNodes(origin, 'winter-3', {}, true).find(node => !node.palace); assert.ok(target);
  state = await send(socket, { type: 'move-ship', ship: 'blue', node: target.id });
  assert.deepEqual(state.pieces.blue, normalizedNode(target)); assert.deepEqual(state.storm, doldrumsStorm); assert.ok(!state.game.stormEncounter);
});

for (const [name, room, card] of [['Kinyras', 'kinyras', kinyras], ['Kothar', 'kothar', kothar]]) test(`${name} draws at the Oracle and requires excess cards to be discarded`, async () => {
  const { socket } = await server.open(`room=${room}`);
  let state = await send(socket, { type: 'play-theme', path: card });
  assert.equal(state.game.players.blue.themeHand.length, 8); assert.equal(state.game.players.blue.themeDiscardPending, true);
  assert.deepEqual(state.decks.theme.discard, [card]); assert.equal(state.game.encounterStep, 'oracle');
  socket.send(JSON.stringify({ type: 'finish-encounter' }));
  state = await send(socket, { type: 'discard-excess-theme', index: 0 }); assert.equal(state.game.phase, 'hospitality');
  assert.equal(state.game.players.blue.themeHand.length, 7); assert.equal(state.game.players.blue.themeDiscardPending, undefined);
  state = await send(socket, { type: 'finish-encounter' }); assert.equal(state.game.phase, 'helen-year');
});

test('Bird Omen exchanges chosen cards and blocks continuing until excess cards are discarded', async () => {
  const { socket } = await server.open('room=bird');
  let state = await send(socket, { type: 'play-bird-omen', path: birdOmen, cards: ['held-1', 'held-2'] });
  assert.equal(state.game.players.blue.themeHand.length, 8); assert.equal(state.game.players.blue.themeDiscardPending, true);
  assert.deepEqual(state.decks.theme.discard, ['held-1', 'held-2', birdOmen]);
  socket.send(JSON.stringify({ type: 'finish-encounter' }));
  state = await send(socket, { type: 'discard-excess-theme', index: 0 }); assert.equal(state.game.phase, 'hospitality');
  assert.equal(state.game.players.blue.themeHand.length, 7);
  state = await send(socket, { type: 'finish-encounter' }); assert.equal(state.game.phase, 'helen-year');
});

test('playing the last legal card before week 1 advances to the next hero and then voyage', async () => {
  const sockets = [];
  for (const color of ['blue', 'red']) sockets.push((await server.open(`room=preVoyage&token=${color}`)).socket);
  async function action(index, body) { const updates = Promise.all(sockets.map(s => receive(s))); sockets[index].send(JSON.stringify(body)); return (await updates)[index]; }
  let state = await action(0, { type: 'play-theme', path: doldrumsCard });
  assert.equal(state.game.voyageStage, 'inter-voyage'); assert.equal(state.game.preVoyage, true); assert.equal(state.game.activePlayer, 'blue');
  state = await action(0, { type: 'play-theme', path: hidden, palaceId: 'lapethos' });
  assert.equal(state.game.voyageStage, 'inter-voyage'); assert.equal(state.game.preVoyage, true); assert.equal(state.game.activePlayer, 'red');
  assert.deepEqual(state.game.hiddenPalaces.lapethos, ['blue']);
  const updates = Promise.all(sockets.map(s => receive(s))); sockets[1].send(JSON.stringify({ type: 'play-theme', path: fairWind }));
  const [observer, actor] = await updates; state = actor;
  assert.equal(observer.game.players.red.fairWindCard, fairWind);
  assert.equal(state.game.phase, 'voyage'); assert.equal(state.game.voyageStage, 'fair-wind'); assert.equal(state.game.preVoyage, undefined); assert.equal(state.game.activePlayer, 'red');
  assert.equal(state.game.players.red.fairWind, true);
  assert.deepEqual(state.game.players.red.themeHand, [fairWind2]);
});

test('new rooms start the storm in Lykion Pelagos and retain saved positions', async () => {
  const fresh = (await server.open('room=fresh')).initial; assert.equal(seaAt(fresh.storm), 'lykion-pelagos');
  const saved = (await server.open('room=saved')).initial; assert.deepEqual(saved.storm, savedStorm);
});

test('players can rename their own seats before the game starts', async () => {
  const sockets = [];
  for (const token of ['host', 'guest']) sockets.push((await server.open(`room=rename&token=${token}`)).socket);
  const all = () => Promise.all(sockets.map(s => receive(s)));
  sockets[1].send(JSON.stringify({ type: 'rename-player', name: '   ' }));
  let updates = all();
  sockets[1].send(JSON.stringify({ type: 'rename-player', name: '  A very long guest name beyond the limit  ', color: 'blue' }));
  let states = await updates;
  for (const state of states) assert.deepEqual(state.lobby.seats.map(s => s.name), ['Host', 'A very long guest name b']);
  updates = all(); sockets[0].send(JSON.stringify({ type: 'start-game' }));
  states = await updates;
  // Starting opens the game on the hero selection; play begins once each player has a hero.
  const selection = states[0].lobby.heroSelection;
  assert.equal(states[0].lobby.started, true); assert.equal(states[0].game.phase, 'welcome'); assert.deepEqual([...selection.order].sort(), [0, 1]); assert.deepEqual(selection.picks, [null, null]);
  for (const roll of selection.rounds.flat()) assert.equal(roll.difference, Math.abs(roll.dice[0] - roll.dice[1]));
  assert.notEqual(selection.rounds.at(-1)[0].difference, selection.rounds.at(-1)[1].difference);
  sockets[selection.order[1]].send(JSON.stringify({ type: 'pick-hero', hero: 'green' }));
  sockets[selection.order[0]].send(JSON.stringify({ type: 'pick-hero', hero: 'red' }));
  sockets[0].send(JSON.stringify({ type: 'begin-game' }));
  const started = await chooseHeroes(sockets, states[0]);
  assert.equal(started.game.phase, 'paris'); assert.equal(started.lobby.heroSelection, undefined); assert.deepEqual([...started.game.playerOrder].sort(), ['green', 'yellow']);
  assert.equal(started.lobby.seats[selection.order[0]].color, 'yellow'); assert.equal(started.lobby.seats[selection.order[1]].color, 'green');
  sockets[1].send(JSON.stringify({ type: 'rename-player', name: 'Too late' }));
  updates = all(); sockets[0].send(JSON.stringify({ type: 'reset-game' }));
  states = await updates; assert.equal(states[0].lobby.seats[1].name, 'A very long guest name b');
});

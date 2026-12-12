import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchedDamagePlayer } from '../src/damage-loading-view.ts';

test('other players watch damage loading, including after reconnecting', () => {
  const room = {lobby: {}, game: {activePlayer: 'blue', stormEncounter: {stage: 'cargo'}}};
  assert.equal(watchedDamagePlayer(room, 'red'), 'blue');
  assert.equal(watchedDamagePlayer(room, 'blue'), null);
  room.game.stormEncounter.stage = 'ready';
  assert.equal(watchedDamagePlayer(room, 'red'), null);
});

test('storm participants retain their own controls while waiting players watch loading', () => {
  const room = {lobby: {}, game: {stormGroup: {order: ['blue', 'red'], players: {blue: {stage: 'cargo'}, red: {stage: 'roll'}, green: {stage: 'waiting'}}}}};
  assert.equal(watchedDamagePlayer(room, 'red'), null);
  assert.equal(watchedDamagePlayer(room, 'green'), 'blue');
  assert.equal(watchedDamagePlayer(room, 'yellow'), 'blue');
  room.lobby.solo = true;
  assert.equal(watchedDamagePlayer(room, 'green'), null);
});

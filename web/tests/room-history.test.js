import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapshot, recordChange, stepHistory } from '../src/room-history.ts';

test('history restores private card draws and server-side changes, then branches', () => {
  const seat = { color: 'yellow', name: 'Hero', token: 'secret' };
  const room = { pieces: {}, log: [], boardVersion: 1, lobby: { started: true, seats: [seat] }, decks: { theme: { draw: ['a', 'b'], discard: [] } }, game: { hand: [] } };
  let before = snapshot(room);
  room.game.hand.push(room.decks.theme.draw.pop());
  assert.equal(recordChange(room, before, 'play-card'), true);
  before = snapshot(room);
  room.log.push('automatic effect');
  recordChange(room, before, 'storm-sweep');
  assert.equal(stepHistory(room, -1), true);
  assert.deepEqual(room.log, []);
  assert.equal(stepHistory(room, -1), true);
  assert.deepEqual(room.decks.theme.draw, ['a', 'b']);
  assert.equal(room.lobby.seats[0], seat);
  assert.equal(stepHistory(room, 1), true);
  assert.deepEqual(room.game.hand, ['b']);
  before = snapshot(room);
  room.log.push('different action');
  recordChange(room, before, 'different-action');
  assert.equal(stepHistory(room, 1), false);
  assert.deepEqual(room.history.actions, ['play-card', 'different-action']);
  assert.equal(recordChange(room, snapshot(room), 'rejected'), false);
});

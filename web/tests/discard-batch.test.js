import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discardArrivalThemes } from '../src/turn-game.ts';

function room() {
  return { game: { activePlayer: 'blue', phase: 'hospitality', players: { blue: { themeHand: ['a','b','c','d','e','f','g','h','i'], themeDiscardPending: true } } }, decks: { theme: { discard: [] } } };
}

test('discards the complete selection together and rejects invalid selections', () => {
  const r = room();
  for (const cards of [['a'], ['a','a'], ['a','missing']]) {
    assert.equal(discardArrivalThemes(r, cards), false);
    assert.equal(r.game.players.blue.themeHand.length, 9);
    assert.deepEqual(r.decks.theme.discard, []);
  }
  assert.equal(discardArrivalThemes(r, ['h','b']), true);
  assert.deepEqual(r.decks.theme.discard, ['h','b']);
  assert.deepEqual(r.game.players.blue.themeHand, ['a','c','d','e','f','g','i']);
  assert.equal(r.game.players.blue.themeDiscardPending, undefined);
});

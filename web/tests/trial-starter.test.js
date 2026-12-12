import { test } from 'node:test';
import assert from 'node:assert/strict';
import cards from '../cards.json' with { type: 'json' };
import { createTrial, trialStarterCards } from '../src/trial-multiplayer.ts';

test('each trial combatant starts with one of each red starter card', () => {
  const game = createTrial(cards.combat);
  for (const hand of game.hands) assert.deepEqual(hand.map(card => card.split('/').at(-1).replace(/^\d+-/, '').replace('.webp', '')), trialStarterCards);
  assert.equal(game.deck.length, cards.combat.length - 6);
  assert.ok(game.hands.flat().every(card => !game.deck.includes(card)));
});

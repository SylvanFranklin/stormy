import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fameTokens, settleTrialFame, startingFameTokens, takeTrialSpoil, trialSpoils } from '../src/trial-spoils.ts';

const gift = (id, slot, weight = 'heavy', extra = {}) => ({ id, front: '/gifts/a.webp', back: '/gifts/b.webp', weights: { front: weight, back: weight }, slot, ...extra });
const room = (winner) => ({ trialCombat: { outcome: 'over', winner, fame: null }, game: { trialMeeting: { players: ['blue', 'red'], stage: 'combat' }, players: { blue: { cargo: [] }, red: { cargo: [] }, green: { cargo: [] }, yellow: { cargo: [] } }, helens: [] } });

test('each hero starts with one fame token for each other hero, to a maximum of three', () => {
  const players = count => Object.fromEntries(['blue', 'red', 'green', 'yellow', 'purple'].slice(0, count).map(color => [color, { cargo: [] }]));
  assert.deepEqual([1, 2, 3, 4, 5].map(count => startingFameTokens({ players: players(count) })), [0, 1, 2, 3, 3]);
  assert.deepEqual(fameTokens({ players: players(3) }, 'red'), ['red', 'red']);});

test('a decisive duel moves one 25 fame token from loser to winner once', () => {
  const won = room(0);
  settleTrialFame(won); settleTrialFame(won);
  assert.equal(won.game.players.blue.trialFame, 25); assert.equal(won.game.players.red.trialFame, -25);
  assert.deepEqual(won.trialCombat.fame, { before: [0, 0], after: [25, 0] });
  assert.deepEqual(won.trialCombat.tokens, [['blue', 'blue', 'blue', 'red'], ['red', 'red']]);
  assert.deepEqual(won.game.players.red.fameTokens, ['red', 'red']);
});

test('a captured token stops scoring when its original owner wins it back', () => {
  const won = room(0);
  settleTrialFame(won);
  won.trialCombat = {outcome: 'over', winner: 1};
  settleTrialFame(won);
  assert.deepEqual(won.trialCombat.fame, {before: [25, 0], after: [0, 0]});
});

test('a loser with no fame tokens gives nothing', () => {
  const won = room(0);
  won.game.players.red.fameTokens = [];
  settleTrialFame(won);
  assert.equal(won.game.players.blue.trialFame, undefined);
  assert.deepEqual(won.trialCombat.tokens, [['blue', 'blue', 'blue'], []]);
});

test('a drawn duel moves no fame', () => {
  const drawn = room(null);
  settleTrialFame(drawn);
  assert.equal(drawn.game.players.blue.trialFame, undefined);
  assert.deepEqual(drawn.trialCombat.fame, { before: [0, 0], after: [0, 0] });
  assert.deepEqual(drawn.trialCombat.tokens, [['blue', 'blue', 'blue'], ['red', 'red', 'red']]);
});

test('the winner loads loaded gifts and the Helen but not damage, experts or gifts with no free space', () => {
  const won = room(1);
  won.game.trialMeeting = { players: ['blue', 'red'], stage: 'spoils', winner: 'red' };
  won.game.players.blue.cargo = [gift('heavy', 'gift-4'), gift('damage', 'gift-5', 'heavy', { kind: 'damage' }), gift('expert', null, 'heavy', { kind: 'expert' }), gift('staged', null)];
  won.game.players.red.cargo = ['gift-3', 'gift-4', 'gift-5', 'gift-6', 'gift-7'].map(slot => gift(slot, slot));
  won.game.helens = [{ id: 'h1', owner: 'blue' }];
  assert.deepEqual(trialSpoils(won.game, 'red', 'blue').gifts.map(entry => [entry.gift.id, entry.slot]), [['heavy', null]]);
  assert.equal(takeTrialSpoil(won, 'heavy'), false);
  won.game.players.red.cargo.pop();
  assert.equal(takeTrialSpoil(won, 'heavy'), true);
  assert.equal(won.game.players.red.cargo.at(-1).slot, 'gift-7');
  assert.equal(takeTrialSpoil(won, 'damage'), false);
  assert.equal(takeTrialSpoil(won, 'h1'), true); assert.equal(won.game.helens[0].owner, 'red');
});

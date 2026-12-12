import { test } from 'node:test';
import assert from 'node:assert/strict';
import { damageMoves } from '../src/bot-cargo.ts';
import { moveCargo, transferCargo } from '../src/turn-game.ts';
import { hasUnplacedDamage } from '../src/damage-rules.ts';
import gifts from '../gifts.json' with {type:'json'};

const heavyGift = gifts.find(g => g.names.front !== 'Rats' && g.weights.front === 'heavy' && g.weights.back === 'heavy');
const damage = (id, slot, front, back = 'swept', faceUp = true) => ({id, kind: 'damage', slot, faceUp, weights: {front, back}, front: '/tokens/damage.webp', back: '/tokens/damage.webp'});
const room = cargo => ({game: {phase: 'hospitality', encounterStep: 'hosting', activePlayer: 'blue', players: {blue: {cargo}}}, decks: {gifts: {draw: [], discard: []}}});

// A failed Ambush sack in a bot game: every medium space held damage, the heavy spaces held gifts,
// and the new medium damage fit nowhere until the heavy damage in gift-3 moved over a gift.
test('bots make room for damage that fits nowhere by moving damage out of a shared space', () => {
  const cargo = [
    {...heavyGift, id: 'g4', slot: 'gift-4', faceUp: true}, {...heavyGift, id: 'g5', slot: 'gift-5', faceUp: true}, {...heavyGift, id: 'g6', slot: 'gift-6', faceUp: true},
    damage('d2', 'gift-2', 'medium'), damage('d3', 'gift-3', 'heavy', 'medium'), damage('d7', 'gift-7', 'heavy'), damage('d8', 'gift-8', 'heavy', 'medium', false),
    damage('new', null, 'medium'),
  ];
  const state = room(cargo);
  for (let step = 0; step < 10 && hasUnplacedDamage(cargo); step++) {
    // Flips are offered too, but the rules allow none outside a storm; the server would reject them.
    const action = damageMoves(state, 'blue').find(candidate => candidate.type === 'move-cargo');
    assert.ok(action, 'a move exists');
    assert.ok(moveCargo(state, action.id, action.slot), `${action.type} is accepted`);
    transferCargo(state, 'take', () => 0);
  }
  assert.equal(hasUnplacedDamage(cargo), false);
  // The heavy damage took one heavy space; the new damage got a proper space, not an overflow one.
  const state2 = state.game.players.blue.cargo;
  assert.equal(state2.find(g => g.id === 'new').overflow, undefined);
  assert.ok(['g5', 'g6'].every(id => state2.find(g => g.id === id)?.slot));
  assert.equal(cargo.find(g => g.id === 'new').slot.match(/gift-[37]/)?.[0] !== undefined, true);
});

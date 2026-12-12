import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveCargo, transferCargo } from '../src/turn-game.ts';
import { canReplaceCargo } from '../src/ship-slots.ts';
import { hasShipwreckDamage } from '../src/damage-rules.ts';
import gifts from '../gifts.json' with {type:'json'};

const rat = gifts.find(g => g.names.front === 'Rats');
const ordinary = gifts.find(g => g.names.front !== 'Rats' && g.weights.front === 'heavy');
const damage = (id, slot) => ({id, kind: 'damage', slot, faceUp: true, weights: {front: 'heavy', back: 'medium'}, front: '/tokens/damage.webp', back: '/tokens/damage.webp'});
const room = cargo => ({game: {phase: 'voyage', activePlayer: 'blue', players: {blue: {cargo}}, stormEncounter: {stage: 'cargo'}}, decks: {gifts: {draw: [], discard: []}}});

// Rats in the last free shipwreck space must not block a shipwreck: the damage takes their place.
test('loading damage displaces Rats when no ordinary gift can make room', () => {
  const cargo = [damage('d3', 'gift-3'), damage('d7', 'gift-7'), damage('d4', 'gift-4'), {...rat, id: 'rats', slot: 'gift-5', faceUp: true}, damage('d6', 'gift-6'), damage('new', null)];
  const state = room(cargo);
  assert.ok(transferCargo(state, 'take', () => 0));
  assert.equal(cargo.find(g => g.id === 'new').slot, 'gift-5');
  assert.equal(cargo.find(g => g.id === 'rats').slot, null);
  assert.ok(hasShipwreckDamage(cargo));
});

test('damage prefers an ordinary gift over Rats, and only damage displaces Rats', () => {
  const cargo = [damage('d3', 'gift-3'), damage('d7', 'gift-7'), {...rat, id: 'rats', slot: 'gift-4', faceUp: true}, {...ordinary, id: 'gift', slot: 'gift-5', faceUp: true}, damage('d6', 'gift-6'), damage('new', null)];
  assert.ok(transferCargo(room(cargo), 'take', () => 0));
  assert.equal(cargo.find(g => g.id === 'new').slot, 'gift-5');
  assert.equal(cargo.find(g => g.id === 'rats').slot, 'gift-4');
  const loose = {...ordinary, id: 'loose', slot: null, faceUp: true};
  assert.equal(canReplaceCargo([...cargo, loose], loose, 'gift-4'), false);
  assert.equal(canReplaceCargo(cargo, damage('other', null), 'gift-4'), true);
});

test('a player can drag damage onto Rats', () => {
  const cargo = [{...rat, id: 'rats', slot: 'gift-5', faceUp: true}, damage('new', null)];
  assert.ok(moveCargo(room(cargo), 'new', 'gift-5'));
  assert.equal(cargo.find(g => g.id === 'new').slot, 'gift-5');
  assert.equal(cargo.find(g => g.id === 'rats').slot, null);
});

test('loading Rats never swaps them with other Rats', () => {
  const cargo = [{...rat, id: 'aboard', slot: 'gift-2', faceUp: true}, {...rat, id: 'loose', slot: null, faceUp: true},
    ...['gift-3', 'gift-4', 'gift-5', 'gift-6', 'gift-7', 'gift-8'].map(slot => damage(slot, slot))];
  assert.equal(transferCargo(room(cargo), 'take', () => 0), false);
  assert.equal(cargo.find(g => g.id === 'aboard').slot, 'gift-2');
  assert.equal(cargo.find(g => g.id === 'loose').slot, null);
});

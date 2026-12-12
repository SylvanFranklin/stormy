import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transferCargo, finishSack } from '../src/turn-game.ts';
import { finishShipwreck } from '../src/storm-resolution.ts';
import { damageFitsNowhere, wrecksShip } from '../src/damage-rules.ts';
import gifts from '../gifts.json' with {type:'json'};

// A hero must take damage wherever it fits; damage that fits nowhere wrecks the ship.
const heavy = gifts.find(g => g.names.front !== 'Rats' && g.weights.front === 'heavy' && g.weights.back === 'heavy');
const damage = (id, slot, front = 'medium', back = 'swept') => ({id, kind: 'damage', slot, faceUp: true, weights: {front, back}, front: '/tokens/damage.webp', back: '/tokens/damage.webp'});
const mediumFull = () => ['gift-2', 'gift-3', 'gift-7', 'gift-8'].map(slot => damage(slot, slot));
const sackRoom = cargo => ({pieces: {blue: {x: 0.5, y: 0.5}}, storm: {x: 0.1, y: 0.1}, decks: {gifts: {draw: [], discard: []}, theme: {draw: [], discard: []}},
  game: {turn: 2, phase: 'hospitality', encounterStep: 'hosting', palaceChoice: 'sack', palaceId: 'paphos', activePlayer: 'blue', roundPhase: 'encounter', helens: [],
    sack: {roll: {total: 1}, success: false, loading: true, damageIds: ['new']}, players: {blue: {cargo, themeHand: [], voyageHand: [], encounterPalace: 'paphos'}}}});

test('damage that fits no space of its weight wrecks the ship, even with a gift in another space', () => {
  const cargo = [...mediumFull(), damage('d4', 'gift-4', 'heavy'), {...heavy, id: 'gift', slot: 'gift-5', faceUp: true}, damage('new', null)];
  const room = sackRoom(cargo);
  transferCargo(room, 'take', () => 0);
  assert.equal(cargo.find(g => g.id === 'new').slot, null, 'medium damage never goes into a heavy space');
  assert.ok(damageFitsNowhere(room.game, cargo, cargo.find(g => g.id === 'new')));
  assert.ok(wrecksShip(room.game, cargo));
  assert.equal(finishSack(room), false);
  assert.ok(finishShipwreck(room));
  assert.equal(room.game.players.blue.shipwrecked, true);
});

test('damage that a gift of its weight can make room for must be taken, and does not wreck the ship', () => {
  const cargo = [damage('d2', 'gift-2'), damage('d3', 'gift-3'), damage('d7', 'gift-7'), {...gifts.find(g => g.names.front !== 'Rats' && g.weights.front === 'medium'), id: 'gift', slot: 'gift-8', faceUp: true}, damage('new', null)];
  const room = sackRoom(cargo);
  assert.equal(wrecksShip(room.game, cargo), false);
  transferCargo(room, 'take', () => 0);
  assert.equal(cargo.find(g => g.id === 'new').slot, 'gift-8');
});

test('new damage that a flip would place does not wreck the ship', () => {
  const cargo = [...mediumFull(), {...heavy, id: 'gift', slot: 'gift-5', faceUp: true}, damage('new', null, 'medium', 'heavy')];
  const room = sackRoom(cargo);
  assert.equal(wrecksShip(room.game, cargo), false, 'its heavy face can push out the gift in a heavy space');
});

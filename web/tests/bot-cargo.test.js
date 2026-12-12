import test from 'node:test';
import assert from 'node:assert/strict';
import { cargoActions, diplomacyGifts } from '../src/bot-cargo.ts';
import { flipCargo, moveCargo, repairWithRope } from '../src/turn-game.ts';
import { stackGifts } from '../src/gift-actions.ts';
import { giftCatalog, giftFame } from '../src/gift-stacks.ts';
import { damageToken, hasShipwreckDamage } from '../src/damage-rules.ts';
import { normalized } from '../src/board-sites.ts';
import { palaceById } from '../src/palaces.ts';

let next = 0;
const gift = (front, back, extra = {}) => {
  const entry = giftCatalog.find(item => item.names.front === front && (!back || item.names.back === back));
  assert.ok(entry, front);
  return {...entry, id: 'g' + next++, faceUp: false, slot: null, ...extra};
};
const heavyDamage = (id, slot) => ({...damageToken(id, 'heavy', () => 0), faceUp: true, weights: {front: 'heavy', back: 'heavy'}, slot});
function hospitality(cargo, drawn = cargo.filter(item => !item.slot).map(item => item.id)) {
  return {
    game: {phase: 'hospitality', turn: 1, activePlayer: 'red', encounterStep: 'hosting', players: {red: {cargo, themeHand: []}}, encounter: {portPending: true, drawnGiftIds: drawn, damageIds: []}},
    decks: {gifts: {draw: [], discard: []}}, boardGifts: {}, lobby: {seats: []}, pieces: {}, log: [],
  };
}
// Apply the bot's first accepted cargo action until it has none, as the server would.
function play(room, level, context = 'hospitality') {
  for (let step = 0; step < 40; step++) {
    const actions = cargoActions(room, 'red', level, context);
    if (!actions.length) return step;
    const ok = actions.some(a =>
      a.type === 'flip-cargo' ? flipCargo(room, a.id, true) :
      a.type === 'move-cargo' ? moveCargo(room, a.id, a.slot, true) :
      a.type === 'stack-gifts' ? stackGifts(room, a.id, a.targetId, 'red') :
      a.type === 'repair-with-rope' ? repairWithRope(room, a.id, a.targetId) : false);
    assert.ok(ok, 'no accepted action: ' + JSON.stringify(actions));
  }
  assert.fail('cargo plan did not settle');
}
const shipFame = room => room.game.players.red.cargo.filter(item => item.slot && item.kind !== 'damage').reduce((sum, item) => sum + giftFame(item), 0);

test('level 0 adds no cargo actions and offers no diplomacy gifts', () => {
  const room = hospitality([gift('Swords', 'Sea People')]);
  assert.deepEqual(cargoActions(room, 'red', 0, 'hospitality'), []);
  assert.deepEqual(diplomacyGifts(room, 'red', 0), []);
});

test('level 1 turns new gifts to their better face and loads them', () => {
  const swords = gift('Swords', 'Sea People');
  const room = hospitality([swords]);
  play(room, 1);
  assert.equal(swords.faceUp, true);
  assert.equal(swords.slot, 'gift-1');
});

test('level 1 keeps the highest-fame gifts when the ship is full', () => {
  const cargo = ['gift-3', 'gift-4', 'gift-5', 'gift-6', 'gift-7'].map(slot => gift('Fruits', 'Sea People', {faceUp: true, slot}));
  const gold = gift('Gold', 'Sea People');
  cargo.push(gold);
  const room = hospitality(cargo, [gold.id]);
  const before = shipFame(room);
  play(room, 1);
  assert.equal(gold.faceUp, true);
  assert.ok(gold.slot);
  assert.equal(shipFame(room), before + 2);
});

test('level 1 never fills the third shipwreck space when another space is free', () => {
  const damage = {...heavyDamage('d3', null)};
  const cargo = [heavyDamage('d1', 'gift-4'), heavyDamage('d2', 'gift-5'), damage];
  const room = hospitality(cargo, []);
  room.game.encounter.damageIds = ['d3'];
  play(room, 1);
  assert.ok(damage.slot && damage.slot !== 'gift-6', damage.slot);
  assert.equal(hasShipwreckDamage(room.game.players.red.cargo), false);
});

test('level 1 places damage over the cheapest gift', () => {
  const cargo = ['gift-3', 'gift-4', 'gift-5', 'gift-6', 'gift-7'].map((slot, i) => gift(i === 2 ? 'Fruits' : 'Gold', 'Sea People', {faceUp: true, slot}));
  const damage = heavyDamage('d1', null);
  cargo.push(damage);
  const room = hospitality(cargo, []);
  play(room, 1);
  assert.equal(damage.slot, 'gift-5');
});

test('level 2 stacks matching gifts to free space and score more', () => {
  const golds = [gift('Gold', 'Sea People'), gift('Gold', 'Sea People'), gift('Gold', 'Sea People')];
  const cargo = [...['gift-3', 'gift-4', 'gift-5', 'gift-7'].map(slot => gift('Fruits', 'Sea People', {faceUp: true, slot})), ...golds];
  const one = hospitality(structuredClone(cargo), golds.map(g => g.id));
  const two = hospitality(structuredClone(cargo), golds.map(g => g.id));
  play(one, 1); play(two, 2);
  assert.ok(shipFame(two) > shipFame(one), shipFame(two) + ' > ' + shipFame(one));
  assert.ok(two.game.players.red.cargo.some(item => item.components?.length >= 2));
});

test('level 2 repairs heavy damage with a new Rope', () => {
  const rope = gift('Rope', 'Simple Cloth');
  const room = hospitality([heavyDamage('d1', 'gift-4'), rope]);
  play(room, 2);
  assert.ok(!room.game.players.red.cargo.some(item => item.kind === 'damage'));
});

test('level 1 offers light gifts for diplomacy only when the alliance is worth it', () => {
  const cargo = ['Swords', 'Silver-Hilted Sword', 'Symposium Bowl'].map(name => gift(name, null, {faceUp: true, slot: 'gift-1'}));
  const room = hospitality(cargo, []);
  Object.assign(room.game, {palaceChoice: 'diplomacy', palaceId: 'kition', diplomacy: {roll: null}, season: 'spring', alliances: {}});
  const rich = structuredClone(room);
  for (let i = 0; i < 6; i++) rich.boardGifts['b' + i] = {...gift('Gold', 'Sea People', {faceUp: true}), x: 0, y: 0};
  for (const id in rich.boardGifts) Object.assign(rich.boardGifts[id], normalized(palaceById('kition')));
  assert.deepEqual(diplomacyGifts(room, 'red', 1), []);
  assert.ok(diplomacyGifts(rich, 'red', 1).length > 0);
});

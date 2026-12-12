import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerFame, fameBreakdown } from '../src/fame.ts';
import { boardSize } from '../src/board-sites.ts';
import { palaceById } from '../src/palaces.ts';
import catalog from '../gifts.json' with {type:'json'};
import { giftFame } from '../src/gift-stacks.ts';

const gift = (value, extra = {}) => ({front:'custom', back:'custom', faceUp:true, fame:{front:value,back:1}, ...extra});
const at = (id, token) => { const p = palaceById(id); return {...token, x:p.x/boardSize.width, y:p.y/boardSize.height}; };
// Empty stacks isolate the other fame sources.
const room = () => ({game:{players:{blue:{cargo:[],fameTokens:[]},red:{cargo:[],fameTokens:[]}}, alliances:{}, sackedPalaces:{}}, boardGifts:{}});

test('Sea Peoples are worth zero fame aboard and at allied palaces, including in saved games', () => {
  const entries = catalog.filter(g => g.names.back === 'Sea People');
  assert.ok(entries.length > 0);
  for (const entry of entries) {
    const saved = {...entry, faceUp:false, fame:{...entry.fame, back:0}, themeFame:{...entry.themeFame, back:0}};
    assert.equal(giftFame(saved), 0);
    assert.equal(giftFame(saved, 'theme'), 0);
    assert.equal(giftFame({...saved, faceUp:true}), entry.fame.front);
  }
  const r = room(), soldier = {...entries[0], faceUp:false};
  r.game.players.blue.cargo = [{...soldier, slot:'a'}];
  r.game.alliances = {sidon:['blue']};
  r.boardGifts = {ally:at('sidon', soldier)};
  assert.equal(playerFame(r, 'blue'), 10); // the alliance token only
});

test('fame follows ship cargo, active allies, and the healer', () => {
  const r = room();
  r.game.players.blue.cargo = [gift(7,{slot:'a'}), gift(99), gift(50,{slot:'b',kind:'damage'}), {front:'/experts/expert-healer.webp',kind:'expert',slot:'c'}];
  r.game.alliances = {sidon:['blue'], enkomi:['red'], lapethos:['blue']};
  r.game.sackedPalaces = {lapethos:['red']};
  r.boardGifts = {ally:at('sidon',gift(4)), other:at('enkomi',gift(20)), sacked:at('lapethos',gift(30)), sea:{...gift(100),x:0,y:0}};
  // Blue's active alliance token at Sidon adds 10; the sacked Lapethos alliance adds nothing.
  assert.equal(playerFame(r,'blue'),46);
  assert.equal(playerFame(r,'red'),20 + 10 + 10 * palaceById('lapethos').rank);
  delete r.game.players.blue.cargo[3].slot;
  assert.equal(playerFame(r,'blue'),21);
  r.boardGifts.ally.faceUp = false;
  assert.equal(playerFame(r,'blue'),18);
});

test('sacked palace fame follows ownership and rank', () => {
  const r = room();
  r.game.sackedPalaces = {sidon:['blue'], enkomi:['blue'], lapethos:['red']};
  assert.equal(playerFame(r,'blue'), 10 * (palaceById('sidon').rank + palaceById('enkomi').rank));
  delete r.game.sackedPalaces.sidon;
  assert.equal(playerFame(r,'blue'), 10 * palaceById('enkomi').rank);
  assert.equal(playerFame(r,'red'), 10 * palaceById('lapethos').rank);
});

test('redeemed phantom fame belongs to the player who redeemed it', () => {
  const r = room();
  r.game.players.blue.cargo = [gift(7, {slot:'a'})];
  r.game.alliances = {sidon:['blue']};
  r.boardGifts = {ally:at('sidon', gift(4))};
  r.game.players.blue.redeemedPhantomFame = 10;
  r.game.players.red.redeemedPhantomFame = 5;
  assert.equal(playerFame(r, 'blue'), 31);
  assert.equal(playerFame(r, 'red'), 5);
});

test('Famous Singer contributes 25 fame only while aboard his owner’s ship', () => {
  const r = room();
  const singer = {front:'/experts/famous-singer.webp', kind:'expert', slot:'a'};
  r.game.players.blue.cargo = [singer];
  assert.equal(playerFame(r, 'blue'), 25);
  assert.equal(playerFame(r, 'red'), 0);
  delete singer.slot;
  assert.equal(playerFame(r, 'blue'), 0);
  singer.name = 'Famous Singer';
  singer.front = 'legacy';
  singer.slot = 'a';
  assert.equal(playerFame(r, 'blue'), 25);
});

test('copper and tin multiply their scoring fame while keeping payment values unchanged', () => {
  const r = room();
  const copper = catalog.find(g => g.names.front === 'Copper Ingot');
  const tin = catalog.find(g => g.names.front === 'Tin Ingot');
  const token = (entry, id, extra = {}) => ({...entry, id, faceUp:true, ...extra});
  const copperStack = token(copper, 'c1', {slot:'a', components:[token(copper,'c1'), token(copper,'c2')]});
  const tinStack = token(tin, 't1', {slot:'b', components:[token(tin,'t1'), token(tin,'t2')]});
  r.game.players.blue.cargo = [copperStack, tinStack, gift(7,{slot:'c'})];
  assert.equal(giftFame(copperStack), 5);
  assert.equal(giftFame(tinStack), 6);
  assert.equal(playerFame(r,'blue'), 5 * 6 + 7);
  tinStack.faceUp = false;
  assert.equal(playerFame(r,'blue'), 5 + 7);
  tinStack.faceUp = true;
  delete tinStack.slot;
  assert.equal(playerFame(r,'blue'), 5 + 7);
  r.game.alliances = {sidon:['blue']};
  r.boardGifts = {tin:at('sidon', tinStack), copper:at('sidon', token(copper,'c3'))};
  assert.equal(playerFame(r,'blue'), (5 + 2) * 6 + 7 + 10);
  r.game.alliances.sidon = ['red'];
  assert.equal(playerFame(r,'blue'), 5 + 7);
  assert.equal(playerFame(r,'red'), 2 * 6 + 10);
  r.game.players.blue.exitFame = 99;
  assert.equal(playerFame(r,'blue'), 99);
});

test('only rival tokens score, with explicit stacks taking precedence over legacy deltas', () => {
  const r = {game: {players: {blue: {}}}};
  const blue = r.game.players.blue;
  for (const color of ['green', 'red', 'yellow', 'purple']) {
    r.game.players[color] = {};
    assert.equal(playerFame(r, 'blue'), 0);
    assert.equal(fameBreakdown(r, 'blue').trial, 0);
  }
  blue.trialFame = -25;
  assert.equal(playerFame(r, 'blue'), 0);
  blue.trialFame = 25;
  assert.equal(playerFame(r, 'blue'), 25);
  blue.fameTokens = ['blue', 'red', 'green'];
  assert.equal(playerFame(r, 'blue'), 50);
  assert.equal(fameBreakdown(r, 'blue').trial, 50);
  blue.fameTokens = ['blue', 'blue'];
  assert.equal(playerFame(r, 'blue'), 0);
  blue.fameTokens = [];
  assert.equal(playerFame(r, 'blue'), 0);
  assert.equal(playerFame(r, 'wine'), 0);
});

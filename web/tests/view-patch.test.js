import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffView, applyViewPatch } from '../src/view-patch.ts';

const roundTrip = (before, after) => {
  const patch = diffView(before, after);
  if (patch === undefined) return {patch, result: before};
  return {patch, result: applyViewPatch(structuredClone(before), JSON.parse(JSON.stringify(patch)))};
};
// Key order is part of the view: the client iterates players and decks in server order.
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test('unchanged views produce no patch', () => {
  assert.equal(diffView({a:[1,{b:null}],c:'x'}, {a:[1,{b:null}],c:'x'}), undefined);
});

test('patches carry only the members that changed', () => {
  const before = {game:{turn:1,players:{blue:{hand:['a','b','c'],fame:0},red:{hand:[],fame:2}}},log:['one'],storm:{x:0.1,y:0.2}};
  const after = structuredClone(before);
  after.game.turn = 2; after.game.players.blue.hand.splice(1,1); after.log.push('two'); delete after.storm; after.reset = 0;
  const {patch, result} = roundTrip(before, after);
  same(result, after);
  assert.deepEqual(patch, {storm:0, game:{turn:[2],players:{blue:{hand:[1,1,[]]}}}, log:[1,0,['two']], reset:[0]});
});

test('same-length arrays are patched element by element', () => {
  const before = {helens:[{id:'a',owner:null},{id:'b',owner:null},{id:'c',owner:null}]};
  const after = structuredClone(before); after.helens[1].owner = 'blue';
  const {patch, result} = roundTrip(before, after);
  same(result, after);
  assert.deepEqual(patch, {helens:[0,{1:{owner:['blue']}}]});
});

test('key order survives patching without resending the members', () => {
  for (const [before, after] of [[{a:1,b:2},{b:2,a:1}], [{a:1,c:3},{a:1,b:2,c:3}], [{a:{x:1},b:[1,2],c:3},{c:3,d:4,a:{x:2},b:[1,2]}]]) same(roundTrip(before, after).result, after);
  const {patch, result} = roundTrip({a:{big:[1,2,3]},b:2}, {b:2,a:{big:[1,2,3]}});
  assert.deepEqual(patch, [['b','a'],{}]);
  assert.deepEqual(Object.keys(result), ['b','a']);
  const parsed = JSON.parse('{"__proto__":{"x":1},"a":1}');
  same(roundTrip({a:1}, parsed).result, parsed);
});

test('type changes and mismatched patches', () => {
  same(roundTrip({a:[1]}, {a:{0:1}}).result, {a:{0:1}});
  same(roundTrip({a:null}, {a:[]}).result, {a:[]});
  same(roundTrip({a:0}, {a:null}).result, {a:null});
  assert.throws(() => applyViewPatch({a:1}, {a:{b:[1]}}));
  assert.throws(() => applyViewPatch({a:{}}, {a:[0,0,[1]]}));
});

test('random edit sequences always reproduce the target view', () => {
  let seed = 12345;
  const random = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const value = depth => {
    const kind = random(depth > 2 ? 4 : 6);
    if (kind === 0) return random(5);
    if (kind === 1) return ['a','b','cards/theme/001-x.webp',''][random(4)];
    if (kind === 2) return [null,true,false][random(3)];
    if (kind === 3) return random(2) ? [] : {};
    if (kind === 4) return Array.from({length:random(5)}, () => value(depth + 1));
    return Object.fromEntries(Array.from({length:random(5)}, () => [['a','b','c','1','2','blue','red'][random(7)], value(depth + 1)]));
  };
  const mutate = node => {
    if (Array.isArray(node)) {
      const action = random(5);
      if (action === 0 || !node.length) node.splice(random(node.length + 1), 0, value(1));
      else if (action === 1) node.splice(random(node.length), 1);
      else if (action === 2) node.reverse();
      else node[random(node.length)] = random(2) ? value(1) : mutate(node[random(node.length)]);
      return node;
    }
    if (node && typeof node === 'object') {
      const keys = Object.keys(node), action = random(4);
      if (action === 0 || !keys.length) node[['a','b','c','d','1','7','blue'][random(7)]] = value(1);
      else if (action === 1) delete node[keys[random(keys.length)]];
      else { const key = keys[random(keys.length)]; node[key] = random(2) ? value(1) : mutate(node[key]); }
      return node;
    }
    return value(1);
  };
  for (let round = 0; round < 300; round++) {
    let current = {game:value(0), decks:value(0), log:[]}, client = structuredClone(current);
    for (let step = 0; step < 12; step++) {
      const next = structuredClone(current);
      for (let edits = random(3); edits >= 0; edits--) mutate(next[['game','decks','log'][random(3)]]);
      const patch = diffView(current, next);
      if (patch !== undefined) client = applyViewPatch(client, JSON.parse(JSON.stringify(patch)));
      same(client, next);
      current = next;
    }
  }
});

test('room updates preserve earlier snapshots and share untouched branches', () => {
  const base = {players:[{name:'Paris', cargo:['gift']}, {name:'Menelaos'}], log:['start']};
  const next = applyViewPatch(base, {players:[0,{0:{cargo:[1,0,['rope']]}}]});
  assert.deepEqual(base.players[0].cargo, ['gift']);
  assert.deepEqual(next.players[0].cargo, ['gift', 'rope']);
  assert.equal(next.players[1], base.players[1]);
  assert.equal(next.log, base.log);
});

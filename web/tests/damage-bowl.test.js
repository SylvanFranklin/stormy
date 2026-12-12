import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { damageBowl, damagePairs, damageToken, drawDamageWeight, drawStormFace, newDamageIds, stormDamageToken } from '../src/damage-rules.ts';
import { flipCargo } from '../src/turn-game.ts';
import { giftWeight } from '../src/ship-slots.ts';
import { finishStormCargo } from '../src/storm-resolution.ts';

test('web damage pairs and bowl match the workbook data', () => {
  const rows=readFileSync(new URL('../../data/damage-tokens.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1);
  const source=rows.map(row=>{const [front,back,quantity]=row.split(',').map(cell=>cell.trim()); return {front:front.toLowerCase(),back:back.toLowerCase(),quantity:Number(quantity)};});
  assert.deepEqual(damagePairs,source);
  const counts={};
  for (const pair of source) for (const weight of new Set([pair.front,pair.back])) {
    if (weight !== 'swept') counts[weight]=(counts[weight] || 0)+pair.quantity;
  }
  assert.deepEqual(Object.fromEntries(damageBowl.map(({weight,quantity})=>[weight,quantity])),counts);
});

test('damage weights are drawn in proportion to the bowl quantities', () => {
  const total = damageBowl.reduce((sum, entry) => sum + entry.quantity, 0);
  const counts = {};
  for (let index = 0; index < total; index++) {
    const weight = drawDamageWeight(max => { assert.equal(max, total); return index; });
    counts[weight] = (counts[weight] ?? 0) + 1;
  }
  assert.deepEqual(counts, Object.fromEntries(damageBowl.map(entry => [entry.weight, entry.quantity])));
});

test('damage-only draws cannot be flipped to swept, but damage faces can be flipped', () => {
  const token=damageToken('new',undefined,()=>0);
  const total=damagePairs.reduce((sum,pair)=>sum+pair.quantity,0);
  const mixedIndex=damagePairs.findIndex(pair=>pair.front==='heavy' && pair.back==='medium');
  const mixedOffset=damagePairs.slice(0,mixedIndex).reduce((sum,pair)=>sum+pair.quantity,0);
  const mixed=damageToken('mixed',undefined,max=>max===total ? mixedOffset : 0);
  const old={...token,id:'old'};
  const room={game:{activePlayer:'blue',phase:'hospitality',sack:{loading:true,damageIds:['new']},
    players:{blue:{cargo:[token,old,mixed]}}}};
  assert.equal(giftWeight(token),'heavy');
  assert.equal(flipCargo(room,'old'),false);
  assert.equal(flipCargo(room,'new'),false);
  room.game.sack.damageIds.push('mixed');
  assert.equal(flipCargo(room,'mixed'),true);
  assert.equal(giftWeight(mixed),'medium');
  room.game.sack.loading=false;
  assert.equal(flipCargo(room,'new'),false);
});

test('storm swept flips count toward movement and need not be loaded', () => {
  const token=damageToken('new',undefined,()=>0);
  const encounter={stage:'cargo',tokens:['swept','damage'],damageIds:['new']};
  const room={game:{activePlayer:'blue',phase:'voyage',stormEncounter:encounter,players:{blue:{cargo:[token]}}}};
  assert.equal(flipCargo(room,'new'),true);
  assert.equal(giftWeight(token),'swept');
  assert.equal(finishStormCargo(room),true);
  assert.deepEqual(encounter.tokens,['swept','swept']);
  assert.equal(room.game.players.blue.cargo.length,0);
  assert.equal(encounter.stage,'ready');
});

test('intercept, Leviathan, and Hostage damage cannot flip to swept', () => {
  for (const source of ['intercept','leviathan']) {
    const token=damageToken('d',undefined,()=>0);
    const room={game:{activePlayer:'blue',phase:'voyage',stormEncounter:{stage:'cargo',source,damageIds:['d']},players:{blue:{cargo:[token]}}}};
    assert.equal(flipCargo(room,'d'),false,source);
  }
  const token=damageToken('d',undefined,()=>0);
  const room={game:{activePlayer:'blue',phase:'hospitality',encounter:{portPending:true,damageIds:['d']},players:{blue:{cargo:[token]}}}};
  assert.equal(flipCargo(room,'d'),false);
});

test('a grouped storm settles the correct player’s flipped token', () => {
  const token=damageToken('red-token',undefined,()=>0);
  const encounter={stage:'cargo',tokens:['damage'],damageIds:['red-token']};
  const game={activePlayer:'red',phase:'voyage',stormEncounter:encounter,
    stormGroup:{players:{red:encounter},stage:'preparing'},
    players:{red:{cargo:[token]},blue:{cargo:[]}}};
  const room={game};
  assert.equal(flipCargo(room,'red-token'),true);
  assert.equal(finishStormCargo(room),true);
  assert.deepEqual(encounter.tokens,['swept']);
  assert.deepEqual(game.players.blue.cargo,[]);
});

test('damage loading tracks the correct storm player and hostage tokens', () => {
  const game={activePlayer:'blue',stormGroup:{players:{
    blue:{stage:'cargo',damageIds:['blue-damage']},red:{stage:'cargo',damageIds:['red-damage']}
  }}};
  assert.deepEqual(newDamageIds(game,'red'),['red-damage']);
  game.stormGroup.players.red.stage='waiting';
  assert.deepEqual(newDamageIds(game,'red'),[]);
  delete game.stormGroup;
  game.encounter={portPending:true,damageIds:['hostage-damage']};
  assert.deepEqual(newDamageIds(game),['hostage-damage']);
  game.encounter.portPending=false;
  assert.deepEqual(newDamageIds(game),[]);
});

test('damage draws preserve each physical pair and its quantity', () => {
  const total=damagePairs.reduce((sum,pair)=>sum+pair.quantity,0);
  let index=0;
  for (const pair of damagePairs) {
    for (let copy=0;copy<pair.quantity;copy++,index++) {
      const token=damageToken('d',undefined,max => max===total ? index : 0);
      assert.deepEqual(token.weights,{front:pair.front,back:pair.back});
      assert.notEqual(token.weights[token.faceUp ? 'front' : 'back'],'swept');
      for (const image of [token.front,token.back]) assert.ok(existsSync(new URL(`../public${image}`,import.meta.url)),image);
    }
  }
  assert.equal(index,total);
  const mixedIndex=damagePairs.findIndex(pair=>pair.front==='heavy' && pair.back==='medium');
  assert.notEqual(mixedIndex,-1);
  const mixedOffset=damagePairs.slice(0,mixedIndex).reduce((sum,pair)=>sum+pair.quantity,0);
  const first=damageToken('d',undefined,max=>max===total ? mixedOffset : 0), second=damageToken('d',undefined,max=>max===total ? mixedOffset : 1);
  assert.equal(first.weights[first.faceUp?'front':'back'],'heavy');
  assert.equal(second.weights[second.faceUp?'front':'back'],'medium');
});

test('a storm draw shows each face of each bowl token equally often', () => {
  const faces=damagePairs.flatMap(pair=>Array(pair.quantity).fill([pair.front,pair.back]).flat());
  const swept=faces.filter(face=>face==='swept').length, damage=faces.length-swept;
  const shown=[];
  for (let index=0;index<faces.length;index++) shown.push(drawStormFace(max=>{ assert.equal(max,faces.length); return index; }));
  assert.equal(shown.filter(face=>face==='swept').length,swept);
  const up={}, sweptBacked=[];
  for (let index=0;index<damage;index++) {
    const token=stormDamageToken('d',max=>{ assert.equal(max,damage); return index; });
    const face=token.weights[token.faceUp ? 'front' : 'back'];
    up[face]=(up[face] || 0)+1;
    if (Object.values(token.weights).includes('swept')) sweptBacked.push(token);
  }
  const expected={};
  for (const face of faces) if (face!=='swept') expected[face]=(expected[face] || 0)+1;
  assert.deepEqual(up,expected);
  assert.equal(sweptBacked.length,swept);
});

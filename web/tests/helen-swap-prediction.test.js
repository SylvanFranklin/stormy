import { test } from 'node:test';
import assert from 'node:assert/strict';
import { predictHelenSwap } from '../src/helen-swap-prediction.ts';
import { publicRoom, swapHelens } from '../src/turn-game.ts';

for (const [description, helens] of [
  ['both tokens', [{id:'a',identity:'helen',palaceId:'paphos',x:0,y:0}, {id:'b',identity:'princess',owner:'blue',palaceId:null,faceUp:true}]],
  ['palace token only', [{id:'a',identity:'helen',palaceId:'paphos',x:0,y:0}]],
  ['ship token only', [{id:'b',identity:'princess',owner:'blue',palaceId:null,faceUp:true}]],
]) test(`Helen swap prediction matches the public server state with ${description}`, () => {
  const room = {game:{phase:'hospitality',encounterStep:'helen',helenMode:'compare',activePlayer:'blue',palaceId:'paphos',helens,players:{blue:{cargo:[],themeHand:[],voyageHand:[]}}}};
  const before = publicRoom(room);
  const original = structuredClone(before);
  const prediction = predictHelenSwap(before, 'blue');
  assert.deepEqual(before, original);
  assert.equal(prediction.game.players, before.game.players);
  assert.ok(swapHelens(room));
  assert.deepEqual(prediction, publicRoom(room));
  assert.notEqual(prediction, before);
  assert.equal(predictHelenSwap(before, 'red'), before);
});

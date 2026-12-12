import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playVoyage, rotateVoyage, commitVoyage } from '../src/turn-game.ts';
import { reachableNodes, normalizedNode, gridNodeById } from '../src/voyage.ts';

test('Master Navigator permits free rotation before commitment only while aboard', () => {
  const path='/cards/voyage/01-winter-1.webp', other='/cards/voyage/02-winter-2.webp';
  const player={cargo:[{kind:'expert',name:'Master Navigator',slot:'gift-1'}],voyageHand:[path,other]};
  const room={lobby:{solo:false},game:{phase:'voyage',voyageStage:'select',activePlayer:'blue',playerOrder:['blue','red'],players:{blue:player,red:{voyageHand:[]}},voyageCommitted:{}},voyages:{},voyageInPlay:{}};
  assert.ok(playVoyage(room,path,'blue'));
  for (const angle of [-90,90,0,90]) { assert.ok(rotateVoyage(room,'blue',angle)); assert.equal(player.voyageRotation,angle); }
  assert.equal(rotateVoyage(room,'blue',45),false);
  player.cargo[0].slot=null; assert.equal(rotateVoyage(room,'blue',0),false);
  player.cargo[0].slot='gift-1'; assert.ok(playVoyage(room,other,'blue')); assert.equal(player.voyageRotation,0);
  assert.ok(rotateVoyage(room,'blue',-90)); assert.ok(commitVoyage(room,other,'blue')); assert.equal(player.voyageRotation,-90);
  assert.equal(rotateVoyage(room,'blue',90),false);
  room.game.voyageStage='resolve';
  assert.ok(rotateVoyage(room,'blue',90));
  assert.equal(player.voyageRotation,90);
  room.game.activePlayer='red';
  assert.equal(rotateVoyage(room,'blue',0),false);
});

test('rotation changes directional movement and combines with Shifting Wind', () => {
  const origin=normalizedNode(gridNodeById('5,5'));
  const destinations=(rotation, shifting=false)=>reachableNodes(origin,'winter-1',{},false,0,shifting,{},null,rotation).map(n=>n.id).sort();
  assert.notDeepEqual(destinations(90),destinations(0));
  assert.notDeepEqual(destinations(-90),destinations(90));
  assert.deepEqual(destinations(90,true),destinations(-90));
});

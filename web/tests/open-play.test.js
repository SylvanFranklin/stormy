import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialize, roomView } from '../room-engine.ts';

function room(openPlay) {
  const seats=[{color:'blue',name:'A',token:'a'},{color:'red',name:'B',token:'b'}];
  const r={pieces:{},log:[],boardVersion:0,lobby:{started:true,seats}};
  initialize(r);
  r.game.players.red.themeHand=['/cards/theme/1-test.webp'];
  r.game.players.red.voyageHand=['/cards/voyage/1-test.webp'];
  const token=r.game.helens[0]; token.owner='red'; token.faceUp=false; token.palaceId=null;
  r.openPlay=openPlay;
  return {r,seats,token};
}

test('other seats see only hand sizes and face-down Helens without open play',()=>{
  const {r,seats,token}=room(false), view=roomView(r,seats[0]);
  assert.deepEqual(view.game.players.red.themeHand,[]);
  assert.equal(view.game.players.red.themeHandCount,1);
  assert.equal(view.game.helens.find(t=>t.id===token.id).identity,undefined);
});

test('open play shows every hand and every ship Helen',()=>{
  const {r,seats,token}=room(true), view=roomView(r,seats[0]);
  assert.deepEqual(view.game.players.red.themeHand,['/cards/theme/1-test.webp']);
  assert.deepEqual(view.game.players.red.voyageHand,['/cards/voyage/1-test.webp']);
  assert.equal(view.game.helens.find(t=>t.id===token.id).identity,token.identity);
  assert.ok(view.game.helens.filter(t=>!t.owner).every(t=>t.identity===undefined));
});

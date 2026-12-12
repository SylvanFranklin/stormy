import { test } from 'node:test';
import assert from 'node:assert/strict';
import { predictGiftFlips } from '../src/gift-flip-prediction.ts';
import gifts from '../gifts.json' with {type:'json'};

test('predicts Rats loading into a heavy slot', () => {
  const rat=gifts.find(g=>g.names.front==='Rats');
  const snapshot={game:{phase:'hospitality',players:{blue:{cargo:[
    {id:'cargo',slot:'gift-2',faceUp:true,weights:{front:'medium'}},
    {...rat,id:'rats',slot:null,faceUp:true},
  ]}}}};
  const result=predictGiftFlips(snapshot,[{type:'move-cargo',id:'cargo',slot:null,player:'blue'},{type:'move-cargo',id:'rats',slot:'gift-4',player:'blue'}]);
  assert.equal(result.game.players.blue.cargo.find(g=>g.id==='rats').slot,'gift-4','Rats stay in staging until loaded, then fit heavy slots');
  assert.equal(snapshot.game.players.blue.cargo[1].slot,null);
});

test('predicts returning incompatible flipped damage to staging', () => {
  const snapshot={game:{phase:'hospitality',players:{blue:{cargo:[{id:'d',kind:'damage',faceUp:true,slot:'gift-4',weights:{front:'heavy',back:'swept'}}]}}}};
  const result=predictGiftFlips(snapshot,[{type:'flip-cargo',id:'d',player:'blue'}]);
  assert.equal(result.game.players.blue.cargo[0].slot,null);
  assert.equal(result.game.players.blue.cargo[0].faceUp,false);
  assert.equal(snapshot.game.players.blue.cargo[0].slot,'gift-4');
});

test('pending flips replay over snapshots without changing authoritative state', () => {
  const snapshot = {game:{players:{blue:{cargo:[{id:'a',faceUp:false}]}}},boardGifts:{b:{faceUp:true}}};
  const cargo={type:'flip-cargo',id:'a',player:'blue'};
  const board={type:'flip-upkeep-gift',id:'b',player:'blue'};
  const original=structuredClone(snapshot);
  const predicted=predictGiftFlips(snapshot,[cargo,board,cargo]);
  assert.deepEqual(snapshot,original);
  assert.equal(predicted.game.players.blue.cargo[0].faceUp,false);
  assert.equal(predicted.boardGifts.b.faceUp,false);
  assert.equal(snapshot.boardGifts.b.faceUp,true);
  assert.equal(predictGiftFlips(snapshot,[cargo]).game.players.blue.cargo[0].faceUp,true);
  assert.equal(predictGiftFlips(snapshot,[]),snapshot);
});

test('predicts ship and palace moves in order over a snapshot', async () => {
  const {palaces} = await import('../src/palaces.ts');
  const palace=palaces[0];
  const snapshot={game:{phase:'upkeep',alliances:{[palace.id]:['blue']},upkeep:{stage:'generate',palaces:[{palaceId:palace.id}]},players:{blue:{cargo:[{id:'a',slot:'gift-2'}]}}},boardGifts:{b:{faceUp:true}}};
  const actions=[{type:'move-upkeep-gift',id:'a',slot:'stored',player:'blue'}, {type:'move-upkeep-gift',id:'b',slot:'gift-3',player:'blue'}];
  const predicted=predictGiftFlips(snapshot,actions);
  assert.equal(predicted.boardGifts.a.palaceArea,'stored');
  assert.equal(predicted.boardGifts.b,undefined);
  assert.equal(predicted.game.players.blue.cargo[0].id,'b');
  assert.equal(predicted.game.players.blue.cargo[0].slot,'gift-3');
  assert.equal(snapshot.game.players.blue.cargo[0].id,'a');
});

test('predicts moving a ship gift to staging and back', () => {
  const snapshot={game:{phase:'paris',players:{blue:{cargo:[{id:'a',slot:'gift-2'}]}}}};
  const actions=[{type:'move-cargo',id:'a',slot:null,player:'blue'},{type:'move-cargo',id:'a',slot:'gift-3',player:'blue'}];
  assert.equal(predictGiftFlips(snapshot,[actions[0]]).game.players.blue.cargo[0].slot,null);
  assert.equal(predictGiftFlips(snapshot,actions).game.players.blue.cargo[0].slot,'gift-3');
});

test('predicts stacking across ship and palace without changing the snapshot', async () => {
  const {giftCatalog} = await import('../src/gift-stacks.ts');
  const template=giftCatalog.find(g => g.stacking?.front);
  assert.ok(template);
  const snapshot={game:{players:{blue:{cargo:[{...template,id:'a',faceUp:true,slot:'gift-2'}]}}},boardGifts:{b:{...template,faceUp:true}}};
  const original=structuredClone(snapshot);
  const result=predictGiftFlips(snapshot,[{type:'stack-gifts',id:'b',targetId:'a',player:'blue'}]);
  assert.deepEqual(snapshot,original);
  assert.equal(result.boardGifts.b,undefined);
  assert.equal(result.game.players.blue.cargo[0].components.length,2);
  assert.ok(snapshot.boardGifts.b);
});


test('replays actions for different players without mutating the input', () => {
  const snapshot={game:{players:{blue:{cargo:[{id:'a',faceUp:true}]},red:{cargo:[{id:'b',faceUp:false}]}}}};
  const original=structuredClone(snapshot);
  const result=predictGiftFlips(snapshot,[{type:'flip-cargo',id:'a',player:'blue'},{type:'flip-cargo',id:'b',player:'red'}]);
  assert.equal(result.game.players.blue.cargo[0].faceUp,false);
  assert.equal(result.game.players.red.cargo[0].faceUp,true);
  assert.deepEqual(snapshot,original);
});

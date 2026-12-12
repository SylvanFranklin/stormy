import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrial, actTrial } from '../src/trial-multiplayer.ts';
import { startLineage, takeLineageGift } from '../src/trial-spoils.ts';
import catalog from '../cards.json' with {type:'json'};

const lineage=catalog.combat.find(card=>card.endsWith('-compare-lineage.webp'));
const gift=(id)=>({id,front:'/gifts/a.webp',back:'/gifts/b.webp',weights:{front:'light',back:'light'},slot:'gift-1'});

test('Compare Lineage ends the duel at current hit points and allows gift taking', () => {
  const trial=createTrial(catalog.combat); trial.hands[0].push(lineage);
  assert.ok(actTrial(trial,0,'trial-play',['Blue','Red'],lineage));
  assert.ok(actTrial(trial,1,'trial-pass',['Blue','Red']));
  assert.match(trial.outcome,/Comparing lineage ended the duel; the duel is a draw/);
  assert.equal(trial.winner,null); assert.equal(trial.lineage,true);
});

test('each combatant may take one gift from the other after Compare Lineage', () => {
  const room={game:{players:{blue:{cargo:[gift('b1'),gift('b2')]},red:{cargo:[gift('r1')]}},helens:[{id:'h',owner:'red'}],trialMeeting:{players:['blue','red'],declined:[],stage:'combat',turn:0,route:[],others:[],ignoreStorm:false}}};
  startLineage(room);
  assert.equal(room.game.trialMeeting.stage,'lineage'); assert.deepEqual(room.game.trialMeeting.lineageDone,[]);
  assert.equal(takeLineageGift(room,'blue','h'),false,'Helens cannot be taken');
  assert.equal(takeLineageGift(room,'blue','b1'),false,'own gifts cannot be taken');
  assert.ok(takeLineageGift(room,'blue','r1'));
  assert.deepEqual(room.game.players.blue.cargo.map(g=>g.id),['b1','b2','r1']); assert.deepEqual(room.game.players.red.cargo,[]);
  assert.equal(takeLineageGift(room,'blue','b2'),false,'only one gift each');
  assert.ok(takeLineageGift(room,'red','b2'));
  assert.deepEqual(room.game.trialMeeting.lineageDone,['blue','red']);
  const empty={game:{players:{blue:{cargo:[]},red:{cargo:[gift('r1')]}},trialMeeting:{players:['blue','red'],stage:'combat'}}};
  startLineage(empty); assert.deepEqual(empty.game.trialMeeting.lineageDone,['red']);
});

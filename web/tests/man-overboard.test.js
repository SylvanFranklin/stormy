import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playManOverboard } from '../src/theme-cards.ts';
import { rollStorm, adjustStormDie } from '../src/storm-resolution.ts';
import { manOverboardTargets } from '../src/theme-implementation.ts';
import { withServer, send } from './helpers/server.js';
const card='/cards/theme/042-man-overboard.webp';
function room(experts=[],stage='roll') {
  return {log:[], decks:{theme:{draw:[],discard:[]},experts:{draw:[],discard:[]}}, game:{activePlayer:'blue',players:{blue:{cargo:experts,themeHand:[]},red:{cargo:[],themeHand:[card]}},stormEncounter:{stage,sea:'test',water:{shade:'dark'},modifier:null,...(stage==='result'?{roll:{dice:[1,1],difference:0,modifiers:[],total:0},tokens:[],damageIds:[]}:{})}}};
}
test('Man Overboard requires a valid storm target and a selected expert',()=>{
  const expert={id:'expert1',kind:'expert',front:'/experts/test.webp',slot:'expert-1'};
  const r=room([expert]);
  assert.deepEqual(manOverboardTargets(r.game),['blue']);
  assert.equal(playManOverboard(r,'red',card,'blue'),false);
  assert.equal(playManOverboard(r,'red',card,'red','expert1'),false);
  assert.equal(playManOverboard(r,'red',card,'blue','expert1'),true);
  assert.equal(r.game.players.blue.cargo.length,0);
  assert.equal(r.decks.experts.discard.length,1);
  assert.deepEqual(r.decks.theme.discard,[card]);
});
test('an extra storm token survives rolling, die changes and rerolls',()=>{
  const r=room();
  assert.equal(playManOverboard(r,'red',card,'blue',undefined,()=>0),true);
  assert.deepEqual(r.game.stormEncounter.extraStormTokens,['damage']);
  assert.equal(rollStorm(r,()=>1),true);
  assert.deepEqual(r.game.stormEncounter.tokens,['damage']);
  assert.equal(adjustStormDie(r,0,()=>0,dice=>{dice[0]=3;return dice}),true);
  assert.equal(r.game.stormEncounter.tokens.length,3);
  assert.equal(adjustStormDie(r,0,()=>0,dice=>{dice[0]=1;return dice}),true);
  assert.deepEqual(r.game.stormEncounter.tokens,['damage']);
  assert.equal(rollStorm(r,()=>1,true),true);
  assert.deepEqual(r.game.stormEncounter.tokens,['damage']);
  assert.equal(r.game.players.blue.cargo.filter(g=>g.kind==='damage').length,1);
});
test('an extra swept token can be added after the roll and invalid windows are rejected',()=>{
  const r=room([], 'result');
  assert.equal(playManOverboard(r,'red',card,'blue',undefined,()=>63),true);
  assert.deepEqual(r.game.stormEncounter.tokens,['swept']);
  assert.equal(adjustStormDie(r,0,()=>0,dice=>dice),true);
  assert.deepEqual(r.game.stormEncounter.tokens,['swept']);
  const bad=room(); bad.game.stormEncounter.source='leviathan';
  assert.equal(playManOverboard(bad,'red',card,'blue'),false);
});

test('group storms target the selected ship and reject heroes outside the storm',()=>{
  const r=room();
  const redEncounter={stage:'result',sea:'test',water:{shade:'dark'},modifier:null,roll:{dice:[1,1],difference:0,modifiers:[],total:0},tokens:[],damageIds:[]};
  r.game.stormGroup={stage:'preparing',players:{blue:r.game.stormEncounter,red:redEncounter},order:['blue','red'],activePlayer:'blue',step:0};
  assert.deepEqual(manOverboardTargets(r.game),['blue','red']);
  assert.equal(playManOverboard(r,'red',card,'green'),false);
  assert.equal(playManOverboard(r,'red',card,'red',undefined,()=>63),true);
  assert.deepEqual(redEncounter.tokens,['swept']);
  assert.equal(r.game.stormEncounter.stage,'roll');
});
test('discarding an expert helmsman recalculates an existing storm roll',()=>{
  const expert={id:'helm',kind:'expert',front:'/experts/expert-helmsman.webp',slot:'expert-1'};
  const r=room([expert]);
  let dice=[1,3];
  assert.equal(rollStorm(r,(...args)=>args.length===2 ? dice.shift() : 1),true);
  assert.equal(r.game.stormEncounter.tokens.length,1);
  assert.equal(playManOverboard(r,'red',card,'blue','helm',()=>1),true);
  assert.equal(r.game.stormEncounter.roll.total,2);
  assert.equal(r.game.stormEncounter.tokens.length,2);
});

test('server permits another hero and a solo host to play during storm resolution', async () => {
  const r=room([], 'result');
  r.boardVersion=2; r.themeCatalogVersion=6; r.pieces={blue:{x:.2,y:.2},red:{x:.3,y:.3}}; r.voyages={}; r.voyageInPlay={};
  r.game.phase='voyage'; r.game.turn=1; r.game.season='winter'; r.game.helens=[]; r.game.playerOrder=['blue','red'];
  for (const player of Object.values(r.game.players)) { player.voyageHand=[]; player.voyageSeas=[]; }
  r.lobby={started:true,seats:[{color:'blue',name:'Blue',token:'blue'},{color:'red',name:'Red',token:'red'}]};
  const solo=structuredClone(r); solo.lobby.solo=true; solo.game.stormEncounter=room().game.stormEncounter;
  const group=structuredClone(solo); group.game.players.green={cargo:[],themeHand:[],voyageHand:[],voyageSeas:[]}; group.game.playerOrder.push('green'); group.pieces.green={x:.4,y:.4};
  group.game.stormGroup={stage:'preparing',players:{blue:structuredClone(group.game.stormEncounter),green:structuredClone(group.game.stormEncounter)},order:['blue','green'],activePlayer:'blue',step:0};
  await withServer({rooms:{multi:r,solo,group}}, async server => {
    for (const [roomId,token] of [['multi','red'],['solo','blue'],['group','blue']]) {
      const {socket:ws,initial}=await server.open(`room=${roomId}&token=${token}`);
      if (roomId==='solo') { assert.deepEqual(initial.game.soloStormResponse.players,['red']); assert.equal(initial.game.soloStormResponse.target,'blue'); assert.deepEqual(initial.game.players.red.themeHand,[card]); }
      if (roomId==='group') {
        assert.deepEqual(initial.game.soloStormResponse.targets,['blue','green']);
        assert.equal(initial.game.stormGroup.players.blue.soloResponsesStarted,true);
        assert.equal(initial.game.stormGroup.players.green.soloResponsesStarted,true);
        const resumed=await send(ws,{type:'pass-solo-storm-response'}); assert.equal(resumed.game.soloStormResponse,undefined);
        continue;
      }
      const state=await send(ws,{type:'play-man-overboard',path:card,target:'blue',color:'red'});
      if (roomId==='solo') {
        assert.equal(state.game.stormEncounter.extraStormTokens.length,1);
        const resumed=await send(ws,{type:'pass-solo-storm-response'}); assert.equal(resumed.game.soloStormResponse,undefined); assert.equal(resumed.game.activePlayer,'blue');
      } else assert.equal(state.game.stormEncounter.tokens.length,1);
      assert.ok(state.decks.theme.discard.includes(card));
    }
  });
});

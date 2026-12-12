import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sweepPalaceEligible, seaAt, shipWater, stormModifier, detectStorm, chooseSeaGodPalace, rollStorm, adjustStormDie, advanceStorm, finishStormCargo, stormArrival, finishStormArrival, completeStormArrival, beginStormSweep, finishShipwreck, restoreStormTokens } from '../src/storm-resolution.ts';
import { gridNodes } from '../src/voyage.ts';
import { boardSize, stormSites, wreckSites } from '../src/board-sites.ts';
import { palaces, palaceGeography, palaceConnectedToSea } from '../src/palaces.ts';
import { flipCargo } from '../src/turn-game.ts';
const position = p => ({x:p.x/boardSize.width,y:p.y/boardSize.height});
function room() {
  const storm=position(stormSites.find(s=>s.x===452));
  const node=gridNodes.find(n=>shipWater(position(n))?.sea==='lykion-pelagos' && shipWater(position(n)).shade==='dark');
  return {storm,pieces:{blue:position(node)},game:{players:{blue:{cargo:[]}}},decks:{gifts:{discard:[]}}};
}
test('Fair Wind storm immunity ends when its voyage ends', () => {
  const r=room();
  r.game.activePlayer='blue'; r.game.roundPhase='voyage'; r.game.voyageStage='fair-wind';
  r.game.players.blue.fairWind=true; r.game.players.blue.voyageDone=false;
  assert.equal(detectStorm(r),false);
  r.game.players.blue.voyageDone=true; r.game.voyageStage='resolve';
  assert.ok(detectStorm(r));
});

test('storm sites classify into distinct seas and shallow water overrides sea modifiers',()=>{
  assert.equal(new Set(stormSites.map(s=>seaAt(position(s)))).size,5);
  assert.deepEqual(stormModifier({sea:'libykon-pelagos',shade:'light'}),{label:'Shallow water',value:2});
  assert.equal(stormModifier({sea:'libykon-pelagos',shade:'dark'}).value,1);
});
test('Doldrums prevents storm encounters in the storm sea',()=>{
  const r=room(); r.game.doldrums=true;
  assert.equal(detectStorm(r),false); assert.equal(r.game.stormEncounter,undefined);
  r.game.doldrums=false; assert.ok(detectStorm(r));
});
test('collision rolls once, draws damage and requires it to be loaded before arrival',()=>{
  const r=room(); assert.ok(detectStorm(r)); assert.equal(detectStorm(r),false);
  const numbers=[1,2,0,63,63]; assert.ok(rollStorm(r,()=>numbers.shift())); assert.equal(rollStorm(r),false);
  assert.equal(r.game.stormEncounter.roll.total,3); assert.deepEqual(r.game.stormEncounter.tokens,['damage','swept','swept']);
  assert.ok(advanceStorm(r)); assert.equal(finishStormCargo(r),false);
  r.game.players.blue.cargo[0].slot='gift-4'; assert.ok(finishStormCargo(r)); assert.ok(stormArrival(r)); const palace=palaces.find(p=>sweepPalaceEligible(r,p)); assert.ok(chooseSeaGodPalace(r,palace.id)); assert.equal(r.game.stormEncounter.stage,'arrival'); assert.equal(r.game.stormEncounter.palaceId,palace.id); assert.equal(stormArrival(r),false); assert.equal(finishStormArrival(r).id,palace.id); assert.equal(r.game.stormEncounter,undefined);
});
test('swept-only draws are shown before continuing without loading cargo',()=>{
  const r=room(); detectStorm(r); const numbers=[1,2,63,63,63]; rollStorm(r,()=>numbers.shift());
  assert.deepEqual(r.game.stormEncounter.tokens,['swept','swept','swept']);
  assert.ok(advanceStorm(r)); assert.equal(r.game.stormEncounter.stage,'cargo');
  assert.equal(r.game.players.blue.cargo.length,3);
  assert.ok(finishStormCargo(r)); assert.equal(r.game.stormEncounter.stage,'ready');
});
test('a swept result can be flipped to its paired damage and loaded',()=>{
  const r=room(); r.game.activePlayer='blue'; detectStorm(r);
  const values=[1,2,63,63,63]; rollStorm(r,()=>values.shift()); advanceStorm(r);
  const id=r.game.stormEncounter.sweptIds[0], token=r.game.players.blue.cargo.find(g=>g.id===id);
  assert.equal(token.weights[token.faceUp?'front':'back'],'swept');
  assert.ok(flipCargo(r,id)); assert.notEqual(token.weights[token.faceUp?'front':'back'],'swept');
  assert.equal(finishStormCargo(r),false); token.slot='gift-4';
  assert.ok(finishStormCargo(r)); assert.deepEqual(r.game.stormEncounter.tokens,['damage','swept','swept']);
  assert.ok(r.game.players.blue.cargo.some(g=>g.id===id));
});
test('saved storm cargo restores missing swept token pairs only once',()=>{
  const r=room(); r.game.activePlayer='blue'; r.game.stormEncounter={stage:'cargo',tokens:['swept'],damageIds:[]};
  restoreStormTokens(r); restoreStormTokens(r);
  const {sweptIds}=r.game.stormEncounter;
  assert.equal(sweptIds.length,1); assert.equal(r.game.players.blue.cargo.length,1);
  assert.ok(flipCargo(r,sweptIds[0]));
});
test('heavy damage in all middle slots produces a shipwreck after loading',()=>{
  const r=room(); r.game.players.blue.cargo=[4,5,6].map(n=>({id:`damage-${n}`,kind:'damage',slot:`gift-${n}`,weights:{front:'heavy',back:'heavy'}}));
  r.game.stormEncounter={stage:'cargo',tokens:['damage']};
  assert.ok(finishStormCargo(r)); assert.equal(r.game.stormEncounter.stage,'shipwreck');
  assert.ok(finishShipwreck(r)); assert.equal(r.game.players.blue.shipwrecked,true);
});
test('five damage tokens do not wreck without all three heavy middle slots',()=>{
  const r=room(); r.game.players.blue.cargo=[2,3,4,5,7].map(n=>({id:`damage-${n}`,kind:'damage',slot:`gift-${n}`,weights:{front:'heavy',back:'heavy'}}));
  r.game.stormEncounter={stage:'cargo',tokens:['damage']};
  assert.ok(finishStormCargo(r)); assert.equal(r.game.stormEncounter.stage,'ready');
});
test('storm cargo cannot be left with staged damage and discards only staged gifts',()=>{
  const r=room(); r.game.stormEncounter={stage:'cargo',tokens:['damage']};
  r.game.players.blue.cargo=[{id:'loaded',front:'loaded',slot:'gift-2'}, {id:'staged',front:'staged',slot:null}, {id:'damage',kind:'damage',slot:null}];
  assert.equal(finishStormCargo(r),false); assert.equal(r.game.players.blue.cargo.length,3);
  r.game.players.blue.cargo[2].slot='gift-4'; assert.ok(finishStormCargo(r));
  assert.deepEqual(r.game.players.blue.cargo.map(g=>g.id),['loaded','damage']); assert.deepEqual(r.decks.gifts.discard.map(g=>g.front),['staged']);
});
test('shipwreck discards the interrupted voyage and the rest of the hand once',()=>{
  const r=room(), selected='/cards/voyage/001-winter-01.webp', remaining='/cards/voyage/002-winter-02.webp';
  r.game.activePlayer='blue'; r.game.phase='voyage'; r.game.players.blue.voyageHand=[selected,remaining];
  r.game.stormEncounter={stage:'shipwreck',sea:'lykion-pelagos',tokens:[],pendingVoyage:true};
  r.voyages={blue:'winter-1'}; r.voyageInPlay={blue:selected}; r.decks['voyage-winter']={draw:[],discard:[]};
  r.decks.theme={draw:[],discard:[]}; r.game.players.blue.masterShipwork='master'; r.game.players.blue.priorityVoyage=selected;
  assert.ok(finishShipwreck(r)); assert.deepEqual(r.game.players.blue.voyageHand,[]);
  assert.deepEqual(r.decks['voyage-winter'].discard,[selected,remaining]);
  assert.equal(r.voyageInPlay.blue,undefined);
  assert.deepEqual(r.decks.theme.discard,['master']); assert.equal(r.game.players.blue.masterShipwork,undefined); assert.equal(r.game.players.blue.priorityVoyage,undefined);
});
test('admin reroll replaces only the damage created by the previous roll',()=>{
  const r=room(); r.game.players.blue.cargo.push({id:'existing',kind:'damage',slot:'gift-4'}); detectStorm(r);
  const first=[1,2,0,1,1]; assert.ok(rollStorm(r,()=>first.shift()));
  const oldIds=[...r.game.stormEncounter.damageIds,...r.game.stormEncounter.sweptIds];
  const second=[1,2,1,1,1]; assert.ok(rollStorm(r,()=>second.shift(),true));
  assert.equal(r.game.players.blue.cargo.length,4);
  assert.ok(oldIds.every(id=>!r.game.players.blue.cargo.some(g=>g.id===id)));
});
test('swept travel records each sea crossed before the voyage draw',()=>{
  const r=room(); Object.assign(r.game.players.blue,{voyageThemePending:true,voyageSeas:['lykion-pelagos']});
  r.game.stormEncounter={stage:'ready',sea:'lykion-pelagos',tokens:['swept','swept']};
  assert.ok(stormArrival(r)); assert.equal(new Set(r.game.players.blue.voyageSeas).size,3);
});

test('storm arrival avoids sacked palaces',()=>{
  const first=room(); first.game.stormEncounter={stage:'ready',sea:'lykion-pelagos',tokens:[]}; const blocked=stormArrival(first);
  const second=room(); second.game.sackedPalaces={[blocked.id]:['blue']}; second.game.stormEncounter={stage:'ready',sea:'lykion-pelagos',tokens:[]}; const destination=stormArrival(second);
  assert.ok(destination); assert.notEqual(destination.id,blocked.id);
});


test('adjusting a storm die wraps and reconciles only tokens from that roll',()=>{
  const r=room(); r.game.players.blue.cargo.push({id:'existing',kind:'damage',slot:'gift-4'}); detectStorm(r);
  const numbers=[1,6,0,63,0,63,0,63,0]; assert.ok(rollStorm(r,()=>numbers.shift()));
  assert.ok(adjustStormDie(r,1)); assert.deepEqual(r.game.stormEncounter.roll.dice,[1,1]); assert.equal(r.game.stormEncounter.roll.total,2); assert.deepEqual(r.game.stormEncounter.tokens,['damage','swept']); assert.equal(r.game.players.blue.cargo.length,3);
  assert.ok(adjustStormDie(r,1,()=>0)); assert.equal(r.game.stormEncounter.roll.total,3); assert.deepEqual(r.game.stormEncounter.tokens,['damage','swept','damage']); assert.equal(r.game.players.blue.cargo.length,4); assert.equal(adjustStormDie(r,2),false);
  assert.ok(advanceStorm(r)); assert.equal(adjustStormDie(r,0),false);
});

test('sweep moves the ship with the storm in separate steps and excludes occupied palaces', async ()=>{
  const {beginStormSweep,stepStormSweep}=await import('../src/storm-resolution.ts');
  const r=room(); r.game.activePlayer='blue'; r.game.players.blue.voyageSeas=[]; r.game.players.blue.voyageThemePending=true;
  r.game.stormEncounter={stage:'ready',sea:'lykion-pelagos',tokens:['swept','swept']};
  const destinations=palaces.filter(p=>palaceGeography[p.id].seas.includes('aigyption-pelagos'));
  r.pieces.red=position(destinations[0]); r.game.sackedPalaces=Object.fromEntries(destinations.slice(2).map(p=>[p.id,['red']]));
  assert.ok(beginStormSweep(r)); const start={...r.storm}; assert.deepEqual(r.pieces.blue,start);
  assert.ok(stepStormSweep(r)); assert.notDeepEqual(r.storm,start); assert.deepEqual(r.pieces.blue,r.storm); assert.equal(r.game.stormEncounter.stage,'sweeping');
  assert.ok(stepStormSweep(r)); assert.deepEqual(r.pieces.blue,r.storm); assert.equal(r.game.stormEncounter.stage,'sweep-drop'); assert.ok(stepStormSweep(r)); assert.equal(r.game.stormEncounter.stage,'sweep-choice'); assert.equal(chooseSeaGodPalace(r,destinations[0].id),false); assert.ok(chooseSeaGodPalace(r,destinations[1].id)); assert.equal(r.game.stormEncounter.palaceId,destinations[1].id);
});

test('sweep picker rejects another ship at the palace voyage grid node', () => {
  const r=room();
  const palace=palaces.find(p=>p.id==='paphos');
  r.storm=position(stormSites.find(site=>seaAt(position(site))==='aigyption-pelagos'));
  r.game.stormEncounter={stage:'sweep-choice',tokens:['swept']};
  r.pieces.red=position(gridNodes.find(node=>node.id===palace.node));
  assert.equal(sweepPalaceEligible(r,palace),false);
  assert.equal(chooseSeaGodPalace(r,palace.id),false);
  delete r.pieces.red;
  assert.equal(sweepPalaceEligible(r,palace),true);
  assert.equal(chooseSeaGodPalace(r,palace.id),true);
});

test('sweep destinations follow connected sea circles around Cyprus', () => {
  const r=room(); r.game.activePlayer='blue';
  const palace=id=>palaces.find(p=>p.id===id);
  r.storm=position(stormSites.find(site=>seaAt(position(site))==='issikon-pelagos'));
  r.game.stormEncounter={stage:'sweep-choice',tokens:['swept']};
  assert.equal(sweepPalaceEligible(r,palace('lapethos')),true);
  assert.equal(sweepPalaceEligible(r,palace('enkomi')),false);
  assert.equal(chooseSeaGodPalace(r,'enkomi'),false);
  r.storm=position(stormSites.find(site=>seaAt(position(site))==='pelagos-tyron'));
  assert.equal(sweepPalaceEligible(r,palace('enkomi')),true);
  assert.equal(sweepPalaceEligible(r,palace('lapethos')),false);
  assert.equal(palaceConnectedToSea(palace('kourion'),'aigyption-pelagos'),false);
  r.storm=position(stormSites.find(site=>seaAt(position(site))==='aigyption-pelagos'));
  assert.equal(sweepPalaceEligible(r,palace('kourion')),false);
  assert.equal(chooseSeaGodPalace(r,'kourion'),false);
  assert.equal(sweepPalaceEligible(r,palace('paphos')),true);
  assert.equal(palaceConnectedToSea(palace('kourion'),'pelagos-tyron'),true);
  assert.equal(palaceConnectedToSea(palace('thebes'),'aigyption-pelagos'),false);
});

test('a sweep into Aigyption Pelagos shipwrecks if only Kourion is open', () => {
  const r=room(); r.game.activePlayer='blue';
  r.storm=position(stormSites.find(site=>seaAt(position(site))==='aigyption-pelagos'));
  r.game.sackedPalaces=Object.fromEntries(palaces.filter(p=>p.id!=='kourion').map(p=>[p.id,['red']]));
  r.game.stormEncounter={stage:'ready',tokens:['swept']};
  assert.equal(stormArrival(r,true),true);
  assert.equal(r.game.stormEncounter.stage,'shipwreck');
});

test('a sweep shipwrecks when only a palace connected to another sea is open', () => {
  const r=room(); r.game.activePlayer='blue';
  r.storm=position(stormSites.find(site=>seaAt(position(site))==='issikon-pelagos'));
  r.game.sackedPalaces=Object.fromEntries(palaces.filter(p=>p.id!=='enkomi').map(p=>[p.id,['red']]));
  r.game.stormEncounter={stage:'ready',tokens:['swept']};
  assert.equal(stormArrival(r,true),true);
  assert.equal(r.game.stormEncounter.stage,'shipwreck');
});

test('a ship hit on a border arrives in the storm destination sea', async () => {
  const {stepStormSweep}=await import('../src/storm-resolution.ts');
  const point=position(gridNodes.find(n=>n.id==='5,11'));
  for (const sea of ['libykon-pelagos','aigyption-pelagos']) {
    const r=room(); r.game.activePlayer='blue'; r.pieces.blue=point;
    r.storm=position(stormSites.find(site=>seaAt(position(site))===sea));
    assert.ok(detectStorm(r));
    Object.assign(r.game.stormEncounter,{stage:'ready',tokens:['swept']});
    assert.ok(beginStormSweep(r)); assert.ok(stepStormSweep(r));
    const destinationSea=seaAt(r.storm);
    assert.ok(stepStormSweep(r));
    assert.equal(r.game.stormEncounter.stage,'sweep-choice');
    const palace=palaces.find(p=>sweepPalaceEligible(r,p)); assert.ok(chooseSeaGodPalace(r,palace.id));
    assert.ok(palaceConnectedToSea(palace,destinationSea));
  }
});
test('sweep without an available palace leads to shipwreck', async ()=>{
  const {beginStormSweep,stepStormSweep}=await import('../src/storm-resolution.ts');
  const palaces=(await import('../src/palaces.json',{with:{type:'json'}})).default;
  const r=room(); r.game.activePlayer='blue'; r.game.players.blue.voyageSeas=[]; r.game.players.blue.voyageThemePending=true;
  r.game.sackedPalaces=Object.fromEntries(palaces.map(p=>[p.id,['red']]));
  r.game.stormEncounter={stage:'ready',sea:'lykion-pelagos',tokens:['swept']};
  assert.ok(beginStormSweep(r)); assert.ok(stepStormSweep(r)); assert.ok(stepStormSweep(r)); assert.equal(r.game.stormEncounter,undefined);
  assert.equal(r.game.players.blue.shipwrecked,true);
});

test('a swept ship cannot land in another sea when its destination has no open palace', () => {
  const r=room(); r.game.activePlayer='blue';
  r.game.sackedPalaces={libya:['red']};
  r.game.stormEncounter={stage:'ready',sea:'lykion-pelagos',tokens:['swept']};
  assert.equal(stormArrival(r),true);
  assert.equal(seaAt(r.storm),'libykon-pelagos');
  assert.equal(r.game.stormEncounter.stage,'shipwreck');
  assert.equal(r.game.stormEncounter.noAvailablePalace,true);
});

test('a sea circle crossing a region border is hit from either sea',()=>{
  const node=gridNodes.find(n=>n.id==='5,11'), point=position(node);
  for (const sea of ['libykon-pelagos','aigyption-pelagos']) {
    const storm=stormSites.find(site=>seaAt(position(site))===sea), r=room();
    r.pieces.blue=point; r.storm=position(storm);
    assert.ok(detectStorm(r), `storm in ${sea} should hit ${node.id}`);
    assert.equal(r.game.stormEncounter.water.sea,sea);
  }
  const r=room(); r.pieces.blue=point;
  r.storm=position(stormSites.find(site=>seaAt(position(site))==='pelagos-tyron'));
  assert.equal(detectStorm(r),false);
});


test('expert helmsman on the ship reduces storm results without going below zero',()=>{
  const r=room();
  r.game.players.blue.cargo.push({id:'helm',kind:'expert',front:'/experts/expert-helmsman.webp',slot:'gift-2'});
  r.game.stormEncounter={stage:'roll',modifier:null};
  const dice=[2,2]; assert.ok(rollStorm(r,()=>dice.shift()));
  assert.deepEqual(r.game.stormEncounter.roll.modifiers,[{label:'Expert Helmsman',value:-1}]);
  assert.equal(r.game.stormEncounter.roll.total,0); assert.deepEqual(r.game.stormEncounter.tokens,[]);
  assert.ok(adjustStormDie(r,1)); assert.equal(r.game.stormEncounter.roll.total,0);
  assert.ok(adjustStormDie(r,1,()=>63)); assert.equal(r.game.stormEncounter.roll.total,1);
  assert.deepEqual(r.game.stormEncounter.tokens,['swept']);
});

test('a staged helmsman does not reduce the storm result',()=>{
  const r=room();
  r.game.players.blue.cargo.push({id:'helm',kind:'expert',front:'/experts/expert-helmsman.webp',slot:null});
  r.game.stormEncounter={stage:'roll',modifier:null};
  const numbers=[1,2,1]; assert.ok(rollStorm(r,()=>numbers.shift()));
  assert.deepEqual(r.game.stormEncounter.roll.modifiers,[]); assert.equal(r.game.stormEncounter.roll.total,1);
});

test('a border circle without a primary sea is hit from both neighboring seas',()=>{
  const point=position(gridNodes.find(n=>n.id==='5,7'));
  const hits=stormSites.filter(site=>shipWater(point,seaAt(position(site))));
  assert.equal(hits.length,2);
  for (const storm of hits) {
    const r=room(); r.pieces.blue=point; r.storm=position(storm);
    assert.ok(detectStorm(r));
    assert.equal(r.game.stormEncounter.sea,seaAt(position(storm)));
  }
});

test('a swept arrival parks at the palace and retains remaining voyage cards', () => {
  const r=room(), first='/cards/voyage/001-winter-01.webp', second='/cards/voyage/002-winter-02.webp';
  Object.assign(r.game,{phase:'voyage',activePlayer:'blue',roundPhase:'voyage',voyageStage:'resolve',voyageResolution:['blue'],voyageCommitted:{blue:first},playerOrder:['blue'],helens:[]});
  Object.assign(r.game.players.blue,{voyageHand:[first,second],themeHand:[],voyageSeas:[],voyageThemePending:false});
  r.voyages={blue:'winter-1'}; r.voyageInPlay={blue:first}; r.decks['voyage-winter']={draw:[],discard:[]};
  r.game.stormEncounter={stage:'arrival',palaceId:'lapethos',tokens:['swept'],pendingVoyage:true};
  assert.ok(completeStormArrival(r));
  assert.deepEqual(r.game.players.blue.voyageHand,[second]); assert.equal(r.game.players.blue.encounterPalace,'lapethos');
  assert.equal(r.game.phase,'voyage'); assert.deepEqual(r.decks['voyage-winter'].discard,[first]);
  assert.equal(r.voyageInPlay.blue,undefined); assert.deepEqual(r.game.palaceArrivals,[{player:'blue',palaceId:'lapethos'}]);
});


test('Sea God removes only current storm damage and chooses an available palace', async()=>{
  const {playThemeCard}=await import('../src/theme-cards.ts');
  const r=room(), card='/cards/theme/035-sea-god.webp';
  r.game.activePlayer='blue'; r.game.players.blue.themeHand=[card]; r.game.players.blue.cargo=[{id:'old',kind:'damage',slot:'gift-1'}];
  r.decks.theme={draw:[],discard:[]}; detectStorm(r);
  const values=[1,2,0,1,1]; rollStorm(r,()=>values.shift());
  assert.ok(playThemeCard(r,'blue',card));
  assert.deepEqual(r.game.players.blue.cargo.map(g=>g.id),['old']);
  assert.deepEqual(r.game.stormEncounter.tokens,[]); assert.deepEqual(r.decks.theme.discard,[card]);
  assert.equal(chooseSeaGodPalace(r,'thebes'),false);
  r.game.sackedPalaces={nerabos:['red']}; assert.equal(chooseSeaGodPalace(r,'nerabos'),false);
  r.pieces.red=position(palaces.find(p=>p.id==='sidon')); assert.equal(chooseSeaGodPalace(r,'sidon'),false);
  assert.ok(chooseSeaGodPalace(r,'ugarit')); assert.equal(stormArrival(r,true).id,'ugarit');
  assert.equal(finishStormArrival(r).id,'ugarit');
});

test('Sea God ends the voyage and discards remaining and committed cards on arrival',()=>{
  const r=room(), selected='/cards/voyage/001-winter-01.webp', remaining='/cards/voyage/002-winter-02.webp';
  Object.assign(r.game,{activePlayer:'blue',phase:'voyage',roundPhase:'voyage',voyageCommitted:{blue:selected}});
  r.game.players.blue.voyageHand=[selected,remaining];
  r.voyages={blue:'winter-1'}; r.voyageInPlay={blue:selected}; r.decks['voyage-winter']={draw:[],discard:[]};
  r.game.stormEncounter={stage:'sea-god',sea:'lykion-pelagos',tokens:[]};
  assert.ok(chooseSeaGodPalace(r,'ugarit')); assert.ok(stormArrival(r,true)); assert.ok(finishStormArrival(r));
  assert.equal(r.game.players.blue.voyageDone,true); assert.deepEqual(r.game.players.blue.voyageHand,[]);
  assert.deepEqual(r.decks['voyage-winter'].discard,[selected,remaining]); assert.equal(r.game.voyageCommitted.blue,undefined);
});

test('choosing a Sea God palace goes straight to the finished voyage', async()=>{
  const {handoffVoyage}=await import('../src/turn-game.ts');
  const r=room(), selected='/cards/voyage/001-winter-01.webp', remaining='/cards/voyage/002-winter-02.webp';
  Object.assign(r.game,{activePlayer:'blue',phase:'voyage',roundPhase:'voyage',voyageStage:'resolve',voyageResolution:['blue'],voyageCommitted:{blue:selected},playerOrder:['blue'],helens:[]});
  Object.assign(r.game.players.blue,{voyageHand:[selected,remaining],themeHand:[],voyageSeas:[],voyageThemePending:false});
  r.voyages={blue:'winter-1'}; r.voyageInPlay={blue:selected}; r.decks['voyage-winter']={draw:[],discard:[]};
  r.game.stormEncounter={stage:'sea-god',sea:'lykion-pelagos',tokens:[],pendingVoyage:true};
  assert.ok(chooseSeaGodPalace(r,'ugarit')); assert.ok(beginStormSweep(r)); assert.equal(r.game.stormEncounter.stage,'arrival');
  assert.ok(completeStormArrival(r));
  assert.equal(r.game.stormEncounter,undefined); assert.equal(r.game.phase,'end');
  assert.deepEqual(r.game.players.blue.voyageHand,[]); assert.equal(r.voyageInPlay.blue,undefined);
  assert.deepEqual(r.decks['voyage-winter'].discard.sort(),[selected,remaining].sort());
  assert.ok(handoffVoyage(r)); assert.equal(r.game.voyageFinish,undefined); assert.equal(r.game.players.blue.voyageDone,true);
  assert.equal(r.game.players.blue.encounterPalace,'ugarit');
});

test('Dioskouroi reduces a real storm before rolling and survives rerolls', async ()=>{
  const {playThemeCard}=await import('../src/theme-cards.ts');
  const r=room(), card='/cards/theme/024-dioskouroi.webp';
  Object.assign(r.game,{activePlayer:'blue',phase:'voyage',helens:[]});
  r.game.players.blue.themeHand=[card]; r.decks.theme={draw:[],discard:[]}; detectStorm(r);
  assert.ok(playThemeCard(r,'blue',card)); assert.deepEqual(r.decks.theme.discard,[card]);
  assert.equal(r.game.players.blue.voyageBonus,undefined);
  let values=[1,4,1,1,1]; assert.ok(rollStorm(r,()=>values.shift()));
  assert.equal(r.game.stormEncounter.roll.total,3);
  assert.deepEqual(r.game.stormEncounter.roll.modifiers,[{label:'Lykion Pelagos',value:2},{label:'Dioskouroi',value:-2}]);
  values=[1,2,1]; assert.ok(rollStorm(r,()=>values.shift(),true)); assert.equal(r.game.stormEncounter.roll.total,1);
  assert.ok(adjustStormDie(r,1)); assert.equal(r.game.stormEncounter.roll.total,2);
});

test('Dioskouroi adjusts an existing result without removing extra storm damage', async ()=>{
  const {playThemeCard}=await import('../src/theme-cards.ts');
  const {addStormToken}=await import('../src/storm-resolution.ts');
  const r=room(), card='/cards/theme/024-dioskouroi.webp';
  Object.assign(r.game,{activePlayer:'blue',phase:'voyage',helens:[]});
  r.game.players.blue.themeHand=[card]; r.decks.theme={draw:[],discard:[]}; detectStorm(r);
  const values=[1,3,0,0,0,0]; assert.ok(rollStorm(r,()=>values.shift()));
  assert.ok(addStormToken(r,()=>0)); const extraId=r.game.stormEncounter.damageIds.at(-1);
  assert.ok(playThemeCard(r,'blue',card));
  assert.equal(r.game.stormEncounter.roll.total,2); assert.equal(r.game.stormEncounter.tokens.length,3);
  assert.equal(r.game.stormEncounter.damageIds.length,3); assert.ok(r.game.stormEncounter.damageIds.includes(extraId));
  assert.ok(r.game.players.blue.cargo.some(g=>g.id===extraId));
  assert.ok(advanceStorm(r)); r.game.players.blue.themeHand=[card];
  assert.equal(playThemeCard(r,'blue',card),false);
});

test('Dioskouroi cannot reduce a Leviathan or Intercept result', async ()=>{
  const {playThemeCard}=await import('../src/theme-cards.ts');
  for (const source of ['leviathan','intercept']) {
    const r=room(), card='/cards/theme/024-dioskouroi.webp';
    Object.assign(r.game,{activePlayer:'blue',phase:'voyage',helens:[],stormEncounter:{stage:'roll',source}});
    r.game.players.blue.themeHand=[card]; r.decks.theme={draw:[],discard:[]};
    assert.equal(playThemeCard(r,'blue',card),false); assert.deepEqual(r.game.players.blue.themeHand,[card]);
  }
});

test('ships at every shipwreck site are safe from storms', () => {
  for (const [sea,site] of Object.entries(wreckSites)) {
    const r=room(); r.pieces.blue=position(site); r.storm=position(stormSites.find(p=>seaAt(position(p))===sea));
    assert.equal(shipWater(r.pieces.blue,sea),null,sea);
    assert.equal(detectStorm(r),false,sea);
  }
  const r=room(); r.game.players.blue.shipwrecked=true;
  assert.equal(detectStorm(r),false);
});

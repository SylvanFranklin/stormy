import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStormGroup, addNewStormHits, groupAction, chooseSweepPalace, playerStormRoom, stepStormGroup as stepStormGroupRaw, finishStormGroup as finishStormGroupNow, promoteSingleSweep } from '../src/storm-group.ts';
import { finishVoyage } from '../src/turn-game.ts';
import { palaces } from '../src/palaces.ts';
import { sweepPalaceEligible } from '../src/storm-resolution.ts';
function stepStormGroup(r) {
  const group=r.game.stormGroup, step=group.step;
  if (group.stage!=='sweeping' && group.stage!=='choosing') return false;
  do {
    if (group.stage==='choosing') { const color=group.order.find(c=>group.players[c].stage==='sweep-choice'); const palace=palaces.find(p=>sweepPalaceEligible(playerStormRoom(r,color),p)); assert.ok(chooseSweepPalace(r,color,palace.id)); }
    else assert.ok(stepStormGroupRaw(r));
  } while (group.stage==='choosing' || group.stage==='sweeping' && group.step===step);
  return true;
}
import { voyageFinishing } from '../src/game-state.ts';
// Confirm any finished voyage straight away so the rotation continues.
function finishStormGroup(r) { const ok=finishStormGroupNow(r); if (voyageFinishing(r.game)) assert.ok(finishVoyage(r)); return ok; }
import { gridNodes } from '../src/voyage.ts';
import { shipWater, seaAt, beginStormSweep, stepStormSweep } from '../src/storm-resolution.ts';
import { boardSize, stormSites, startSites } from '../src/board-sites.ts';

const pos=p=>({x:p.x/boardSize.width,y:p.y/boardSize.height});
function room() {
 const storm=pos(stormSites.find(s=>s.x===452));
 const nodes=gridNodes.filter(n=>shipWater(pos(n))?.sea==='lykion-pelagos');
 const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:true,voyageStarted:true,voyageDone:false});
 const water=shipWater(pos(nodes[0]));
 return {storm,pieces:{blue:pos(nodes[0]),red:pos(nodes[1])},game:{activePlayer:'blue',roundPhase:'voyage',voyageStage:'resolve',voyageResolution:['blue','red'],voyageCommitted:{},playerOrder:['blue','red'],players:{blue:player(),red:player()},phase:'voyage',helens:[],stormEncounter:{stage:'roll',sea:water.sea,water,modifier:null}},decks:{gifts:{draw:[],discard:[]},theme:{draw:['1','2','3'],discard:[]}},voyages:{},voyageInPlay:{}};
}
test('Fair Wind protects only its active voyage, not a finished ship at sea',()=>{
 const r=room(); r.game.players.red.fairWind=true; r.game.players.red.voyageDone=true;
 assert.ok(createStormGroup(r)); assert.ok(r.game.stormGroup.players.red);
 delete r.game.stormGroup.players.red; r.game.stormGroup.order=['blue']; r.game.stormGroup.stage='sweeping';
 assert.ok(addNewStormHits(r)); assert.ok(r.game.stormGroup.players.red);
 const priority=room(); priority.game.voyageStage='fair-wind'; priority.game.activePlayer='red';
 priority.game.players.red.fairWind=true;
 assert.equal(createStormGroup(priority),false);
 priority.game.stormGroup={players:{blue:priority.game.stormEncounter},order:['blue'],stage:'sweeping',step:0};
 assert.equal(addNewStormHits(priority),false);
});
test('shared sweeps pause for each player to choose a legal destination',()=>{
 const r=room(); assert.ok(createStormGroup(r)); const group=r.game.stormGroup;
 for (const color of ['blue','red']) { group.players[color].stage='ready'; group.players[color].tokens=['swept','swept']; assert.ok(groupAction(r,color,'finish-storm')); }
 assert.ok(stepStormGroupRaw(r)); assert.ok(stepStormGroupRaw(r)); assert.ok(stepStormGroupRaw(r));
 assert.equal(group.stage,'choosing'); assert.equal(group.players.blue.stage,'sweep-choice');
 assert.equal(chooseSweepPalace(r,'red','libya'),false); assert.equal(chooseSweepPalace(r,'blue','libya'),false);
 const first=palaces.find(p=>sweepPalaceEligible(playerStormRoom(r,'blue'),p)); assert.ok(chooseSweepPalace(r,'blue',first.id));
 assert.ok(stepStormGroupRaw(r)); assert.equal(group.players.red.stage,'sweep-choice');
 assert.equal(chooseSweepPalace(r,'red',first.id),false);
 const second=palaces.find(p=>sweepPalaceEligible(playerStormRoom(r,'red'),p)); assert.ok(chooseSweepPalace(r,'red',second.id));
 assert.ok(stepStormGroupRaw(r)); assert.equal(group.stage,'complete');
});
test('players prepare independently, wait, and drop off at different sweep distances',()=>{
 const r=room(); assert.ok(createStormGroup(r)); const group=r.game.stormGroup;
 for (const [color,tokens] of [['blue',['swept']],['red',['swept','swept','swept']]]) {
   const e=group.players[color]; e.stage='ready'; e.tokens=tokens;
 }
 assert.ok(groupAction(r,'blue','finish-storm')); assert.equal(group.stage,'preparing');
 assert.equal(groupAction(r,'blue','finish-storm'),false); assert.ok(groupAction(r,'red','finish-storm'));
 assert.equal(group.distance,3); assert.deepEqual(r.pieces.blue,r.storm); assert.deepEqual(r.pieces.red,r.storm);
 assert.ok(stepStormGroup(r)); assert.deepEqual(r.pieces.blue,r.storm); assert.deepEqual(r.pieces.red,r.storm);
 assert.ok(stepStormGroup(r)); assert.equal(group.players.blue.stage,'dropped'); assert.equal(group.players.red.stage,'waiting');
 const blue={...r.pieces.blue}; assert.deepEqual(r.pieces.red,r.storm); assert.ok(stepStormGroup(r)); assert.deepEqual(r.pieces.blue,blue);
 assert.ok(stepStormGroup(r)); assert.equal(group.stage,'complete'); assert.notEqual(group.players.red.palaceId,group.players.blue.palaceId);
 assert.ok(finishStormGroup(r)); assert.equal(r.game.stormGroup,undefined); assert.equal(r.game.players.blue.encounterPalace,group.players.blue.palaceId);
});
test('wrecked ships wait for others and leave the remaining voyage rotation',()=>{
 const r=room(); assert.ok(createStormGroup(r)); const g=r.game.stormGroup;
 g.players.blue.stage='shipwreck'; g.players.blue.tokens=['swept'];
 g.players.red.stage='ready'; g.players.red.tokens=['swept','swept'];
 assert.ok(groupAction(r,'blue','finish-shipwreck')); assert.equal(g.stage,'preparing');
 assert.ok(groupAction(r,'red','finish-storm'));
 while(g.stage==='sweeping') assert.ok(stepStormGroup(r));
 assert.equal(g.players.blue.stage,'wrecked'); assert.equal(r.game.players.blue.voyageDone,true);
 assert.ok(finishStormGroup(r)); assert.notEqual(r.game.activePlayer,'blue');
});
test('each player rolls and loads only their own damage',()=>{
 const r=room(); assert.ok(createStormGroup(r)); const g=r.game.stormGroup;
 const red=g.players.red; red.stage='cargo'; red.tokens=['damage','swept'];
 r.game.players.red.cargo=[{id:'damage',kind:'damage',slot:null}];
 assert.equal(groupAction(r,'red','finish-storm-cargo'),false); assert.equal(g.players.blue.stage,'roll');
 r.game.players.red.cargo[0].slot='gift-4'; assert.ok(groupAction(r,'red','finish-storm-cargo'));
 assert.equal(red.stage,'waiting'); assert.equal(g.players.blue.stage,'roll'); assert.equal(g.stage,'preparing');
 assert.equal(groupAction(r,'green','roll-storm'),false);
});
test('a moving storm can hit other ships while the active ship remains outside the sea',()=>{
 const r=room(), g=r.game; g.players.green={cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:true,voyageStarted:true,voyageDone:false};
 g.activePlayer='green'; g.playerOrder=['green','blue','red']; g.voyageResolution=['green','blue','red']; delete g.stormEncounter;
 r.pieces.green=pos(startSites[0]);
 assert.ok(createStormGroup(r,true)); assert.deepEqual(g.stormGroup.order,['blue','red']);
 for(const color of ['blue','red']) {g.stormGroup.players[color].stage='ready'; g.stormGroup.players[color].tokens=['swept','swept']; assert.ok(groupAction(r,color,'finish-storm'));}
 while(g.stormGroup.stage==='sweeping') assert.ok(stepStormGroup(r));
 assert.ok(finishStormGroup(r)); assert.equal(g.activePlayer,'green'); assert.equal(g.phase,'voyage');
 assert.ok(g.players.blue.encounterPalace); assert.ok(g.players.red.encounterPalace);
});
test('a ship on a region border joins another ship hit by the storm',()=>{
 const r=room(), border=gridNodes.find(node=>node.id==='5,11');
 r.storm=pos(stormSites.find(site=>shipWater(pos(border),'aigyption-pelagos') && seaAt(pos(site))==='aigyption-pelagos'));
 r.pieces.blue=pos(border);
 const inside=gridNodes.find(node=>node.id!=='5,11' && shipWater(pos(node))?.sea==='aigyption-pelagos');
 r.pieces.red=pos(inside);
 const water=shipWater(r.pieces.blue,'aigyption-pelagos');
 r.game.stormEncounter={stage:'roll',sea:'aigyption-pelagos',water,modifier:null};
 assert.ok(createStormGroup(r)); assert.deepEqual(r.game.stormGroup.order,['blue','red']);
});

function addShip(r,color,sea) {
 const node=gridNodes.find(n=>shipWater(pos(n))?.sea===sea && ['lykion-pelagos','libykon-pelagos','aigyption-pelagos','pelagos-tyron','issikon-pelagos'].filter(name=>shipWater(pos(n),name)).length===1);
 assert.ok(node); r.pieces[color]=pos(node);
 r.game.players[color]={cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:true,voyageStarted:true,voyageDone:false};
 r.game.playerOrder.push(color); return node;
}
test('sweep pauses for newly hit ships and each later roll can extend it again',()=>{
 const r=room(); addShip(r,'green','libykon-pelagos'); addShip(r,'yellow','aigyption-pelagos');
 assert.ok(createStormGroup(r)); const g=r.game.stormGroup;
 for(const color of ['blue','red']) {g.players[color].stage='ready'; g.players[color].tokens=['swept','swept']; assert.ok(groupAction(r,color,'finish-storm'));}
 assert.ok(stepStormGroup(r)); assert.equal(g.step,1); assert.equal(g.stage,'preparing'); assert.equal(g.players.green.stage,'roll');
 const paused=structuredClone(r.storm); assert.equal(stepStormGroup(r),false); assert.deepEqual(r.storm,paused);
 g.players.green.stage='ready'; g.players.green.tokens=['swept','swept','swept']; assert.ok(groupAction(r,'green','finish-storm'));
 assert.equal(g.distance,4); assert.equal(g.players.green.sweepStart,1); assert.deepEqual(r.pieces.green,r.storm);
 assert.ok(stepStormGroup(r)); assert.equal(g.step,2); assert.equal(g.stage,'preparing'); assert.equal(g.players.yellow.stage,'roll');
 g.players.yellow.stage='ready'; g.players.yellow.tokens=['swept','swept','swept']; assert.ok(groupAction(r,'yellow','finish-storm')); assert.equal(g.distance,5);
 assert.ok(stepStormGroup(r)); assert.equal(g.players.blue.stage,'dropped'); assert.equal(g.players.red.stage,'dropped'); assert.equal(g.step,3);
 assert.ok(stepStormGroup(r)); assert.equal(g.step,4); assert.equal(g.players.green.stage,'waiting');
 assert.ok(stepStormGroup(r)); assert.equal(g.players.green.stage,'dropped'); assert.equal(g.players.yellow.stage,'waiting'); assert.equal(g.step,5);
 assert.ok(stepStormGroup(r)); assert.equal(g.players.yellow.stage,'dropped'); assert.equal(g.stage,'complete');
});
test('a single-ship sweep becomes a shared sweep at the first newly hit ship',()=>{
 const r=room(); delete r.pieces.red; delete r.game.players.red; r.game.playerOrder=['blue']; addShip(r,'green','libykon-pelagos');
 const encounter=r.game.stormEncounter; encounter.stage='ready'; encounter.tokens=['swept','swept'];
 assert.ok(beginStormSweep(r)); assert.ok(stepStormSweep(r)); assert.ok(promoteSingleSweep(r));
 const g=r.game.stormGroup; assert.equal(g.step,1); assert.equal(g.stage,'preparing'); assert.equal(g.players.green.sweepStart,1);
 g.players.green.stage='ready'; g.players.green.tokens=['swept','swept','swept']; assert.ok(groupAction(r,'green','finish-storm')); assert.equal(g.distance,4);
 while(g.stage==='sweeping') assert.ok(stepStormGroup(r));
 assert.equal(g.players.blue.stage,'dropped'); assert.equal(g.players.green.stage,'dropped'); assert.equal(g.step,4);
});

test('a shared sweep parks both ships and preserves their remaining voyage cards', () => {
 const r=room(), g=r.game, first='/cards/voyage/001-winter-01.webp', second='/cards/voyage/002-winter-02.webp';
 r.decks['voyage-winter']={draw:[],discard:[]};
 for (const color of ['blue','red']) {
   g.players[color].voyageHand=[first,second]; r.voyageInPlay[color]=first; r.voyages[color]='winter-1'; g.voyageCommitted[color]=first;
 }
 assert.ok(createStormGroup(r)); const group=g.stormGroup;
 for (const color of ['blue','red']) { group.players[color].stage='ready'; group.players[color].tokens=['swept','swept']; assert.ok(groupAction(r,color,'finish-storm')); }
 while(group.stage==='sweeping') assert.ok(stepStormGroup(r));
 assert.ok(finishStormGroup(r));
 assert.deepEqual(g.players.blue.voyageHand,[second]);
 assert.deepEqual(g.players.red.voyageHand,[first,second]);
 for (const color of ['blue','red']) {
   assert.equal(g.players[color].voyageDone,false);
   assert.equal(g.players[color].encounterPalace,group.players[color].palaceId);
 }
 assert.equal(g.voyageCommitted.red,first); assert.deepEqual(r.decks['voyage-winter'].discard,[first]);
 assert.equal(g.roundPhase,'voyage'); assert.equal(g.activePlayer,'red');
});

test('a sweep parks other ships without removing their turns from the voyage rotation', () => {
 const r=room(), g=r.game, card='/cards/voyage/001-winter-01.webp';
 r.decks['voyage-winter']={draw:[],discard:[]};
 g.players.green={cargo:[],voyageHand:[card],themeHand:[],voyageSeas:[],voyageThemePending:false,voyageStarted:true,voyageDone:false};
 g.activePlayer='green'; g.playerOrder=['green','blue','red']; g.voyageResolution=['green','blue','red'];
 r.pieces.green=pos(startSites[0]); delete g.stormEncounter;
 for (const color of ['blue','red']) { g.players[color].voyageHand=[card]; r.voyageInPlay[color]=card; g.voyageCommitted[color]=card; }
 assert.ok(createStormGroup(r,true)); const group=g.stormGroup;
 for (const color of ['blue','red']) { group.players[color].stage='ready'; group.players[color].tokens=['swept','swept']; assert.ok(groupAction(r,color,'finish-storm')); }
 while(group.stage==='sweeping') assert.ok(stepStormGroup(r));
 assert.ok(finishStormGroup(r));
 assert.deepEqual(g.voyageResolution,['green','blue','red']); assert.equal(g.activePlayer,'green');
 assert.deepEqual(g.players.green.voyageHand,[card]);
 assert.equal(g.players.blue.voyageDone,false); assert.equal(g.players.red.voyageDone,false);
 assert.ok(g.players.blue.encounterPalace); assert.ok(g.players.red.encounterPalace);
});

test('heavy damage in the middle slots shipwrecks one player without blocking the other ship',()=>{
 const r=room(); assert.ok(createStormGroup(r)); const group=r.game.stormGroup;
 const blue=group.players.blue, red=group.players.red;
 blue.stage='result'; blue.tokens=['damage']; blue.roll={dice:[1,2],difference:1,modifiers:[],total:1};
 r.game.players.blue.cargo=[4,5,6].map(n=>({id:`damage-${n}`,kind:'damage',slot:`gift-${n}`,weights:{front:'heavy',back:'heavy'}}));
 red.stage='ready'; red.tokens=['swept'];
 assert.ok(groupAction(r,'blue','advance-storm')); assert.equal(blue.stage,'shipwreck');
 assert.ok(groupAction(r,'blue','finish-shipwreck')); assert.ok(groupAction(r,'red','finish-storm'));
 while(group.stage==='sweeping') assert.ok(stepStormGroup(r));
 assert.equal(blue.stage,'wrecked'); assert.equal(r.game.players.blue.shipwrecked,true);
 assert.ok(finishStormGroup(r)); assert.equal(r.game.players.red.shipwrecked,undefined); assert.ok(r.game.players.red.encounterPalace);
});

test('Sea God reserves the chosen palace during a shared storm', async()=>{
 const {playerStormRoom}=await import('../src/storm-group.ts');
 const {playThemeCard}=await import('../src/theme-cards.ts');
 const {chooseSeaGodPalace}=await import('../src/storm-resolution.ts');
 const r=room(), card='/cards/theme/035-sea-god.webp'; r.game.players.red.themeHand=[card];
 assert.ok(createStormGroup(r)); const group=r.game.stormGroup, local=playerStormRoom(r,'red');
 assert.ok(playThemeCard(local,'red',card)); assert.ok(chooseSeaGodPalace(local,'ugarit'));
 assert.ok(groupAction(r,'red','finish-storm')); assert.equal(group.players.red.stage,'waiting');
 group.players.blue.stage='ready'; group.players.blue.tokens=[];
 assert.ok(groupAction(r,'blue','finish-storm'));
 while(group.stage==='sweeping') assert.ok(stepStormGroup(r));
 assert.equal(group.players.red.palaceId,'ugarit'); assert.notEqual(group.players.blue.palaceId,'ugarit');
});

test('Sea God ends the affected player voyage in a shared storm',async()=>{
 const {playerStormRoom}=await import('../src/storm-group.ts');
 const {playThemeCard}=await import('../src/theme-cards.ts');
 const {chooseSeaGodPalace}=await import('../src/storm-resolution.ts');
 const r=room(), card='/cards/theme/035-sea-god.webp'; r.game.players.red.themeHand=[card];
 r.game.players.red.voyageHand=['/cards/voyage/001-winter-01.webp']; r.decks['voyage-winter']={draw:[],discard:[]};
 assert.ok(createStormGroup(r)); const g=r.game.stormGroup, local=playerStormRoom(r,'red');
 assert.ok(playThemeCard(local,'red',card)); assert.ok(chooseSeaGodPalace(local,'ugarit')); assert.ok(groupAction(r,'red','finish-storm'));
 g.players.blue.stage='ready'; g.players.blue.tokens=[]; assert.ok(groupAction(r,'blue','finish-storm'));
 while(g.stage==='sweeping') assert.ok(stepStormGroup(r));
 assert.ok(finishStormGroup(r)); assert.equal(r.game.players.red.voyageDone,true); assert.deepEqual(r.game.players.red.voyageHand,[]);
});

test('Divine Patroness moves the chosen distance and resumes after storm encounters', async () => {
 const {playDivinePatroness}=await import('../src/theme-cards.ts');
 const {nextStormSite}=await import('../src/storm-cycle.ts');
 const card='/cards/theme/036-divine-patroness.webp';
 const r=room(); delete r.game.stormEncounter;
 r.game.players.blue.themeHand=[card];
 r.pieces.blue=pos(startSites[0]); r.pieces.red=pos(startSites[0]);
 const original={...r.storm};
 for (const n of [0,4,1.5]) assert.equal(playDivinePatroness(r,'blue',card,n),false);
 r.game.doldrums=true; assert.equal(playDivinePatroness(r,'blue',card,3),false); r.game.doldrums=false;
 assert.equal(playDivinePatroness(r,'red',card,3),false);
 assert.equal(playDivinePatroness(r,'blue',card,3),true);
 assert.deepEqual(r.game.players.blue.themeHand,[]); assert.ok(r.decks.theme.discard.includes(card));
 for (let i=0;i<4;i++) assert.equal(stepStormGroup(r),true);
 assert.equal(r.game.stormGroup.stage,'complete');
 assert.deepEqual(r.storm,nextStormSite(nextStormSite(nextStormSite(original))));
 assert.ok(finishStormGroup(r)); assert.equal(r.game.phase,'voyage');
});

test('Divine Patroness storm pauses for ships encountered and continues its remaining movement', async () => {
 const {playDivinePatroness}=await import('../src/theme-cards.ts');
 const {nextStormSite}=await import('../src/storm-cycle.ts');
 const card='/cards/theme/036-divine-patroness.webp', r=room(); delete r.game.stormEncounter;
 r.game.players.blue.themeHand=[card]; r.pieces.blue=pos(startSites[0]);
 const first=nextStormSite(r.storm), sea=seaAt(first);
 const target=gridNodes.find(node=>shipWater(pos(node))?.sea===sea);
 r.pieces.red=pos(target);
 assert.ok(playDivinePatroness(r,'blue',card,3));
 assert.ok(stepStormGroup(r)); assert.equal(r.game.stormGroup.stage,'preparing');
 const hit=r.game.stormGroup.players.red; assert.ok(hit);
 hit.stage='ready'; hit.tokens=[]; assert.ok(groupAction(r,'red','finish-storm'));
 while(r.game.stormGroup.stage==='sweeping') stepStormGroup(r);
 assert.equal(r.game.stormGroup.stage,'complete'); assert.equal(r.game.stormGroup.step,3);
 assert.ok(finishStormGroup(r)); assert.equal(r.game.phase,'voyage');
});

test('Divine Patroness sweeping the active ship preserves its remaining voyage', async () => {
 const {playDivinePatroness}=await import('../src/theme-cards.ts');
 const {nextStormSite}=await import('../src/storm-cycle.ts');
 const card='/cards/theme/036-divine-patroness.webp', voyage='/cards/voyage/001-winter-01.webp', r=room(); delete r.game.stormEncounter;
 r.game.players.blue.themeHand=[card]; r.game.players.blue.voyageHand=[voyage];
 const sea=seaAt(nextStormSite(r.storm));
 r.pieces.blue=pos(gridNodes.find(node=>shipWater(pos(node))?.sea===sea)); r.pieces.red=pos(startSites[0]);
 assert.ok(playDivinePatroness(r,'blue',card,1)); assert.ok(stepStormGroup(r));
 const group=r.game.stormGroup, hit=group.players.blue; hit.stage='ready'; hit.tokens=['swept'];
 assert.ok(groupAction(r,'blue','finish-storm'));
 while(group.stage==='sweeping') stepStormGroup(r);
 assert.ok(finishStormGroup(r));
 assert.deepEqual(r.game.players.blue.voyageHand,[voyage]); assert.equal(r.game.players.blue.voyageDone,false);
 assert.equal(r.game.players.blue.encounterPalace,hit.palaceId); assert.equal(r.game.roundPhase,'voyage');
});

test('Divine Patroness resolves an encounter when the active ship is hit', async () => {
 const {playDivinePatroness}=await import('../src/theme-cards.ts');
 const {nextStormSite}=await import('../src/storm-cycle.ts');
 const card='/cards/theme/036-divine-patroness.webp', r=room(); delete r.game.stormEncounter;
 r.game.players.blue.themeHand=[card]; r.game.players.blue.voyageHand=['unplayed'];
 const sea=seaAt(nextStormSite(r.storm));
 r.pieces.blue=pos(gridNodes.find(node=>shipWater(pos(node))?.sea===sea));
 r.pieces.red=pos(startSites[0]);
 assert.ok(playDivinePatroness(r,'blue',card,1)); assert.ok(stepStormGroup(r));
 const hit=r.game.stormGroup.players.blue; assert.ok(hit); hit.stage='ready'; hit.tokens=[];
 assert.ok(groupAction(r,'blue','finish-storm'));
 while(r.game.stormGroup.stage==='sweeping') stepStormGroup(r);
 assert.ok(finishStormGroup(r));
 assert.ok(r.game.players.blue.encounterPalace);
});

test('Leviathan targets only ships in deep water and uses differential plus two damage', async () => {
 const {playLeviathan,playThemeCard,playDiceTheme}=await import('../src/theme-cards.ts');
 const {leviathanTargets}=await import('../src/leviathan.ts');
 const {rollStorm}=await import('../src/storm-resolution.ts');
 const card='/cards/theme/025-leviathan.webp', dice='/cards/theme/036-divine-patroness.webp', r=room();
 r.log=[]; delete r.game.stormEncounter; r.game.players.blue.themeHand=[card,dice];
 const deep=gridNodes.find(n=>shipWater(pos(n))?.shade==='dark');
 const shallow=gridNodes.find(n=>shipWater(pos(n))?.shade==='light');
 r.pieces.blue=pos(shallow); r.pieces.red=pos(deep);
 assert.deepEqual(leviathanTargets(r),['red']);
 assert.equal(playThemeCard(r,'blue',card),false);
 assert.equal(playLeviathan(r,'blue',card,'blue'),false);
 assert.ok(playLeviathan(r,'blue',card,'red'));
 const local={...r,game:{...r.game,activePlayer:'red',stormEncounter:r.game.stormGroup.players.red}};
 const rolls=[3,3]; assert.ok(rollStorm(local,()=>rolls.shift()));
 assert.equal(local.game.stormEncounter.roll.total,2);
 assert.deepEqual(local.game.stormEncounter.tokens,['damage','damage']);
 assert.ok(playDiceTheme(r,'blue',dice,'red',0,1));
 assert.equal(local.game.stormEncounter.roll.total,3);
 assert.deepEqual(local.game.stormEncounter.tokens,['damage','damage','damage']);
 assert.ok(groupAction(r,'red','advance-storm'));
 r.game.players.red.cargo.forEach((gift,i)=>gift.slot=`heavy-${i}`);
 const storm={...r.storm}; assert.ok(groupAction(r,'red','finish-storm-cargo'));
 assert.equal(r.game.stormGroup,undefined); assert.deepEqual(r.storm,storm); assert.equal(r.game.activePlayer,'blue');
 assert.equal(r.game.players.red.cargo.length,3);
});

test('Leviathan can target Paris in the deep-water circle under the storm artwork', async () => {
 const {playLeviathan}=await import('../src/theme-cards.ts');
 const {leviathanTargets}=await import('../src/leviathan.ts');
 const r=room(), card='/cards/theme/025-leviathan.webp'; delete r.game.stormEncounter;
 r.game.players.blue.themeHand=[card]; r.pieces.yellow=pos(gridNodes.find(n=>n.id==='13,10'));
 r.game.players.yellow={cargo:[],themeHand:[]}; r.game.playerOrder=['yellow','blue','red'];
 assert.ok(leviathanTargets(r).includes('yellow'));
 assert.ok(playLeviathan(r,'blue',card,'yellow'));
 assert.equal(r.game.stormGroup.players.yellow.water.node,'13,10');
});

test('Leviathan shipwrecks the target without moving the storm or ending another player’s voyage', async () => {
 const {playLeviathan}=await import('../src/theme-cards.ts');
 const {rollStorm}=await import('../src/storm-resolution.ts');
 const r=room(), card='/cards/theme/025-leviathan.webp'; delete r.game.stormEncounter;
 r.game.players.blue.themeHand=[card]; r.pieces.red=pos(gridNodes.find(n=>shipWater(pos(n))?.shade==='dark'));
 assert.ok(playLeviathan(r,'blue',card,'red'));
 const local={...r,game:{...r.game,activePlayer:'red',stormEncounter:r.game.stormGroup.players.red}};
 const rolls=[1,4]; assert.ok(rollStorm(local,()=>rolls.shift())); assert.ok(groupAction(r,'red','advance-storm'));
 r.game.players.red.cargo=[4,5,6].map(n=>({id:`damage-${n}`,kind:'damage',slot:`gift-${n}`,weights:{front:'heavy',back:'heavy'}}));
 assert.ok(groupAction(r,'red','finish-storm-cargo'));
 const storm={...r.storm}; assert.ok(groupAction(r,'red','finish-shipwreck'));
 assert.deepEqual(r.storm,storm); assert.equal(r.game.players.red.shipwrecked,true);
 assert.equal(r.game.activePlayer,'blue'); assert.equal(r.game.phase,'voyage');
 assert.ok(!r.game.voyageResolution.includes('red'));
});

test('Dioskouroi applies only to the acting ship in a shared storm', async ()=>{
 const {playerStormRoom}=await import('../src/storm-group.ts');
 const {playThemeCard}=await import('../src/theme-cards.ts');
 const {rollStorm}=await import('../src/storm-resolution.ts');
 const r=room(), card='/cards/theme/024-dioskouroi.webp'; r.game.players.red.themeHand=[card];
 assert.ok(createStormGroup(r)); const red=playerStormRoom(r,'red');
 assert.ok(playThemeCard(red,'red',card));
 assert.equal(r.game.stormGroup.players.blue.stormModifiers,undefined);
 assert.deepEqual(r.game.stormGroup.players.red.stormModifiers,[{label:'Dioskouroi',value:-2}]);
 const numbers=[1,2]; assert.ok(rollStorm(red,()=>numbers.shift()));
 assert.equal(r.game.stormGroup.players.red.roll.total,Math.max(0,1+(r.game.stormGroup.players.red.modifier?.value || 0)-2));
});

test('Leviathan is available only to the active hero between voyages with a deep-water target', async () => {
 const {leviathanAvailable}=await import('../src/leviathan.ts');
 const r=room(); delete r.game.stormEncounter;
 const deep=gridNodes.find(n=>shipWater(pos(n))?.shade==='dark');
 const shallow=gridNodes.find(n=>shipWater(pos(n))?.shade==='light');
 r.pieces.blue=pos(shallow); r.pieces.red=pos(shallow);
 r.game.phase='voyage'; r.game.voyageStage='inter-voyage'; r.game.activePlayer='blue';
 assert.equal(leviathanAvailable(r,'blue'),false);
 r.pieces.red=pos(deep);
 assert.equal(leviathanAvailable(r,'blue'),true);
 assert.equal(leviathanAvailable(r,'red'),false);
 for (const blocked of ['stormEncounter','stormGroup','helenLook','interceptPlunder']) {
   r.game[blocked]={}; assert.equal(leviathanAvailable(r,'blue'),false,blocked); delete r.game[blocked];
 }
 r.game.voyageStage='resolve'; assert.equal(leviathanAvailable(r,'blue'),false);
 r.game.phase='end'; r.game.roundPhase='voyage'; r.game.voyageFinish={player:'blue',confirmed:false};
 assert.equal(leviathanAvailable(r,'blue'),true);
 r.game.voyageFinish.confirmed=true; assert.equal(leviathanAvailable(r,'blue'),false);
});

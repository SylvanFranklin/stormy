import {test} from 'node:test';
import assert from 'node:assert/strict';
import {interceptLink,interceptLocations,interceptTargets,pirateHideouts} from '../src/intercept.ts';
import {playIntercept,playThemeCard,playDiceTheme} from '../src/theme-cards.ts';
import {shipWater,rollStorm,finishInterceptPlunder} from '../src/storm-resolution.ts';
import {interVoyageWindow} from '../src/game-state.ts';
import {cargoLoading} from '../src/gift-actions.ts';
import {handoffVoyage,themeSchedule,transferCargo} from '../src/turn-game.ts';
import {groupAction,playerStormRoom} from '../src/storm-group.ts';
import {gridNodes} from '../src/voyage.ts';
import {boardSize,stormSites} from '../src/board-sites.ts';
import palaces from '../src/palaces.json' with {type:'json'};
import gifts from '../gifts.json' with {type:'json'};
import {isThemeImplemented,isThemePlayable,themeScheduleAvailable} from '../src/theme-implementation.ts';
import schedules from '../src/theme-schedules.json' with {type:'json'};
const pos=p=>({x:p.x/boardSize.width,y:p.y/boardSize.height});
const card='/cards/theme/026-intercept.webp';
function fixture() {
 const node=gridNodes.find(n=>shipWater(pos(n))?.sea==='pelagos-tyron');
 const player=()=>({cargo:[],themeHand:[],voyageHand:[],voyageSeas:[],voyageDone:false});
 return {storm:pos(stormSites[0]),pieces:{blue:pos(node),red:pos(node)},game:{phase:'voyage',activePlayer:'blue',roundPhase:'voyage',voyageStage:'resolve',voyageCommitted:{},voyageResolution:['blue','red'],playerOrder:['blue','red'],players:{blue:player(),red:player()},alliances:{sidon:['blue']},sackedPalaces:{},helens:[]},decks:{theme:{draw:[],discard:[]},gifts:{draw:[],discard:[]}},voyages:{},voyageInPlay:{},log:[]};
}
test('interception requires another hero in a sea bordering your ally or any pirate stronghold',()=>{
 const r=fixture(); r.game.players.blue.themeHand=[card];
 assert.equal(isThemePlayable(card),true); assert.equal(isThemeImplemented(card),true);
 assert.equal(themeScheduleAvailable(card,{themeSchedule:'trade'},schedules),true);
 assert.deepEqual(interceptTargets(r,'blue'),['red']);
 assert.ok(interceptLocations(r,'blue','red').some(site=>site.id==='sidon'));
 assert.ok(interceptLocations(r,'blue','red').some(site=>site.id==='pirate-issikos'));
 r.game.alliances['pirate-issikos']=['red'];
 assert.ok(interceptLocations(r,'blue','red').some(site=>site.id==='pirate-issikos'));
 assert.equal(playThemeCard(r,'blue',card),false);
 assert.equal(playIntercept(r,'blue',card,'blue','sidon'),false);
 assert.equal(playIntercept(r,'blue',card,'red','not-a-location'),false);
 assert.deepEqual(r.game.players.blue.themeHand,[card]);
 assert.ok(playIntercept(r,'blue',card,'red','sidon'));
 assert.equal(r.game.stormEncounter.modifier.value,palaces.find(p=>p.id==='sidon').rank);
 assert.ok(r.game.stormGroup.intercept); assert.deepEqual(r.decks.theme.discard,[card]);
});
test('interception adds rank to the dice differential, allows dice responses, and resumes voyage',()=>{
 const r=fixture(); r.game.players.blue.themeHand=[card,'/cards/theme/036-divine-patroness.webp'];
 assert.ok(playIntercept(r,'blue',card,'red','sidon'));
 const local=playerStormRoom(r,'red'), rolls=[1,4]; assert.ok(rollStorm(local,()=>rolls.shift()));
 assert.deepEqual(local.game.stormEncounter.tokens,Array(5).fill('damage'));
 assert.ok(playDiceTheme(r,'blue','/cards/theme/036-divine-patroness.webp','red',0,1));
 assert.equal(local.game.stormEncounter.roll.total,4);
 assert.ok(groupAction(r,'red','advance-storm'));
 r.game.players.red.cargo.forEach((gift,i)=>gift.slot=`heavy-${i}`);
 assert.ok(groupAction(r,'red','finish-storm-cargo'));
 assert.equal(r.game.stormGroup,undefined); assert.equal(r.game.activePlayer,'blue');
 assert.equal(r.game.phase,'voyage'); assert.equal(r.game.players.red.cargo.length,4);
 assert.equal(r.game.interceptPlunder,undefined);
});
test('aboard Sea Peoples reduce intercept damage; staged tokens do not',()=>{
 const r=fixture(); r.game.players.blue.themeHand=[card];
 const soldier=gifts.find(g=>g.names.back==='Sea People');
 const a={...soldier,id:'one',faceUp:false}, b={...soldier,id:'two',faceUp:false};
 r.game.players.red.cargo=[{...a,id:'stack',slot:'gift-1',components:[a,b]}, {...a,id:'staged',slot:null}];
 assert.ok(playIntercept(r,'blue',card,'red','sidon'));
 const local=playerStormRoom(r,'red'), rolls=[2,4]; assert.ok(rollStorm(local,()=>rolls.shift()));
 assert.deepEqual(local.game.stormEncounter.roll.modifiers,[{label:'Sidon',value:2},{label:'Sea Peoples aboard',value:-2}]);
 assert.equal(local.game.stormEncounter.roll.total,2);
 assert.deepEqual(local.game.stormEncounter.tokens,['damage','damage']);
});
test('intercept damage never falls below zero and ignores face-up gifts',()=>{
 const r=fixture(); r.game.players.blue.themeHand=[card];
 const soldier=gifts.find(g=>g.names.back==='Sea People');
 r.game.players.red.cargo=[
   ...Array.from({length:4},(_,i)=>({...soldier,id:`soldier-${i}`,faceUp:false,slot:`gift-${i+2}`})),
   {...soldier,id:'face-up',faceUp:true,slot:'gift-1'},
 ];
 assert.ok(playIntercept(r,'blue',card,'red','sidon'));
 const local=playerStormRoom(r,'red'), rolls=[3,3]; assert.ok(rollStorm(local,()=>rolls.shift()));
 assert.deepEqual(local.game.stormEncounter.roll.modifiers,[{label:'Sidon',value:2},{label:'Sea Peoples aboard',value:-4}]);
 assert.equal(local.game.stormEncounter.roll.total,0);
 assert.deepEqual(local.game.stormEncounter.tokens,[]);
});

test('saved interceptions obtain the source rank at roll time',()=>{
 for (const id of ['sidon','tyre','pirate-issikos']) {
  const r=fixture(); r.game.players.blue.themeHand=[card];
  assert.ok(playIntercept(r,'blue',card,'red',id));
  const local=playerStormRoom(r,'red');
  local.game.stormEncounter.modifier.value=0;
  if (id==='sidon') delete local.game.stormEncounter.interceptLocationId;
  const rolls=[2,2]; assert.ok(rollStorm(local,()=>rolls.shift()));
  const rank=palaces.find(p=>p.id===id)?.rank ?? 0;
  assert.equal(local.game.stormEncounter.roll.total,rank,id);
 }
});
test('an aboard Master Archer reduces interception against his ship, but not while staged',()=>{
 for (const slot of ['gift-2',null]) {
  const r=fixture(); r.game.players.blue.themeHand=[card];
  r.game.players.red.cargo.push({id:'archer',kind:'expert',name:'Master Archer',front:'/experts/master-archer.webp',slot});
  assert.ok(playIntercept(r,'blue',card,'red','sidon'));
  const local=playerStormRoom(r,'red'), rolls=[2,3]; assert.ok(rollStorm(local,()=>rolls.shift()));
  assert.deepEqual(local.game.stormEncounter.roll.modifiers,[{label:'Sidon',value:2},...(slot ? [{label:'Master Archer',value:-1}] : [])]);
  assert.equal(local.game.stormEncounter.roll.total,slot ? 2 : 3);
 }
 const pirate=fixture(); pirate.game.players.blue.themeHand=[card];
 pirate.game.players.red.cargo.push({id:'archer',kind:'expert',name:'Master Archer',front:'/experts/master-archer.webp',slot:'gift-2'});
 assert.ok(playIntercept(pirate,'blue',card,'red',pirateHideouts[0].id));
 const local=playerStormRoom(pirate,'red'), rolls=[3,3]; assert.ok(rollStorm(local,()=>rolls.shift()));
 assert.equal(local.game.stormEncounter.roll.total,0);
});
test('pirate interception has rank zero and can resolve without damage',()=>{
 const r=fixture(); r.game.players.blue.themeHand=[card];
 const pirate=pirateHideouts[0]; assert.ok(playIntercept(r,'blue',card,'red',pirate.id));
 const local=playerStormRoom(r,'red'), rolls=[4,4]; assert.ok(rollStorm(local,()=>rolls.shift()));
 assert.equal(local.game.stormEncounter.roll.total,0); assert.ok(groupAction(r,'red','advance-storm'));
 assert.equal(local.game.stormEncounter.stage,'ready'); assert.ok(groupAction(r,'red','finish-storm'));
 assert.equal(r.game.stormGroup,undefined); assert.equal(r.game.phase,'voyage');
});
test('lethal interception moves the hero to the intercepting palace and offers their gifts to the interceptor',()=>{
 const r=fixture(); r.game.players.blue.themeHand=[card];
 assert.ok(playIntercept(r,'blue',card,'red','sidon'));
 r.game.players.red.cargo.push({id:'gift',kind:'gift',front:'/gift.webp',back:'/back.webp',slot:'gift-1'});
 const local=playerStormRoom(r,'red'), rolls=[1,4]; assert.ok(rollStorm(local,()=>rolls.shift()));
 assert.ok(groupAction(r,'red','advance-storm')); const storm={...r.storm};
 assert.equal(groupAction(r,'red','finish-shipwreck'),false);
 for (const damage of r.game.players.red.cargo.filter(g=>g.kind==='damage')) damage.weights={front:'heavy',back:'heavy'};
 assert.ok(transferCargo(local,'take'));
 assert.ok(groupAction(r,'red','finish-storm-cargo'));
 assert.ok(groupAction(r,'red','finish-shipwreck')); assert.deepEqual(r.storm,storm);
 assert.equal(r.game.players.red.shipwrecked,true); assert.equal(r.game.activePlayer,'blue');
 assert.deepEqual(r.pieces.red,pos(palaces.find(p=>p.id==='sidon')));
 assert.deepEqual(r.game.players.red.cargo,[]); assert.equal(r.decks.gifts.discard.length,0);
 assert.deepEqual(r.game.interceptPlunder,{player:'blue',target:'red',giftIds:['gift'],palaceId:'sidon'});
 assert.deepEqual(r.game.players.blue.cargo.map(g=>[g.id,g.slot]),[['gift',null]]);
 assert.ok(finishInterceptPlunder(r,[])); assert.equal(r.decks.gifts.discard.length,1); assert.deepEqual(r.game.players.blue.cargo,[]);
 assert.equal(r.game.phase,'voyage'); assert.ok(!r.game.voyageResolution.includes('red'));
});


test('the Egypt–Libya pirate hideout can intercept ships in either sea',()=>{
 for (const sea of ['aigyption-pelagos','libykon-pelagos']) {
  const r=fixture(), node=gridNodes.find(n=>shipWater(pos(n))?.sea===sea);
  r.game.alliances={}; r.pieces.red=pos(node); r.game.players.blue.themeHand=[card];
  assert.ok(interceptLocations(r,'blue','red').some(site=>site.id==='pirate-libykon'),sea);
  assert.ok(interceptTargets(r,'blue').includes('red'),sea);
  assert.ok(playIntercept(r,'blue',card,'red','pirate-libykon'),sea);
 }
});


test('lethal pirate interception sends the hero to the hideout, including older saved encounters',()=>{
 for (const legacy of [false,true]) {
  const r=fixture(); r.game.players.blue.themeHand=[card];
  assert.ok(playIntercept(r,'blue',card,'red','pirate-issikos'));
  if (legacy) delete r.game.stormEncounter.interceptLocationId;
  r.game.players.red.cargo.push({id:'gift',kind:'gift',front:'/gift.webp',back:'/back.webp',slot:'gift-1'});
  const local=playerStormRoom(r,'red'), rolls=[1,6];
  assert.ok(rollStorm(local,()=>rolls.shift())); assert.ok(groupAction(r,'red','advance-storm'));
  assert.equal(groupAction(r,'red','finish-shipwreck'),false);
 for (const damage of r.game.players.red.cargo.filter(g=>g.kind==='damage')) damage.weights={front:'heavy',back:'heavy'};
 assert.ok(transferCargo(local,'take'));
 assert.ok(groupAction(r,'red','finish-storm-cargo'));
 assert.ok(groupAction(r,'red','finish-shipwreck'));
  assert.deepEqual(r.pieces.red,pos(pirateHideouts.find(site=>site.id==='pirate-issikos')));
  assert.deepEqual(r.game.players.red.cargo,[]); assert.deepEqual(r.game.players.blue.cargo,[]); assert.equal(r.decks.gifts.discard.length,1);
 }
});

test('an occupied palace cannot be chosen for interception or receive a shipwreck',()=>{
 const r=fixture(), sidon=palaces.find(p=>p.id==='sidon');
 r.game.players.blue.themeHand=[card]; r.pieces.blue=pos(sidon);
 assert.ok(!interceptLocations(r,'blue','red').some(site=>site.id==='sidon'));
 assert.equal(playIntercept(r,'blue',card,'red','sidon'),false);
 r.pieces.blue=pos(gridNodes.find(n=>shipWater(pos(n))?.sea==='pelagos-tyron'));
 assert.ok(playIntercept(r,'blue',card,'red','sidon'));
 r.pieces.blue=pos(sidon);
 const local=playerStormRoom(r,'red'), rolls=[1,4];
 assert.ok(rollStorm(local,()=>rolls.shift())); assert.ok(groupAction(r,'red','advance-storm'));
 assert.equal(groupAction(r,'red','finish-shipwreck'),false);
 for (const damage of r.game.players.red.cargo.filter(g=>g.kind==='damage')) damage.weights={front:'heavy',back:'heavy'};
 assert.ok(transferCargo(local,'take'));
 assert.ok(groupAction(r,'red','finish-storm-cargo'));
 assert.ok(groupAction(r,'red','finish-shipwreck'));
 assert.notDeepEqual(r.pieces.red,pos(sidon));
});

test('Tyre and Awarna can intercept ships in their sea unless sacked',()=>{
 for (const [id,sea] of [['tyre','pelagos-tyron'],['awarna','lykion-pelagos']]) {
  const r=fixture(), node=gridNodes.find(n=>shipWater(pos(n))?.sea===sea && !n.palace);
  r.pieces.red=pos(node); r.game.alliances={}; r.game.players.blue.themeHand=[card];
  assert.ok(interceptLocations(r,'blue','red').some(site=>site.id===id),id);
  r.game.alliances[id]=['red'];
  assert.ok(interceptLocations(r,'blue','red').some(site=>site.id===id),id);
  r.game.sackedPalaces[id]=['green'];
  assert.ok(!interceptLocations(r,'blue','red').some(site=>site.id===id),id);
  delete r.game.sackedPalaces[id];
  assert.ok(playIntercept(r,'blue',card,'red',id),id);
  assert.equal(r.game.stormEncounter.modifier.value,palaces.find(p=>p.id===id).rank);
 }
});


test('intercept tracer follows the selected location and target through resolution',()=>{
 for (const location of ['sidon','pirate-issikos']) {
  const r=fixture(); r.game.players.blue.themeHand=[card];
  assert.equal(interceptLink(r),null);
  assert.ok(playIntercept(r,'blue',card,'red',location));
  const link=interceptLink(r);
  assert.equal(link.source.id,location); assert.equal(link.color,'blue'); assert.equal(link.target,'red');
  assert.equal(link.destination.x,r.pieces.red.x*boardSize.width);
  assert.equal(link.destination.y,r.pieces.red.y*boardSize.height);
  delete r.game.stormGroup.players.red.interceptLocationId;
  assert.equal(interceptLink(r).source.id,location);
  delete r.pieces.red; assert.equal(interceptLink(r),null);
 }
});

test('the intercepting ally may keep selected gifts displaced by damage before inter-voyage play resumes',()=>{
 const r=fixture(); r.game.players.blue.themeHand=[card];
 r.decks.experts={draw:[],discard:[]};
 const gift=id=>({id,kind:'gift',front:'/gift.webp',back:'/back.webp',slot:null});
 r.game.players.red.cargo=[{...gift('kept'),slot:'gift-1'},gift('displaced'),{id:'archer',kind:'expert',name:'Master Archer',front:'/experts/master-archer.webp',back:'/experts/master-archer.webp',slot:null}];
 assert.ok(playIntercept(r,'blue',card,'red','sidon'));
 const local=playerStormRoom(r,'red'), rolls=[1,2]; assert.ok(rollStorm(local,()=>rolls.shift()));
 assert.ok(groupAction(r,'red','advance-storm'));
 const damages=r.game.players.red.cargo.filter(g=>g.kind==='damage'); damages.forEach((damage,i)=>damage.slot=`heavy-${i}`);
 assert.ok(groupAction(r,'red','finish-storm-cargo'));
 assert.deepEqual(r.game.players.red.cargo.map(g=>g.id).sort(),['kept',...damages.map(damage=>damage.id)].sort());
 assert.deepEqual(r.game.interceptPlunder,{player:'blue',target:'red',giftIds:['displaced'],palaceId:'sidon'});
 assert.equal(r.decks.experts.discard.length,1);
 assert.equal(r.game.activePlayer,'blue'); assert.ok(cargoLoading(r)); assert.equal(interVoyageWindow(r.game),false); assert.equal(themeSchedule(r.game),null);
 assert.equal(handoffVoyage(r),false);
 assert.ok(finishInterceptPlunder(r,['displaced']));
 assert.equal(r.game.interceptPlunder,undefined); assert.deepEqual(r.game.players.blue.cargo,[]); assert.ok(r.boardGifts.displaced); assert.deepEqual({x:r.boardGifts.displaced.x,y:r.boardGifts.displaced.y},pos(palaces.find(p=>p.id==='sidon')));
 assert.equal(r.decks.gifts.discard.length,0); assert.equal(interVoyageWindow(r.game),true);
});

test('lethal interception loads excess damage even when compatible slots are full',()=>{
 const r=fixture(); r.game.players.blue.themeHand=[card];
 assert.ok(playIntercept(r,'blue',card,'red','sidon'));
 const local=playerStormRoom(r,'red');
 local.game.stormEncounter.stage='shipwreck';
 r.game.players.red.cargo=Array.from({length:9},(_,i)=>({id:`damage-${i}`,kind:'damage',weights:{front:'heavy'},faceUp:true,slot:null}));
 assert.equal(groupAction(r,'red','finish-shipwreck'),false);
 assert.ok(transferCargo(local,'take'));
 assert.ok(r.game.players.red.cargo.every(g=>g.slot));
 assert.ok(groupAction(r,'red','finish-shipwreck'));
});

test('pirate strongholds without an allied palace return displaced gifts to the pool',()=>{
 for (const location of ['pirate-issikos','tyre']) {
  const r=fixture(); r.game.alliances={}; r.game.players.blue.themeHand=[card];
  r.game.players.red.cargo=[{id:'displaced',kind:'gift',front:'/gift.webp',back:'/back.webp',slot:null}];
  assert.ok(playIntercept(r,'blue',card,'red',location));
  const local=playerStormRoom(r,'red'), rolls=[1,2]; assert.ok(rollStorm(local,()=>rolls.shift()));
  assert.ok(groupAction(r,'red','advance-storm'));
  r.game.players.red.cargo.filter(g=>g.kind==='damage').forEach((damage,i)=>damage.slot=`heavy-${i}`);
  assert.ok(groupAction(r,'red','finish-storm-cargo'));
  assert.equal(r.game.interceptPlunder,undefined); assert.equal(r.decks.gifts.discard.length,1);
 }
});

test('allied palace selection keeps only chosen gifts and rejects invalid selections',()=>{
 const r=fixture(); r.game.players.blue.themeHand=[card];
 r.game.players.red.cargo=['one','two'].map(id=>({id,kind:'gift',front:'/gift.webp',back:'/back.webp',slot:null}));
 assert.ok(playIntercept(r,'blue',card,'red','sidon'));
 const local=playerStormRoom(r,'red'), rolls=[1,2]; assert.ok(rollStorm(local,()=>rolls.shift()));
 assert.ok(groupAction(r,'red','advance-storm'));
 r.game.players.red.cargo.filter(g=>g.kind==='damage').forEach((damage,i)=>damage.slot=`heavy-${i}`);
 assert.ok(groupAction(r,'red','finish-storm-cargo'));
 assert.equal(finishInterceptPlunder(r,['invalid']),false);
 assert.equal(finishInterceptPlunder(r,['one','one']),false);
 assert.ok(finishInterceptPlunder(r,['one']));
 assert.ok(r.boardGifts.one); assert.equal(r.boardGifts.two,undefined);
 assert.equal(r.decks.gifts.discard.length,1); assert.deepEqual(r.game.players.blue.cargo,[]);
});

test('interception source identifies pirates and the initiating hero’s ally', async () => {
  const {interceptSourceLabel}=await import('../src/intercept.ts');
  assert.equal(interceptSourceLabel({interceptLocationId:'pirate-libykon'},'Odysseus'),'Intercepted by pirates');
  assert.equal(interceptSourceLabel({modifier:{label:'Eastern pirate hideout'}},'Odysseus'),'Intercepted by pirates');
  for (const location of ['tyre','awarna']) {
    assert.equal(interceptSourceLabel({interceptLocationId:location},'Paris'),'Intercepted by pirates');
    assert.equal(interceptSourceLabel({modifier:{label:location.toUpperCase()}},'Paris'),'Intercepted by pirates');
  }
  assert.equal(interceptSourceLabel({interceptLocationId:'sidon'},'Odysseus'),'Intercepted by Odysseus’s ally');
  assert.equal(interceptSourceLabel({interceptLocationId:'sidon'}),'Intercepted by an ally');
});

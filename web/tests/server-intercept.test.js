import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withServer,receive,send} from './helpers/server.js';
import {gridNodes} from '../src/voyage.ts';
import {shipWater} from '../src/storm-resolution.ts';
import {boardSize,stormSites} from '../src/board-sites.ts';
const pos=p=>({x:p.x/boardSize.width,y:p.y/boardSize.height});

test('solo Intercept switches control to the targeted hero and accepts their roll',async()=>{
 const node=gridNodes.find(n=>shipWater(pos(n))?.sea==='aigyption-pelagos');
 const card='/cards/theme/026-intercept.webp';
 const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:false,voyageStarted:true,voyageDone:false});
 const blue=player(), red=player(); blue.themeHand=[card];
 const game={turn:1,season:'winter',phase:'voyage',activePlayer:'blue',roundPhase:'voyage',voyageStage:'select',voyageResolution:[],voyageCommitted:{},playerOrder:['blue','red'],players:{blue,red},alliances:{},sackedPalaces:{},helens:[]};
 const rooms={test:{boardVersion:2,themeCatalogVersion:6,storm:pos(stormSites[0]),pieces:{blue:pos(node),red:pos(node)},lobby:{started:true,solo:true,seats:[{color:'blue',name:'Host',token:'b'},{color:'red',name:'Second',token:'r'}]},game}};
 await withServer({rooms},async server=>{
  const {socket}=await server.open('room=test&token=b');
  const destination=pos(gridNodes.find(n=>n.id!==node.id));
  socket.send(JSON.stringify({type:'solo-move-ship',ship:'red',...destination}));
  socket.send(JSON.stringify({type:'set-admin-mode',enabled:true}));
  let state=await send(socket,{type:'solo-move-ship',ship:'blue',...destination}); assert.deepEqual(state.pieces.red,pos(node)); assert.deepEqual(state.pieces.blue,destination);
  await send(socket,{type:'solo-move-ship',ship:'blue',...pos(node)});
  socket.send(JSON.stringify({type:'set-admin-mode',enabled:false}));
  socket.send(JSON.stringify({type:'solo-move-ship',ship:'red',...destination}));
  state=await send(socket,{type:'play-intercept',path:card,target:'red',palaceId:'pirate-libykon'}); assert.deepEqual(state.pieces.red,pos(node)); assert.equal(state.game.activePlayer,'red'); assert.equal(state.game.stormEncounter.source,'intercept'); assert.equal(state.game.stormEncounter.stage,'roll');
  state=await send(socket,{type:'roll-storm'});
  assert.equal(state.game.activePlayer,'red'); assert.equal(state.game.stormEncounter.stage,'result'); assert.equal(state.game.stormEncounter.modifier.value,0);
 });
});

test('Pirate Ally responds to Intercept and can itself be countered by Will of Zeus',async()=>{
 const node=gridNodes.find(n=>shipWater(pos(n))?.sea==='aigyption-pelagos');
 const card='/cards/theme/026-intercept.webp', pirate='/cards/hospitality/023-pirate-ally.webp', zeus='/cards/theme/031-will-of-zeus.webp';
 const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:false,voyageStarted:true,voyageDone:false});
 const blue=player(),red=player(); blue.themeHand=[card]; red.pirateAllies=[pirate];
 const game={turn:1,season:'winter',phase:'voyage',activePlayer:'blue',roundPhase:'voyage',voyageStage:'select',voyageResolution:[],voyageCommitted:{},playerOrder:['blue','red'],players:{blue,red},alliances:{},sackedPalaces:{},helens:[]};
 const room={boardVersion:2,themeCatalogVersion:6,storm:pos(stormSites[0]),pieces:{blue:pos(node),red:pos(node)},lobby:{started:true,solo:true,seats:[{color:'blue',name:'Host',token:'b'},{color:'red',name:'Second',token:'r'}]},game,decks:{theme:{draw:['replacement'],discard:[]},hospitality:{draw:[],discard:[],held:[pirate]}}};
 const counter=structuredClone(room); counter.game.players.blue.themeHand.push(zeus);
 const ally=structuredClone(room), allyNode=gridNodes.find(n=>shipWater(pos(n))?.sea==='pelagos-tyron');
 ally.pieces={blue:pos(allyNode),red:pos(allyNode)}; ally.game.alliances={sidon:['blue']};
 await withServer({rooms:{direct:room,counter,ally}},async server=>{
  let {socket}=await server.open('room=ally&token=b');
  let allyState=await send(socket,{type:'play-intercept',path:card,target:'red',palaceId:'sidon'});
  assert.equal(allyState.game.zeusResponse,undefined); assert.equal(allyState.game.stormEncounter.source,'intercept');
  socket.terminate();
  for (const id of ['direct','counter']) {
   ({socket}=await server.open(`room=${id}&token=b`));
   let state=await send(socket,{type:'play-intercept',path:card,target:'red',palaceId:'pirate-libykon'});
   assert.deepEqual(state.game.zeusResponse.players,['red']); assert.equal(state.game.stormEncounter,undefined);
   state=await send(socket,{type:'cancel-with-pirate-ally',path:pirate});
   if (id==='counter') {
    assert.equal(state.game.zeusResponse.card,pirate);
    state=await send(socket,{type:'cancel-with-zeus',path:zeus});
    assert.equal(state.game.zeusResponse.acknowledgment,true);
    assert.deepEqual(state.game.zeusResponse.players,['red']);
    state=await send(socket,{type:'continue-zeus-cancellation'});
    assert.equal(state.game.stormEncounter.source,'intercept');
    assert.deepEqual(state.game.players.red.themeHand,['replacement']);
   } else {
    assert.equal(state.game.zeusResponse,undefined); assert.equal(state.game.stormEncounter,undefined);
    assert.deepEqual(state.game.players.blue.themeHand,['replacement']);
   }
   assert.deepEqual(state.game.players.red.pirateAllies,[]); assert.ok(state.decks.hospitality.discard.includes(pirate)); assert.ok(!state.decks.hospitality.held.includes(pirate));
   socket.terminate();
  }
 });
});

test('the trader can Intercept during upkeep trade, and Pirate Ally cancels a Tyre interception',async()=>{
 const node=gridNodes.find(n=>shipWater(pos(n))?.sea==='pelagos-tyron' && !n.palace);
 const card='/cards/theme/026-intercept.webp', pirate='/cards/hospitality/023-pirate-ally.webp';
 const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:false,voyageStarted:false,voyageDone:false});
 const blue=player(),red=player(); blue.themeHand=[card]; red.pirateAllies=[pirate];
 const game={turn:2,season:'winter',phase:'upkeep',activePlayer:'blue',roundPhase:'voyage',playerOrder:['red','blue'],players:{blue,red},alliances:{sidon:['blue'],byblos:['blue']},sackedPalaces:{},helens:[],
  upkeep:{stage:'trade',palaces:[{palaceId:'sidon',giftIds:[]},{palaceId:'byblos',giftIds:[]}],cursors:{},ready:['blue'],traders:['blue'],trader:0,offer:null,turnPlayer:'red'}};
 const room={boardVersion:2,themeCatalogVersion:6,storm:pos(stormSites[0]),pieces:{blue:{x:0,y:0},red:pos(node)},lobby:{started:true,solo:false,seats:[{color:'blue',name:'Blue',token:'b'},{color:'red',name:'Red',token:'r'}]},game,decks:{theme:{draw:['replacement'],discard:[]},hospitality:{draw:[],discard:[],held:[pirate]}}};
 const unanswered=structuredClone(room); unanswered.game.players.red.pirateAllies=[]; unanswered.decks.hospitality.held=[];
 await withServer({rooms:{pirate:room,unanswered}},async server=>{
  const connect=async(id,token)=>(await server.open(`room=${id}&token=${token}`)).socket;
  const sendAll=async(ws,peers,action)=>{const updates=Promise.all(peers.map(p=>receive(p,4000)));ws.send(JSON.stringify(action));return (await updates)[peers.indexOf(ws)];};
  const blueSocket=await connect('pirate','b'), redSocket=await connect('pirate','r'), peers=[blueSocket,redSocket];
  let state=await sendAll(blueSocket,peers,{type:'play-intercept',path:card,target:'red',palaceId:'tyre'});
  assert.deepEqual(state.game.zeusResponse.players,['red']); assert.equal(state.game.zeusResponse.pirateIntercept,true);
  state=await sendAll(redSocket,peers,{type:'cancel-with-pirate-ally',path:pirate});
  assert.equal(state.game.zeusResponse,undefined); assert.equal(state.game.stormEncounter,undefined); assert.equal(state.game.phase,'upkeep');
  // Red's view hides Blue's hand: Blue drew the replacement in place of the cancelled Intercept.
  assert.equal(state.game.players.blue.themeHandCount,1); assert.deepEqual(state.decks.theme.draw,[]); assert.deepEqual(state.game.players.red.pirateAllies,[]);
  assert.ok(state.decks.hospitality.discard.includes(pirate));
  state=await sendAll(blueSocket,peers,{type:'finish-upkeep'}); assert.notEqual(state.game.phase,'upkeep'); assert.equal(state.game.upkeep,null);
  const solo=await connect('unanswered','b');
  state=await send(solo,{type:'play-intercept',path:card,target:'red',palaceId:'tyre'});
  assert.equal(state.game.stormEncounter.source,'intercept'); assert.equal(state.game.phase,'upkeep'); assert.equal(state.game.upkeep.stage,'trade');
 });
});

test('all multiplayer seats see the intercepted hero and their damage resolution',async()=>{
 const node=gridNodes.find(n=>shipWater(pos(n))?.sea==='aigyption-pelagos');
 const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageStarted:true,voyageDone:false});
 const encounter={stage:'cargo',source:'intercept',sea:'aigyption-pelagos',water:shipWater(pos(node)),modifier:{label:'Pirate hideout',value:0},tokens:['damage']};
 const game={turn:1,season:'winter',phase:'voyage',activePlayer:'blue',roundPhase:'voyage',voyageStage:'select',playerOrder:['blue','red','green'],players:{blue:player(),red:player(),green:player()},alliances:{},sackedPalaces:{},helens:[],stormEncounter:encounter,stormGroup:{players:{red:encounter},order:['red'],activePlayer:'blue',stage:'preparing',step:0,intercept:true}};
 game.players.red.cargo=[{id:'damage-test',kind:'damage'}];
 const rooms={};
 for (const stage of ['roll','result','cargo']) { const copy=structuredClone(game); copy.stormGroup.players.red.stage=stage; rooms[stage]={boardVersion:2,themeCatalogVersion:6,storm:pos(stormSites[0]),pieces:{blue:pos(node),red:pos(node),green:pos(node)},lobby:{started:true,solo:false,seats:[{color:'blue',name:'Blue',token:'b'},{color:'red',name:'Red',token:'r'},{color:'green',name:'Green',token:'g'}]},game:copy}; }
 await withServer({rooms},async server=>{
  for (const stage of ['roll','result','cargo']) for (const token of ['b','r','g']) {
   const {socket,initial:state}=await server.open(`room=${stage}&token=${token}`);
   assert.equal(state.game.activePlayer,'red'); assert.equal(state.game.stormEncounter.source,'intercept'); assert.equal(state.game.stormEncounter.stage,stage);
   assert.equal(state.game.players.red.cargo[0].id,'damage-test'); socket.terminate();
  }
 });
});

test('the interceptor must finish loading plundered gifts before other actions',async()=>{
 const node=gridNodes.find(n=>shipWater(pos(n))?.sea==='aigyption-pelagos');
 const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageStarted:true,voyageDone:false});
 const game={turn:1,season:'winter',phase:'voyage',activePlayer:'blue',roundPhase:'voyage',voyageStage:'inter-voyage',voyageResolution:['red'],voyageCommitted:{},playerOrder:['blue','red'],players:{blue:player(),red:player()},alliances:{},sackedPalaces:{},helens:[],interceptPlunder:{player:'blue',target:'red',giftIds:['loot']}};
 game.players.blue.cargo=[{id:'loot',kind:'gift',front:'/gift.webp',back:'/back.webp',weights:{front:'heavy',back:'heavy'},faceUp:true,slot:null}];
 const rooms={test:{boardVersion:2,themeCatalogVersion:6,storm:pos(stormSites[0]),pieces:{blue:pos(node),red:pos(node)},lobby:{started:true,solo:false,seats:[{color:'blue',name:'Blue',token:'b'},{color:'red',name:'Red',token:'r'}]},game,decks:{theme:{draw:[],discard:[]},gifts:{draw:[],discard:[]}}}};
 await withServer({rooms},async server=>{
  const {socket,initial}=await server.open('room=test&token=b'); let state=initial;
  assert.deepEqual(state.game.interceptPlunder.giftIds,['loot']);
  socket.send(JSON.stringify({type:'finish-inter-voyage'}));
  await assert.rejects(receive(socket,500));
  state=await send(socket,{type:'transfer-cargo',direction:'take'});
  const slot=state.game.players.blue.cargo[0].slot; assert.ok(slot);
  state=await send(socket,{type:'finish-intercept-plunder'});
  assert.equal(state.game.interceptPlunder,undefined); assert.equal(state.game.players.blue.cargo[0].slot,slot);
 });
});

test('intercepted player can load damage before completing a lethal interception',async()=>{
 const node=gridNodes.find(n=>shipWater(pos(n))?.sea==='aigyption-pelagos');
 const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageStarted:true,voyageDone:false});
 const encounter={stage:'shipwreck',source:'intercept',sea:'aigyption-pelagos',water:shipWater(pos(node)),modifier:{label:'Pirate hideout',value:0},tokens:[],interceptLocationId:'pirate-libykon'};
 const blue=player(),red=player(); red.cargo=Array.from({length:5},(_,i)=>({id:`damage-${i}`,kind:'damage',weights:{front:'heavy'},faceUp:true,slot:null}));
 const game={turn:1,season:'winter',phase:'voyage',activePlayer:'blue',roundPhase:'voyage',voyageStage:'select',voyageResolution:['red'],playerOrder:['blue','red'],players:{blue,red},alliances:{},sackedPalaces:{},helens:[],stormEncounter:encounter,stormGroup:{players:{red:encounter},order:['red'],activePlayer:'blue',stage:'preparing',step:0,intercept:true}};
 const rooms={test:{boardVersion:2,themeCatalogVersion:6,storm:pos(stormSites[0]),pieces:{blue:pos(node),red:pos(node)},lobby:{started:true,solo:false,seats:[{color:'blue',name:'Blue',token:'b'},{color:'red',name:'Red',token:'r'}]},game,decks:{theme:{draw:[],discard:[]},gifts:{draw:[],discard:[]}}}};
 await withServer({rooms},async server=>{
  const {socket}=await server.open('room=test&token=r');
  socket.send(JSON.stringify({type:'finish-shipwreck'}));
  let state=await send(socket,{type:'transfer-cargo',direction:'take'});
  assert.equal(state.game.stormEncounter.stage,'shipwreck'); assert.ok(state.game.players.red.cargo.every(g=>g.slot));
  state=await send(socket,{type:'finish-shipwreck'});
  assert.equal(state.game.players.red.shipwrecked,true);
 });
});

test('an allied palace keeps only the selected intercepted gifts',async()=>{
 const node=gridNodes.find(n=>shipWater(pos(n))?.sea==='pelagos-tyron');
 const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageStarted:true,voyageDone:false});
 const blue=player(), red=player(); blue.cargo=['keep','discard'].map(id=>({id,kind:'gift',front:'/gift.webp',back:'/back.webp',weights:{front:'heavy'},faceUp:true,slot:null}));
 const game={turn:1,season:'winter',phase:'voyage',activePlayer:'blue',roundPhase:'voyage',voyageStage:'inter-voyage',voyageResolution:['red'],playerOrder:['blue','red'],players:{blue,red},alliances:{sidon:['blue']},sackedPalaces:{},helens:[],interceptPlunder:{player:'blue',target:'red',giftIds:['keep','discard'],palaceId:'sidon'}};
 const rooms={test:{boardVersion:2,themeCatalogVersion:6,storm:pos(stormSites[0]),pieces:{blue:pos(node),red:pos(node)},lobby:{started:true,solo:false,seats:[{color:'blue',name:'Blue',token:'b'},{color:'red',name:'Red',token:'r'}]},game,decks:{theme:{draw:[],discard:[]},gifts:{draw:[],discard:[]}}}};
 await withServer({rooms},async server=>{
  const {socket}=await server.open('room=test&token=b');
  socket.send(JSON.stringify({type:'transfer-cargo',direction:'take'}));
  const state=await send(socket,{type:'finish-intercept-plunder',giftIds:['keep']});
  assert.equal(state.game.interceptPlunder,undefined); assert.ok(state.boardGifts.keep); assert.equal(state.boardGifts.discard,undefined); assert.deepEqual(state.game.players.blue.cargo,[]);
 });
});

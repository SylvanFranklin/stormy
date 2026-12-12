import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, send, receive } from './helpers/server.js';
import palaces from '../src/palaces.json' with {type:'json'};
import { boardSize } from '../src/board-sites.ts';

const join=async (server,token)=>(await server.open(token ? `room=test&token=${token}` : 'room=test')).socket;
/** Resolve with the next n messages on a socket. */
const collect=(ws,n,label='No messages')=>new Promise((resolve,reject)=>{const received=[];const timer=setTimeout(()=>{ws.off('message',on);reject(Error(label))},3000);const on=raw=>{received.push(JSON.parse(raw));if(received.length===n){clearTimeout(timer);ws.off('message',on);resolve(received)}};ws.on('message',on)});

test('Helen looks reveal privately and undamaged ships wait at repair after continuing', async () => {
  const game={turn:1,season:'winter',phase:'hospitality',encounterStep:'oracle',activePlayer:'blue',players:{blue:{voyageHand:[],cargo:[],themeHand:[]}},helens:[{id:'a',identity:'helen',palaceId:'paphos',x:.5,y:.5}],helenLook:{source:'oracle',tokenId:null}};
  const palace=palaces.find(p=>p.id==='paphos');
  await withServer({rooms:{test:{boardVersion:2,pieces:{blue:{x:palace.x/boardSize.width,y:palace.y/boardSize.height}},voyages:{},game}}}, async server => {
    const actor=await join(server), peer=await join(server);
    const actorMessages=collect(actor,2);
    const publicUpdate=receive(peer); actor.send(JSON.stringify({type:'look-at-helen',tokenId:'a'}));
    const [reveal,actorState]=await actorMessages; assert.deepEqual(reveal.reveal,{tokenId:'a',identity:'helen'});
    const other=await publicUpdate; assert.equal(other.game.helenLook.tokenId,'a'); assert.equal(other.game.helens[0].identity,undefined);
    assert.equal(actorState.game.helens[0].identity,undefined);
    const state=await send(actor,{type:'finish-helen-look'}); assert.equal(state.game.helenLook,null); assert.equal(state.game.phase,'hospitality'); const nextState=await send(actor,{type:'finish-encounter'}); assert.equal(nextState.game.phase,'helen-year'); assert.ok(nextState.game.helenYearCard); assert.equal(nextState.game.turn,2);
  });
});

test('a Helen look can finish when a storm is also pending', async () => {
  const game={turn:1,season:'winter',phase:'hospitality',encounterStep:'helen',activePlayer:'blue',players:{blue:{voyageHand:[],cargo:[],themeHand:[]}},helens:[{id:'a',identity:'helen',palaceId:'paphos',x:.5,y:.5}],helenLook:{source:'helen',tokenId:null},stormEncounter:{stage:'roll',sea:'pelagos-tyron',water:{sea:'pelagos-tyron',shade:'medium'},modifier:null}};
  const palace=palaces.find(p=>p.id==='paphos');
  await withServer({rooms:{test:{boardVersion:2,pieces:{blue:{x:palace.x/boardSize.width,y:palace.y/boardSize.height}},voyages:{},game}}}, async server => {
    const ws=await join(server);
    const messages=collect(ws,2,'No reveal');
    ws.send(JSON.stringify({type:'look-at-helen',tokenId:'a'})); const [reveal,state]=await messages; assert.equal(reveal.reveal.identity,'helen'); assert.equal(state.game.helenLook.tokenId,'a'); assert.equal(state.game.stormEncounter.stage,'roll');
    const after=await send(ws,{type:'finish-helen-look'}); assert.equal(after.game.helenLook,null); assert.equal(after.game.stormEncounter.stage,'roll');
  });
});

test('Rumors is public while both selected Helens remain private in multiplayer', async () => {
  const card='/cards/theme/048-rumors.webp';
  const game={turn:1,season:'winter',phase:'hospitality',roundPhase:'encounter',encounterStep:'oracle',activePlayer:'blue',playerOrder:['blue','red'],players:{blue:{voyageHand:[],cargo:[],themeHand:[card],voyageSeas:[],voyageThemePending:false},red:{voyageHand:[],cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:false}},helens:[{id:'a',identity:'helen',palaceId:'paphos'},{id:'b',identity:'princess',palaceId:'tyre'}]};
  const lobby={started:true,seats:[{color:'blue',name:'Blue',token:'blue-token'},{color:'red',name:'Red',token:'red-token'}]};
  await withServer({rooms:{test:{themeCatalogVersion:4,boardVersion:2,lobby,pieces:{},voyages:{},game,decks:{theme:{draw:[],discard:[]}}}}}, async server => {
    const actor=await join(server,'blue-token'), peer=await join(server,'red-token');
    const exchange=async action=>{const a=receive(actor), b=receive(peer);actor.send(JSON.stringify(action));return Promise.all([a,b])};
    let [own,other]=await exchange({type:'play-theme',path:card});
    assert.equal(other.game.helenLook.card,card); assert.deepEqual(other.decks.theme.discard,[card]);
    for (const [id,identity] of [['a','helen'],['b','princess']]) {
      const messages=collect(actor,2);
      const peerState=receive(peer); actor.send(JSON.stringify({type:'look-at-helen',tokenId:id}));
      const [reveal]=await messages; assert.deepEqual(reveal.reveal,{tokenId:id,identity});
      other=await peerState; assert.equal(other.game.helenLook.tokenId,null); assert.equal(other.game.helenLook.viewed,undefined); assert.ok(other.game.helens.every(token=>token.identity===undefined));
    }
    [own,other]=await exchange({type:'finish-helen-look'});
    assert.equal(own.game.helenLook,null); assert.equal(own.game.encounterStep,'oracle');
  });
});

test('A Caution to All lets the other players look simultaneously and privately and resume diplomacy', async () => {
  const card='/cards/theme/002-a-caution-to-all.webp';
  const game={turn:1,season:'winter',phase:'hospitality',encounterStep:'hosting',palaceChoice:'diplomacy',palaceId:'nerabos',diplomacy:{roll:null},activePlayer:'blue',playerOrder:['blue','red','green'],players:{blue:{voyageHand:[],cargo:[],themeHand:[card],voyageSeas:[],voyageThemePending:false},red:{voyageHand:[],cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:false},green:{voyageHand:[],cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:false}},helens:[{id:'a',identity:'princess-1',palaceId:'paphos'}]};
  const lobby={started:true,seats:[{color:'blue',name:'Blue',token:'blue-token'},{color:'red',name:'Red',token:'red-token'},{color:'green',name:'Green',token:'green-token'}]};
  await withServer({rooms:{test:{themeCatalogVersion:4,boardVersion:2,lobby,pieces:{},voyages:{},game,decks:{theme:{draw:[],discard:[]}}}}}, async server => {
    const actor=await join(server,'blue-token'), viewer=await join(server,'red-token'), green=await join(server,'green-token');
    let actorState=receive(actor), viewerState=receive(viewer), greenState=receive(green); actor.send(JSON.stringify({type:'play-theme',path:card}));
    let [a,b,g]=await Promise.all([actorState,viewerState,greenState]); assert.equal(b.game.helenLook.player,'red'); assert.equal(g.game.helenLook.player,'green'); assert.equal(a.game.helenLook.tokenId,null);
    const viewerMessages=collect(viewer,2,'No private reveal');
    actorState=receive(actor); greenState=receive(green); viewer.send(JSON.stringify({type:'look-at-helen',tokenId:'a'}));
    const [reveal,own]=await viewerMessages; a=await actorState; g=await greenState; assert.equal(g.game.helenLook.tokenId,null);
    assert.deepEqual(reveal.reveal,{tokenId:'a',identity:'princess-1'}); assert.equal(own.game.helenLook.tokenId,'a');
    assert.equal(a.game.helenLook.tokenId,null); assert.equal(a.game.helens[0].identity,undefined);
    actorState=receive(actor); viewerState=receive(viewer); greenState=receive(green); viewer.send(JSON.stringify({type:'finish-helen-look'}));
    [a,b,g]=await Promise.all([actorState,viewerState,greenState]); assert.ok(a.game.helenLook); assert.deepEqual(g.game.helenLook.pendingPlayers,['green']);
    actorState=receive(actor); viewerState=receive(viewer); greenState=receive(green); green.send(JSON.stringify({type:'finish-helen-look'}));
    [a,b,g]=await Promise.all([actorState,viewerState,greenState]); assert.equal(a.game.helenLook,null); assert.equal(b.game.helenLook,null); assert.equal(a.game.palaceChoice,'diplomacy');
  });
});

test('Rumors of Helen hospitality keeps the chosen Helen private in multiplayer', async () => {
  const path='/cards/hospitality/026-rumors-of-helen.webp';
  const game={turn:1,season:'winter',phase:'hospitality',roundPhase:'encounter',encounterStep:'hosting',palaceChoice:'hospitality',palaceId:'lapethos',activePlayer:'blue',playerOrder:['blue','red'],players:{blue:{voyageHand:[],cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:false},red:{voyageHand:[],cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:false}},encounter:{path,name:'Rumors of Helen',gifts:'Rank',text:'',palace:'Lapethos',rank:2,requested:2,drawn:2,drawPending:false,needsValue:false,manual:false},helens:[{id:'a',identity:'helen',palaceId:'ura'},{id:'b',identity:'princess-1',palaceId:'paphos'}]};
  const lobby={started:true,seats:[{color:'blue',name:'Blue',token:'blue-token'},{color:'red',name:'Red',token:'red-token'}]};
  await withServer({rooms:{test:{themeCatalogVersion:4,boardVersion:2,lobby,pieces:{},voyages:{},game}}}, async server => {
    const actor=await join(server,'blue-token'), peer=await join(server,'red-token');
    const a=receive(actor), b=receive(peer); actor.send(JSON.stringify({type:'finish-hospitality'}));
    assert.equal((await a).game.helenLook.source,'hospitality-rumors'); const watched=await b; assert.equal(watched.game.helenLook.tokenId,null); assert.equal(watched.game.helenLook.card,path); assert.equal(watched.game.helenLook.remaining,2);
    const messages=collect(actor,2);
    const peerState=receive(peer); actor.send(JSON.stringify({type:'look-at-helen',tokenId:'a'}));
    const [reveal,own]=await messages; assert.deepEqual(reveal.reveal,{tokenId:'a',identity:'helen'}); assert.equal(own.game.helenLook.tokenId,'a');
    const other=await peerState; assert.equal(other.game.helenLook.tokenId,null); assert.equal(other.game.helenLook.viewed,undefined); assert.ok(other.game.helens.every(token=>token.identity===undefined));
  });
});

test('Fugitive Diviner look is private and returns to the oracle', async () => {
  const game={turn:2,season:'winter',phase:'hospitality',encounterStep:'oracle',activePlayer:'blue',playerOrder:['blue','red'],players:{blue:{voyageHand:[],cargo:[{id:'diviner',kind:'expert',name:'Fugitive Diviner',front:'/experts/fugitive-diviner.webp',slot:'gift-2'}],themeHand:[]},red:{voyageHand:[],cargo:[],themeHand:[]}},helens:[{id:'a',identity:'helen',palaceId:'paphos'}]};
  const lobby={started:true,seats:[{color:'blue',name:'Blue',token:'blue-token'},{color:'red',name:'Red',token:'red-token'}]};
  await withServer({rooms:{test:{themeCatalogVersion:4,boardVersion:2,lobby,pieces:{},voyages:{},game}}}, async server => {
    const actor=await join(server,'blue-token'), peer=await join(server,'red-token');
    let own=receive(actor), other=receive(peer); actor.send(JSON.stringify({type:'use-fugitive-diviner'})); assert.equal((await own).game.helenLook.source,'fugitive-diviner'); await other;
    const messages=collect(actor,2);
    other=receive(peer); actor.send(JSON.stringify({type:'look-at-helen',tokenId:'a'}));
    const [reveal]=await messages; assert.deepEqual(reveal.reveal,{tokenId:'a',identity:'helen'});
    const publicState=await other; assert.equal(publicState.game.helenLook.tokenId,null); assert.equal(publicState.game.helens[0].identity,undefined);
    const state=await send(actor,{type:'finish-helen-look'}); assert.equal(state.game.encounterStep,'oracle'); assert.equal(state.game.players.blue.fugitiveDivinerTurn,2);
  });
});

test('Helen swap acknowledgements reconcile accepted and rejected predictions', async () => {
  const game={turn:1,season:'winter',phase:'hospitality',encounterStep:'helen',helenMode:'compare',palaceId:'paphos',activePlayer:'blue',players:{blue:{voyageHand:[],cargo:[],themeHand:[]}},helens:[{id:'a',identity:'helen',palaceId:'paphos'},{id:'b',identity:'princess',owner:'blue',palaceId:null,faceUp:true}]};
  await withServer({rooms:{test:{boardVersion:2,pieces:{},voyages:{},game}}}, async server => {
    const ws=await join(server);
    let state=await send(ws,{type:'swap-helens',clientSwapId:1});
    assert.equal(state.swapAck,1); assert.equal(state.game.helens.find(t=>t.id==='a').owner,'blue'); assert.equal(state.game.helens.find(t=>t.id==='b').identity,undefined);
    await send(ws,{type:'finish-helen'});
    state=await send(ws,{type:'swap-helens',clientSwapId:2});
    assert.equal(state.swapAck,2); assert.equal(state.game.helens.find(t=>t.id==='a').owner,'blue');
  });
});

test('Escape lets only the named hero remove a ship Helen without revealing it', async () => {
  const player=()=>({voyageHand:[],cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:false});
  const game={turn:2,season:'winter',phase:'helen-year',helenYearCard:'/cards/helen-year/017-escape-3.webp',helenWilling:false,activePlayer:'blue',playerOrder:['blue','red'],players:{blue:player(),red:player()},helens:[{id:'a',identity:'helen',owner:'blue'},{id:'b',identity:'princess-1',palaceId:'paphos'}]};
  const lobby={started:true,seats:[{color:'blue',name:'Blue',token:'blue-token'},{color:'red',name:'Red',token:'red-token'}]};
  await withServer({rooms:{test:{themeCatalogVersion:4,boardVersion:2,lobby,pieces:{},voyages:{},voyageInPlay:{},game,decks:{'voyage-winter':{draw:[],discard:[]}}}}}, async server => {
    const blue=await join(server,'blue-token'), red=await join(server,'red-token');
    let a=receive(blue), b=receive(red); blue.send(JSON.stringify({type:'finish-helen-year'}));
    let [blueState,redState]=await Promise.all([a,b]);
    assert.equal(redState.game.phase,'helen-year'); assert.deepEqual(redState.game.helenYearReady,['blue']);
    a=receive(blue); b=receive(red); red.send(JSON.stringify({type:'finish-helen-year'}));
    [blueState,redState]=await Promise.all([a,b]); assert.equal(redState.game.helenLook.player,'red');
    blue.send(JSON.stringify({type:'select-escape-helen',tokenId:'b'}));
    blue.send(JSON.stringify({type:'finish-helen-look'}));
    a=receive(blue); b=receive(red); red.send(JSON.stringify({type:'select-escape-helen',tokenId:'a'}));
    [blueState,redState]=await Promise.all([a,b]);
    assert.equal(redState.game.helenLook.tokenId,'a'); assert.equal(blueState.game.helenLook.tokenId,null);
    assert.equal(redState.game.helens.find(token=>token.id==='a').identity,undefined);
    a=receive(blue); b=receive(red); red.send(JSON.stringify({type:'finish-helen-look'}));
    [blueState,redState]=await Promise.all([a,b]);
    assert.deepEqual(redState.game.helens.map(token=>token.id),['b']); assert.equal(redState.game.helenLook,null);
    assert.notEqual(redState.game.phase,'helen-year');
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, receive, send, receiveUntil } from './helpers/server.js';
import palaces from '../src/palaces.json' with {type:'json'};
import catalog from '../cards.json' with {type:'json'};
import { boardSize, stormSites } from '../src/board-sites.ts';
import { nextStormSite } from '../src/storm-cycle.ts';

test('docked voyagers burn calm cards automatically, wait to burn storm cards, and keep their palace', async () => {
  const palace=palaces.find(p=>p.id==='lapethos');
  const parked={x:palace.x/boardSize.width,y:palace.y/boardSize.height};
  const stormCard='/cards/voyage/003-winter-03.webp', nextCard='/cards/voyage/006-winter-06.webp';
  const arrivals=[{player:'blue',palaceId:palace.id}];
  const initialStorm={x:stormSites[0].x/boardSize.width,y:stormSites[0].y/boardSize.height};
  const rooms={test:{boardVersion:2,storm:initialStorm,pieces:{blue:parked},
    voyages:{blue:'winter-3'},voyageInPlay:{blue:stormCard},game:{
      turn:1,season:'winter',phase:'voyage',activePlayer:'blue',playerOrder:['blue'],helens:[],
      roundPhase:'voyage',voyageStage:'resolve',voyageResolution:['blue'],voyageCommitted:{blue:stormCard},palaceArrivals:arrivals,
      players:{blue:{voyageHand:[stormCard,nextCard],cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:false,voyageStarted:true,voyageDone:false,encounterPalace:palace.id}}
    }}};
  await withServer({rooms}, async server => {
    const {socket,initial}=await server.open('room=test'); let state=initial;
    // A storm card waits for its player to press Burn; calm cards then burn on a timer.
    assert.equal(state.game.voyageStage,'resolve');
    assert.deepEqual(state.storm,initialStorm);
    assert.deepEqual(state.game.players.blue.voyageHand,[stormCard,nextCard]);
    await assert.rejects(receive(socket,1000),/no update/);
    assert.deepEqual(state.storm,initialStorm);
    const seen=[], collect=data=>seen.push(JSON.parse(data));
    const reached=receiveUntil(socket,next=>next.game.roundPhase==='encounter',3000,'condition never reached'); socket.on('message',collect);
    socket.send(JSON.stringify({type:'discard-voyage'})); state=await reached; socket.off('message',collect);
    const afterStorm=seen.find(next=>next.game.players.blue.voyageHand.length===1);
    assert.deepEqual(afterStorm.storm,nextStormSite(initialStorm));
    assert.deepEqual(afterStorm.game.players.blue.voyageHand,[nextCard]);
    assert.equal(state.game.phase,'hospitality');
    assert.equal(state.game.palaceId,palace.id);
    assert.deepEqual(state.pieces.blue,parked);
    assert.deepEqual(state.storm,nextStormSite(initialStorm));
    assert.deepEqual(state.game.palaceArrivals,arrivals);
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:true}));
    state=await send(socket,{type:'admin-set-phase',phase:'end'});
    assert.equal(state.game.phase,'end');
    state=await send(socket,{type:'next-turn'});
    assert.equal(state.game.phase,'helen-year');
    state=await send(socket,{type:'finish-helen-year'});
    assert.equal(state.game.turn,2);
    assert.deepEqual(state.game.palaceArrivals,[]);
    assert.equal(state.game.players.blue.encounterPalace,null);
  });
});

for (const pendingVoyage of [false,true]) test(`storm arrival completes the active card when movement ${pendingVoyage ? 'was' : 'was not'} interrupted`, async () => {
  const palace=palaces.find(p=>p.id==='lapethos');
  const first='/cards/voyage/003-winter-03.webp', next='/cards/voyage/006-winter-06.webp', other='/cards/voyage/004-winter-04.webp';
  const player=hand=>({voyageHand:hand,cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:false,voyageStarted:true,voyageDone:false});
  const rooms={test:{boardVersion:2,pieces:{blue:{x:palace.x/boardSize.width,y:palace.y/boardSize.height},red:{x:palace.x/boardSize.width,y:palace.y/boardSize.height}},voyages:{blue:'winter-3',red:'winter-4'},voyageInPlay:{blue:first,red:other},game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',playerOrder:['blue','red'],helens:[],roundPhase:'voyage',voyageStage:'resolve',voyageResolution:['blue','red'],voyageCommitted:{blue:first,red:other},stormEncounter:{stage:'arrival',palaceId:palace.id,pendingVoyage},players:{blue:player([first,next]),red:player([other,next])}}}};
  await withServer({rooms}, async server => {
    const {socket}=await server.open('room=test'); const state=await send(socket,{type:'finish-storm-arrival'});
    assert.equal(state.game.activePlayer,'red');
    assert.deepEqual(state.game.voyageResolution,['red']);
    assert.deepEqual(state.game.players.blue.voyageHand,[next]);
    assert.equal(state.game.players.blue.encounterPalace,palace.id);
    assert.equal(state.game.stormEncounter,undefined);
  });
});

for (const otherFirst of [true, false]) test(`players draw arrival themes independently ${otherFirst ? 'before' : 'after'} the active player`, async () => {
  const player=()=>({voyageHand:[],cargo:[],themeHand:[],voyageSeas:['one','two'],voyageThemePending:true,voyageStarted:true,voyageDone:true,encounterPalace:'lapethos'});
  const rooms={test:{boardVersion:2,lobby:{started:true,seats:[{color:'blue',name:'Blue',token:'b'},{color:'red',name:'Red',token:'r'}]},game:{turn:1,season:'winter',phase:'end',roundPhase:'encounter',arrivalDrawsPending:true,palaceId:null,activePlayer:'blue',playerOrder:['blue','red'],players:{blue:player(),red:player()},helens:[]}}};
  await withServer({rooms}, async server => {
    const sockets=[]; for(const token of ['b','r']) sockets.push((await server.open(`room=test&token=${token}`)).socket);
    const [blue,red]=sockets; const all=()=>Promise.all(sockets.map(s=>receive(s)));
    const first=otherFirst ? red : blue, second=otherFirst ? blue : red;
    let updates=all(); first.send(JSON.stringify({type:'draw-arrival-themes'}));
    let [b,r]=await updates;
    assert.equal(b.game.arrivalDrawsPending,true);
    assert.equal(b.game.phase,'end'); assert.ok(!b.game.encounter);
    assert.equal(b.game.players[otherFirst ? 'red' : 'blue'].voyageThemePending,false);
    updates=all(); second.send(JSON.stringify({type:'draw-arrival-themes'}));
    [b,r]=await updates;
    assert.equal(b.game.arrivalDrawsPending,undefined); assert.equal(b.game.encounterStep,'hosting');
    assert.equal(b.game.players.blue.lastThemeDraw.requested,2);
    assert.equal(r.game.players.red.lastThemeDraw.requested,3);
    updates=all(); blue.send(JSON.stringify({type:'choose-palace-action',choice:'hospitality'}));
    [b]=await updates; assert.equal(b.game.palaceChoice,'hospitality');
  });
});

test('solo host draws for every arrival before the first encounter', async () => {
  const player=()=>({voyageHand:[],cargo:[],themeHand:[],voyageSeas:['one'],voyageThemePending:true,voyageStarted:true,voyageDone:true,encounterPalace:'lapethos'});
  const rooms={test:{boardVersion:2,lobby:{started:true,solo:true,seats:[{color:'blue',name:'Host',token:'b'},{color:'red',name:'Red',token:'r'}]},game:{turn:1,season:'winter',phase:'hospitality',roundPhase:'encounter',encounterStep:'arrival',palaceId:'lapethos',activePlayer:'red',playerOrder:['blue','red'],palaceArrivals:[{player:'red',palaceId:'lapethos'},{player:'blue',palaceId:'lapethos'}],soloArrivalQueue:['red','blue'],players:{blue:player(),red:player()},helens:[]}}};
  await withServer({rooms}, async server => {
    const {socket}=await server.open('room=test&token=b');
    let state=await send(socket,{type:'draw-arrival-themes'});
    assert.equal(state.game.activePlayer,'blue'); assert.deepEqual(state.game.soloArrivalQueue,['blue']); assert.equal(state.game.encounterStep,'arrival');
    state=await send(socket,{type:'draw-arrival-themes'});
    assert.equal(state.game.activePlayer,'red'); assert.equal(state.game.soloArrivalQueue,undefined); assert.equal(state.game.encounterStep,'hosting');
    assert.equal(state.game.players.red.voyageThemePending,false); assert.equal(state.game.players.blue.voyageThemePending,false);
  });
});

test('finishing a palace voyage waits for the other voyage before drawing', async () => {
  const player=(palace,hand)=>({voyageHand:hand,cargo:[],themeHand:[],voyageSeas:['lykion-pelagos'],voyageThemePending:true,voyageStarted:true,voyageDone:false,encounterPalace:palace});
  const next='/cards/voyage/004-winter-04.webp';
  const rooms={test:{boardVersion:2,lobby:{started:true,solo:true,seats:[{color:'blue',name:'Host',token:'b'},{color:'red',name:'Red',token:'r'}]},game:{turn:1,season:'winter',phase:'end',roundPhase:'voyage',voyageStage:'resolve',voyageResolution:['blue','red'],voyageCommitted:{red:next},voyageFinish:{player:'blue',confirmed:false},activePlayer:'blue',playerOrder:['blue','red'],palaceArrivals:[{player:'blue',palaceId:'lapethos'}],players:{blue:player('lapethos',[]),red:player(null,[next])},helens:[]}}};
  await withServer({rooms}, async server => {
    const {socket}=await server.open('room=test&token=b');
    const state=await send(socket,{type:'finish-voyage'});
    assert.equal(state.game.players.blue.voyageThemePending,true);
    assert.ok(!state.game.players.blue.lastThemeDraw);
    assert.equal(state.game.players.blue.voyageDone,true);
    assert.equal(state.game.activePlayer,'red'); assert.equal(state.game.roundPhase,'voyage');
    assert.equal(state.game.players.red.voyageThemePending,true);
  });
});

test('burning a docked storm card pauses for Storm Reverses holders', async () => {
  const sidon=palaces.find(p=>p.id==='sidon'), lapethos=palaces.find(p=>p.id==='lapethos');
  const stormCard='/cards/voyage/003-winter-03.webp', calm='/cards/voyage/006-winter-06.webp', reverse='/cards/theme/039-storm-reverses.webp';
  const at=palace=>({x:palace.x/boardSize.width,y:palace.y/boardSize.height});
  const initialStorm={x:stormSites[0].x/boardSize.width,y:stormSites[0].y/boardSize.height};
  const player=(hand,themes,palace)=>({voyageHand:hand,cargo:[],themeHand:themes,voyageSeas:[],voyageThemePending:false,voyageStarted:true,voyageDone:false,encounterPalace:palace});
  const rooms={test:{boardVersion:2,themeCatalogVersion:4,storm:initialStorm,pieces:{blue:at(sidon),red:at(lapethos)},
    voyages:{blue:'winter-3',red:'winter-6'},voyageInPlay:{blue:stormCard,red:calm},
    lobby:{started:true,solo:true,seats:[{color:'blue',name:'Blue',token:'blue'},{color:'red',name:'Red',token:'red'}]},
    game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',playerOrder:['blue','red'],helens:[],roundPhase:'voyage',voyageStage:'resolve',
      voyageResolution:['blue','red'],voyageCommitted:{blue:stormCard,red:calm},palaceArrivals:[{player:'blue',palaceId:'sidon'},{player:'red',palaceId:'lapethos'}],
      players:{blue:player([stormCard],[],'sidon'),red:player([calm],[reverse],'lapethos')}}}};
  await withServer({rooms}, async server => {
    const {socket,initial}=await server.open('room=test&token=blue'); let state=initial;
    assert.equal(state.game.stormResponse,undefined);
    // The docked storm card does not burn itself.
    await assert.rejects(receive(socket,1000),/no update/);
    state=await send(socket,{type:'discard-voyage'});
    assert.deepEqual(state.game.stormResponse.players,['red']);
    assert.deepEqual(state.storm,initialStorm);
    state=await send(socket,{type:'pass-storm-response'});
    assert.equal(state.game.stormResponse,undefined);
    assert.deepEqual(state.storm,nextStormSite(initialStorm));
  });
});

test('a docked voyager burns a calm card automatically while others still sail', async () => {
  const sidon=palaces.find(p=>p.id==='sidon');
  const calm='/cards/voyage/006-winter-06.webp', later='/cards/voyage/009-winter-09.webp';
  const at=palace=>({x:palace.x/boardSize.width,y:palace.y/boardSize.height});
  const initialStorm={x:stormSites[0].x/boardSize.width,y:stormSites[0].y/boardSize.height};
  const player=(hand,palace)=>({voyageHand:hand,cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:false,voyageStarted:true,voyageDone:false,encounterPalace:palace});
  const rooms={test:{boardVersion:2,themeCatalogVersion:4,storm:initialStorm,pieces:{blue:at(sidon),red:{x:.5,y:.5}},
    voyages:{blue:'winter-6',red:'winter-9'},voyageInPlay:{blue:calm,red:later},
    lobby:{started:true,solo:true,seats:[{color:'blue',name:'Blue',token:'blue'},{color:'red',name:'Red',token:'red'}]},
    game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',playerOrder:['blue','red'],helens:[],roundPhase:'voyage',voyageStage:'resolve',
      voyageResolution:['blue','red'],voyageCommitted:{blue:calm,red:later},palaceArrivals:[{player:'blue',palaceId:'sidon'}],
      players:{blue:player([calm],'sidon'),red:player([later],null)}}}};
  await withServer({rooms}, async server => {
    const {socket,initial}=await server.open('room=test&token=blue'); let state=initial;
    assert.equal(state.game.activePlayer,'blue');
    state=await receive(socket,4000);
    assert.deepEqual(state.game.players.blue.voyageHand,[]);
    // The emptied hand finishes the voyage and play continues straight to the other voyager.
    assert.equal(state.game.voyageFinish,undefined); assert.equal(state.game.players.blue.voyageDone,true);
    assert.equal(state.game.activePlayer,'red'); assert.equal(state.game.phase,'voyage');
    assert.deepEqual(state.storm,initialStorm);
  });
});

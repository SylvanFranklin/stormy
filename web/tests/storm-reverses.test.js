import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, send, receive, receiveUntil } from './helpers/server.js';
import { stormSites, boardSize } from '../src/board-sites.ts';
import { nextStormSite } from '../src/storm-cycle.ts';
import { gridNodes, normalizedNode, reachableNodes } from '../src/voyage.ts';
const reverse='/cards/theme/039-storm-reverses.webp', other='/cards/theme/020-shifting-wind.webp', seaGod='/cards/theme/035-sea-god.webp', patroness='/cards/theme/036-divine-patroness.webp', card='/cards/voyage/003-winter-03.webp';
test('storm responses wait for every eligible player and reverse the next voyage movement', async () => {
  const initial={x:stormSites[0].x/boardSize.width,y:stormSites[0].y/boardSize.height};
  const players={blue:{voyageHand:[card],themeHand:[other],cargo:[],voyageSeas:[]},red:{voyageHand:[],themeHand:[reverse],cargo:[],voyageSeas:[]},green:{voyageHand:[],themeHand:[patroness],cargo:[],voyageSeas:[]}};
  const room={boardVersion:2,themeCatalogVersion:4,storm:initial,pieces:{blue:normalizedNode(gridNodes.find(n=>n.id==='0,3'))},voyages:{blue:'winter-3'},voyageInPlay:{blue:card},lobby:{started:true,seats:[{color:'blue',name:'Blue',token:'blue'},{color:'red',name:'Red',token:'red'},{color:'green',name:'Green',token:'green'}]},game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',playerOrder:['blue','red','green'],players,helens:[]}};
  const after=structuredClone(room), palace=structuredClone(room); palace.game.players.blue.encounterPalace='sidon';
  const solo=structuredClone(room), noStormCards=structuredClone(room), patronessRoom=structuredClone(room);
  patronessRoom.game.players.red.themeHand=[patroness]; patronessRoom.game.players.green.themeHand=[seaGod];
  solo.lobby.solo=true; solo.lobby.seats=[solo.lobby.seats[0]];
  noStormCards.game.players.red.themeHand=[other]; noStormCards.game.players.green.themeHand=[seaGod];
  await withServer({rooms:{test:room,after,palace,solo,noStormCards,patronessRoom}}, async server => {
    const sockets=[];
    const join=async (roomId,colors=['blue','red','green'])=>{for(const color of colors) sockets.push((await server.open(`room=${roomId}&token=${color}`)).socket);};
    const closeAll=()=>{for(const ws of sockets) ws.terminate(); sockets.length=0;};
    async function action(index,body) {const waits=sockets.map(ws=>receive(ws));sockets[index].send(JSON.stringify(body));return (await Promise.all(waits))[index];}
    await join('test');
    let state=await action(0,{type:'choose-storm-order',choice:'before'});
    assert.deepEqual(state.storm,initial); assert.deepEqual(state.game.stormResponse.players,['red','green']);
    const { interactionState } = await import('../src/interaction-state.ts');
    assert.equal(interactionState(state,'blue'), 'waiting');
    state=await action(1,{type:'play-theme',path:reverse});
    assert.deepEqual(state.game.stormResponse.playedCard,{player:'red',card:reverse,action:{type:'play-theme',path:reverse}}); assert.equal(state.game.stormReversed,undefined);
    state=await action(1,{type:'continue-storm-card'});
    assert.equal(state.game.stormReversed,true); assert.deepEqual(state.storm,initial);
    state=await action(1,{type:'pass-storm-response'}); assert.deepEqual(state.storm,initial);
    state=await action(2,{type:'pass-storm-response'});
    assert.equal(state.game.stormResponse,undefined); assert.deepEqual(state.storm,nextStormSite(initial,true));
    assert.deepEqual(nextStormSite(nextStormSite(initial,true)),initial);
    closeAll(); await join('after');
    sockets[0].send(JSON.stringify({type:'set-admin-mode',enabled:true,ignoreStorm:true}));
    state=await action(0,{type:'choose-storm-order',choice:'after'});
    assert.equal(state.game.stormResponse,undefined); assert.deepEqual(state.storm,initial);
    const destination=reachableNodes(state.pieces.blue,'winter-3').find(node=>!node.palace);
    state=await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    assert.deepEqual(state.storm,initial); assert.ok(state.game.stormResponse);
    state=await action(1,{type:'play-theme',path:reverse}); assert.equal(state.game.stormResponse.playedCard.card,reverse);
    state=await action(1,{type:'continue-storm-card'}); assert.equal(state.game.stormReversed,true);
    state=await action(1,{type:'pass-storm-response'}); assert.deepEqual(state.storm,initial);
    state=await action(2,{type:'pass-storm-response'}); assert.deepEqual(state.storm,nextStormSite(initial,true));
    closeAll(); await join('palace');
    // A docked ship burning a storm card gives storm-card holders their response.
    state=await action(0,{type:'discard-voyage'});
    assert.deepEqual(state.game.stormResponse.players,['red','green']); assert.deepEqual(state.storm,initial);
    state=await action(1,{type:'play-theme',path:reverse});
    state=await action(1,{type:'continue-storm-card'}); assert.equal(state.game.stormReversed,true);
    state=await action(1,{type:'pass-storm-response'});
    state=await action(2,{type:'pass-storm-response'});
    assert.equal(state.game.stormResponse,undefined); assert.deepEqual(state.storm,nextStormSite(initial,true));
    closeAll(); await join('solo',['blue']);
    const soloAction=body=>send(sockets[0],body);
    state=await soloAction({type:'choose-storm-order',choice:'before'});
    assert.deepEqual(state.game.stormResponse.players,['red','green']);
    assert.deepEqual(state.game.players.red.themeHand,[reverse]);
    state=await soloAction({type:'play-theme',path:reverse});
    assert.equal(state.game.stormResponse.playedCard.player,'red');
    state=await soloAction({type:'continue-storm-card'});
    assert.equal(state.game.stormReversed,true);
    state=await soloAction({type:'pass-storm-response'});
    assert.deepEqual(state.game.stormResponse.passed,['red']);
    state=await soloAction({type:'pass-storm-response'});
    assert.equal(state.game.stormResponse,undefined); assert.deepEqual(state.storm,nextStormSite(initial,true));
    closeAll(); await join('patronessRoom',['blue','red']);
    state=await action(0,{type:'choose-storm-order',choice:'before'});
    assert.deepEqual(state.game.stormResponse.players,['red']);
    state=await action(1,{type:'play-divine-patroness',path:patroness,value:1});
    assert.equal(state.game.stormResponse.playedCard.card,patroness); assert.equal(state.game.stormResponse.playedCard.player,'red');
    state=await action(1,{type:'continue-storm-card'});
    assert.ok(state.game.stormGroup); assert.equal(state.game.stormResponse,undefined);
    state=await receiveUntil(sockets[1],m=>m.game.stormResponse);
    assert.deepEqual(state.storm,nextStormSite(initial));
    state=await action(1,{type:'pass-storm-response'});
    assert.equal(state.game.stormResponse,undefined);
    assert.deepEqual(state.storm,nextStormSite(nextStormSite(initial)));
    closeAll(); await join('noStormCards',['blue']);
    state=await send(sockets[0],{type:'choose-storm-order',choice:'before'});
    assert.equal(state.game.stormResponse,undefined); assert.deepEqual(state.storm,nextStormSite(initial));
  });
});

test('storm response prompt is shown only to players who have not continued', async () => {
  const { interactionState } = await import('../src/interaction-state.ts');
  const state={game:{stormResponse:{players:['red','green'],passed:['green']}}};
  assert.equal(interactionState(state,'red'), 'storm-response');
  assert.equal(interactionState(state,'green'), 'waiting');
  assert.equal(interactionState(state,'blue'), 'waiting');
});


test('storm response actions are allowed for the responding hero while another hero sails', async () => {
  const { isStormResponseAction } = await import('../src/theme-implementation.ts');
  const game={activePlayer:'blue',stormResponse:{players:['red','green'],passed:['green']}};
  assert.equal(isStormResponseAction(game,'red',{type:'pass-storm-response'}),true);
  assert.equal(isStormResponseAction(game,'red',{type:'play-theme',path:reverse}),true);
  assert.equal(isStormResponseAction(game,'red',{type:'play-divine-patroness',path:patroness,value:2}),true);
  assert.equal(isStormResponseAction(game,'red',{type:'play-theme',path:other}),false);
  assert.equal(isStormResponseAction(game,'blue',{type:'pass-storm-response'}),false);
  assert.equal(isStormResponseAction(game,'green',{type:'pass-storm-response'}),false);
});


test('Divine Patroness pauses and restores a pending storm response while moving the storm', async () => {
  const { playDivinePatroness }=await import('../src/theme-cards.ts');
  const { stepStormGroup, finishStormGroup }=await import('../src/storm-group.ts');
  const pending={players:['red'],passed:[],actor:'blue',action:{type:'choose-storm-order',choice:'before'}};
  const room={storm:{x:stormSites[0].x/boardSize.width,y:stormSites[0].y/boardSize.height},pieces:{},decks:{theme:{draw:[],discard:[]}},game:{phase:'voyage',activePlayer:'blue',playerOrder:['blue','red'],players:{blue:{cargo:[]},red:{cargo:[],themeHand:[patroness]}},stormResponse:pending}};
  const original={...room.storm};
  assert.equal(playDivinePatroness(room,'red',patroness,2),true);
  assert.equal(room.game.stormResponse,undefined);
  assert.equal(room.game.stormGroup.pendingStormResponse,pending);
  while (room.game.stormGroup.stage !== 'complete') assert.equal(stepStormGroup(room),true);
  assert.equal(finishStormGroup(room),true);
  assert.deepEqual(room.storm,nextStormSite(nextStormSite(original)));
  assert.equal(room.game.stormResponse,pending);
  assert.deepEqual(room.game.players.red.themeHand,[]);
});

test('Divine Patroness closes the held storm response when its sweep ends the moving hero\'s voyage', async () => {
  const { finishStormGroup }=await import('../src/storm-group.ts');
  // Seed 20 of the fuzzer: red's move waited on a storm response; a Divine Patroness swept red into a palace.
  // The window came back after the voyage had ended and blocked the arrival draws, which blocked its last pass.
  const pending={players:['wine','green'],passed:['green'],actor:'red',action:{type:'move-ship',ship:'red',node:'6,5'}};
  const encounter={stage:'complete',palaceId:'libya',tokens:[]};
  const room={pieces:{},decks:{theme:{draw:[],discard:[]}},game:{phase:'voyage',roundPhase:'encounter',activePlayer:'red',playerOrder:['red','wine','green'],
    players:{red:{cargo:[],voyageHand:[],encounterPalace:'libya'},wine:{cargo:[],voyageHand:[]},green:{cargo:[],voyageHand:[]}},
    stormGroup:{players:{red:encounter},order:['red'],activePlayer:'red',stage:'complete',step:3,distance:3,themeMovement:true,pendingStormResponse:pending}}};
  assert.equal(finishStormGroup(room),true);
  assert.equal(room.game.phase,'end');
  assert.equal(room.game.stormResponse,undefined);
});

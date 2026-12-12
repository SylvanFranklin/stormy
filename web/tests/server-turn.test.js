import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, receive, send } from './helpers/server.js';
import catalog from '../cards.json' with {type:'json'};
import gifts from '../gifts.json' with {type:'json'};
import hospitality from '../src/hospitality-data.json' with {type:'json'};
import themeSchedules from '../src/theme-schedules.json' with {type:'json'};
import palaces from '../src/palaces.json' with {type:'json'};
import { shipSlots, canPlaceCargo } from '../src/ship-slots.ts';
import { gridNodes, normalizedNode, reachableNodes } from '../src/voyage.ts';

test('one-player turn flows through voyage, hospitality, cargo and next turn', async () => {
  const card='/cards/voyage/001-winter-01.webp';
  const summerCard='/cards/voyage/041-summer-09.webp';
  const origin=gridNodes.find(n=>!n.palace && reachableNodes(normalizedNode(n),'winter-1').some(d=>d.palace));
  const destination=reachableNodes(normalizedNode(origin),'winter-1').find(d=>d.palace); assert.ok(destination);
  const chief=Object.entries(hospitality).find(([,x])=>x.name==='Chief Herald')[0];
  const ordinaryGift=gifts.find(g=>g.weights.front==='light' && g.names.front!=='Rats');
  const game={turn:1,season:'winter',phase:'voyage',voyagePlay:1,activePlayer:'blue',players:{blue:{voyageHand:[card],cargo:[]}},palaceId:null,encounter:null,helens:[{id:'secret',x:0,y:0,identity:'helen'}]};
  const done={boardVersion:2,pieces:{blue:normalizedNode(destination)},voyages:{},storm:{x:0,y:0},log:['old'],boardGifts:{old:{front:'old'}},game:{...game,turn:12,phase:'complete',players:{blue:{voyageHand:[],cargo:[{id:'old'}]}}},decks:{hospitality:{draw:[],discard:[chief]}}};
  await withServer({rooms:{test:{themeCatalogVersion:4,boardVersion:2,pieces:{blue:normalizedNode(origin)},voyages:{},game,decks:{gifts:{draw:Array.from({length:40},()=>({...ordinaryGift})),discard:[]},theme:{draw:[Object.keys(themeSchedules).find(path=>themeSchedules[path].includes('oracle')),Object.keys(themeSchedules).find(path=>themeSchedules[path].includes('voyage'))],discard:[]},hospitality:{draw:[chief],discard:[Object.entries(hospitality).find(([,x])=>x.name==='Contest')[0]]},"voyage-winter":{draw:Array(16).fill(card),discard:[]},"voyage-summer":{draw:Array(16).fill(summerCard),discard:[]}}},done}},async server=>{
  let socket, peer;
  try {
    socket=server.connect('room=test');
    const initial=await receive(socket); assert.equal(initial.game.helens[0].identity,undefined);
    let snapshot=await fetch(`${server.url}/api/state?room=test`); assert.equal(snapshot.headers.get('cache-control'),'no-store'); assert.equal((await snapshot.json()).game.helens[0].identity,'helen');
    assert.equal((await fetch(`${server.url}/api/state?room=missing`)).status,404);
    const action=a=>send(socket,a);
    socket.send(JSON.stringify({type:'admin-set-phase',phase:'end'}));
    socket.send(JSON.stringify({type:'admin-draw-hand',kind:'theme'}));
    let state=await action({type:'play-voyage',path:card});assert.equal(state.game.phase,'voyage');assert.equal(state.voyages.blue,'winter-1');assert.equal(state.game.players.blue.themeHand.length,0);
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:true}));
    state=await action({type:'admin-draw-hand',kind:'theme'}); assert.equal(state.game.players.blue.themeHand.length,1);
    const playable=state.game.players.blue.themeHand[0];
    state=await action({type:'admin-draw-hand',kind:'theme'}); const wrongSchedule=state.game.players.blue.themeHand[1];
    socket.send(JSON.stringify({type:'play-theme',path:wrongSchedule}));
    socket.send(JSON.stringify({type:'play-theme',path:playable}));
    state=await action({type:'admin-move-storm',x:0,y:0}); assert.deepEqual(state.game.players.blue.themeHand,[playable,wrongSchedule]); assert.deepEqual(state.decks.theme.discard,[]); assert.ok(state.storm.x>=0 && state.storm.y>=0);
    state=await action({type:'admin-move-ship',x:normalizedNode(origin).x,y:normalizedNode(origin).y}); assert.deepEqual(state.pieces.blue,normalizedNode(origin));
    state=await action({type:'admin-set-phase',phase:'upkeep'}); assert.equal(state.game.phase,'upkeep');
    state=await action({type:'finish-upkeep'}); if (state.game.voyageStage==='inter-voyage') state=await action({type:'finish-inter-voyage'}); assert.equal(state.game.phase,'voyage');
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:false}));
    state=await action({type:'move-ship',ship:'blue',node:destination.id});assert.equal(state.game.phase,'hospitality');assert.equal(state.game.encounter,null);
    state=await action({type:'draw-arrival-themes'}); assert.equal(state.game.encounterStep,'hosting');
    state=await action({type:'choose-palace-action',choice:'hospitality'}); assert.equal(state.game.encounter.drawPending,true); assert.ok(!state.game.encounter.portPending); state=await action({type:'draw-hospitality-gifts'}); snapshot=await (await fetch(`${server.url}/api/state?room=test`)).json(); assert.equal(snapshot.game.encounter.name,'Chief Herald'); assert.equal(state.game.encounter.name,'Chief Herald');assert.equal(state.game.encounter.drawPending,false); assert.equal(state.game.encounter.portPending,true); assert.equal(state.game.players.blue.cargo.length,state.game.encounter.rank+2); assert.equal(state.game.players.blue.cargo.at(-1).name,'Chief Herald');
    const gift=state.game.players.blue.cargo[0];state=await action({type:'flip-cargo',id:gift.id,clientFlipId:1});assert.equal(state.flipAck,1);assert.equal(state.game.players.blue.cargo[0].faceUp,true);
    state=await action({type:'flip-cargo',id:'missing',clientFlipId:2});assert.equal(state.flipAck,2);assert.equal(state.game.players.blue.cargo[0].faceUp,true);
    const expert=state.game.players.blue.cargo.find(item=>item.kind==='expert');
    state=await action({type:'move-cargo',id:expert.id,slot:'gift-2',clientFlipId:3}); assert.equal(state.flipAck,3); assert.equal(state.game.players.blue.cargo.find(item=>item.id===expert.id).slot,'gift-2');
    state=await action({type:'move-cargo',id:'missing',slot:'gift-2',clientFlipId:4}); assert.equal(state.flipAck,4); assert.equal(state.game.players.blue.cargo.find(item=>item.id===expert.id).slot,'gift-2'); assert.ok(state.decks.hospitality.held.includes(chief));
    state=await action({type:'depart-port'}); assert.ok(state.game.players.blue.cargo.some(item=>item.name==='Chief Herald' && item.slot)); assert.ok(state.game.players.blue.cargo.some(item=>!item.slot)); assert.equal(state.game.encounter.portPending,false);
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:true}));
    const allied=palaces.slice(0,2);
    for (const palace of allied) state=await action({type:'admin-set-palace-status',palaceId:palace.id,status:'allied',color:'blue',enabled:true});
    state=await action({type:'admin-add-palace-gift',palaceId:allied[0].id});
    const existingId=Object.keys(state.boardGifts)[0], supply=state.decks.gifts.draw.length;
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:false}));
    state=await action({type:'finish-hospitality'});
    if (state.game.encounterStep==='oracle') state=await action({type:'finish-encounter'});
    if (state.game.phase==='end') state=await action({type:'next-turn'});
    assert.equal(state.game.encounterStep,'helen');
    if (state.game.helenOptions.canLook) { const palaceId=state.game.helenOptions.palaces[0].id; const reveal=await action({type:'reveal-helens',palaceId}); assert.equal(reveal.type,'helen-reveal'); assert.equal(reveal.reveal.palace,'helen'); state=await action({type:'finish-helen-look'}); }
    else state=await action({type:'finish-helen-and-continue'});
    assert.equal(state.game.turn,2); assert.equal(state.game.phase,'helen-year'); state=await action({type:'finish-helen-year'}); assert.equal(state.game.phase,'upkeep');
    assert.equal(state.game.players.blue.voyageHand.length,0);
    assert.equal(state.decks.gifts.draw.length,supply-allied[0].rank-allied[1].rank);
    const generatedId=state.game.upkeep.palaces[0].giftIds[0];
    state=await action({type:'flip-upkeep-gift',id:generatedId}); assert.equal(state.boardGifts[generatedId].faceUp,true);
    socket.send(JSON.stringify({type:'flip-upkeep-gift',id:existingId}));
    state=await action({type:'move-upkeep-gift',id:existingId,slot:'circulating'});
    assert.equal(state.boardGifts[existingId].faceUp,false);
    if (state.boardGifts[generatedId].weights.front !== 'light') {
      state=await action({type:'move-upkeep-gift',id:generatedId,slot:'stored'}); assert.equal(state.boardGifts[generatedId].palaceArea,'stored');
      state=await action({type:'move-upkeep-gift',id:generatedId,slot:'circulating'}); assert.equal(state.boardGifts[generatedId].palaceArea,'circulating');
    }
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:true}));
    state=await action({type:'admin-move-ship',x:allied[0].x/1829,y:allied[0].y/1225});
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:false}));
    const slot=shipSlots.find(slot=>canPlaceCargo(state.game.players.blue.cargo,state.boardGifts[generatedId],slot.id)); assert.ok(slot);
    state=await action({type:'move-upkeep-gift',id:generatedId,slot:slot.id}); assert.equal(state.boardGifts[generatedId],undefined);
    assert.ok(state.game.players.blue.cargo.some(gift=>gift.id===generatedId && gift.slot===slot.id));
    const unloadArea=state.game.players.blue.cargo.find(gift=>gift.id===generatedId).weights.front === 'light' ? 'circulating' : 'stored';
    state=await action({type:'move-upkeep-gift',id:generatedId,slot:unloadArea}); assert.equal(state.boardGifts[generatedId].palaceArea,unloadArea);
    if (unloadArea==='stored') { state=await action({type:'move-upkeep-gift',id:generatedId,slot:'circulating'}); assert.equal(state.boardGifts[generatedId].palaceArea,'circulating'); }
    const storedCount=Object.values(state.boardGifts).filter(gift=>gift.palaceArea==='stored').length;
    state=await action({type:'finish-upkeep'}); assert.equal(state.game.phase,'upkeep'); assert.equal(state.game.upkeep.cursors.blue,1);
    state=await action({type:'finish-upkeep'}); if (state.game.voyageStage==='inter-voyage') state=await action({type:'finish-inter-voyage'}); assert.equal(state.game.phase,'voyage'); assert.equal(state.game.players.blue.voyageHand.length,4);
    assert.equal(Object.keys(state.boardGifts).length,storedCount);
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:true}));
    state=await action({type:'admin-draw-hospitality'}); assert.equal(state.game.phase,'hospitality'); assert.ok(state.game.encounter?.path);
    socket.terminate(); socket=(await server.open('room=done')).socket;
    peer=(await server.open('room=done')).socket;
    const peerUpdate=receive(peer);
    state=await action({type:'restart-game'}); const peerState=await peerUpdate;
    assert.equal(state.game.turn,1); assert.equal(state.game.phase,'helen-year'); assert.equal(state.game.season,'summer');
    assert.deepEqual(peerState.game,state.game);
    state=await action({type:'finish-helen-year'});
    assert.equal(state.game.players.blue.voyageHand.length,4); assert.deepEqual(state.game.players.blue.cargo,[]);
    assert.equal(state.game.helens.length,9); assert.deepEqual(state.boardGifts,{}); assert.deepEqual(state.log,[]);
    assert.equal(state.decks.hospitality.draw.length,catalog.hospitality.length); assert.equal(state.decks.hospitality.discard.length,0);
    const afterPeerAction=receive(socket);
    // Turn 1 forbids skipping a sailable voyage card, so the peer plays one instead.
    const peerCard=state.game.players.blue.voyageHand[0];
    peer.send(JSON.stringify({type:'play-voyage',path:peerCard})); assert.equal((await afterPeerAction).voyageInPlay.blue,peerCard);
  } finally {peer?.terminate();socket?.terminate();}
  });
});

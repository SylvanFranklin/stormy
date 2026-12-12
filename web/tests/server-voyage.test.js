import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, send, receiveUntil } from './helpers/server.js';
import { boardSize, normalized, wreckSites } from '../src/board-sites.ts';
import { gridNodes, normalizedNode, reachableNodes, nearestGridNode } from '../src/voyage.ts';
import { canReplaceCargo, isRats, shipSlots } from '../src/ship-slots.ts';

test('room server accepts a bent destination highlighted by the client', async () => {
  const origin = gridNodes.find(node => node.id === '12,12');
  const destination = gridNodes.find(node => node.id === '14,13');
  assert.ok(reachableNodes(normalizedNode(origin), 'winter-12').some(node => node.id === destination.id));
  const coastal=gridNodes.find(node=>node.id==='18,7'), card='/cards/voyage/001-winter-01.webp';
  const coastalRooms=Object.fromEntries(['19,7','18,8','19,4','18,11'].map(id=>[id.replace(',','_'),{boardVersion:2,pieces:{blue:normalizedNode(coastal)},voyages:{blue:'winter-1'},voyageInPlay:{blue:card},game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',players:{blue:{voyageHand:[card],cargo:[]}},helens:[]}}]));
  const stormCard='/cards/voyage/003-winter-03.webp', stormOrigin=gridNodes.find(node=>node.id==='0,3');
  const stormRooms=Object.fromEntries(['before','after','combined-before','combined-after'].map(choice=>[`storm-${choice}`,{boardVersion:2,pieces:{blue:normalizedNode(stormOrigin)},voyages:{blue:'winter-3'},voyageInPlay:{blue:stormCard},game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',players:{blue:{voyageHand:[stormCard],cargo:[]}},helens:[]}}]));
  const rooms={...coastalRooms,...stormRooms,wreck:{boardVersion:2,pieces:{blue:normalized(wreckSites['lykion-pelagos'])},voyages:{blue:'winter-1'},voyageInPlay:{blue:card},game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',players:{blue:{voyageHand:[card],cargo:[]}},helens:[]}},test: {boardVersion: 2, pieces: {blue: normalizedNode(origin)}, voyages: {blue: 'winter-12'}, game: {turn: 1, season: 'winter', phase: 'voyage', activePlayer: 'blue', players: {blue: {voyageHand: [], cargo: []}}, helens: []}}};
  await withServer({rooms}, async server => {
    let socket;
    const conn = async query => { socket?.terminate(); const opened = await server.open(query); socket = opened.socket; return opened.initial; };
    await conn('room=test');
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:true,ignoreStorm:true}));
    const bentMove = receiveUntil(socket, room => room.pieces.blue.x === destination.x / boardSize.width && room.pieces.blue.y === destination.y / boardSize.height, 3000, 'Server did not accept bent move');
    socket.send(JSON.stringify({type: 'move-ship', ship: 'blue', node: destination.id}));
    { const room = await bentMove; assert.equal(room.game.palaceId, 'pelusium'); assert.equal(room.game.phase, 'hospitality'); }
    await conn('room=wreck');
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:true,ignoreStorm:true}));
    const wreckMove=await send(socket,{type:'move-ship',ship:'blue',node:'7,1'});
    assert.deepEqual(wreckMove.pieces.blue,normalizedNode(gridNodes.find(node=>node.id==='7,1')));
    for (const [node, palace] of [['19,7','sidon'],['18,8','tyre'],['19,4','ugarit'],['18,11','ashdod']]) {
      await conn(`room=${node.replace(',','_')}`);
      socket.send(JSON.stringify({type:'set-admin-mode',enabled:true,ignoreStorm:true}));
      const result=await send(socket,{type:'move-ship',ship:'blue',node});
      assert.equal(result.game.palaceId,palace); assert.equal(result.game.phase,'hospitality');
      assert.equal(result.game.encounterStep,'arrival'); assert.equal(result.game.players.blue.themeHand.length,0);
      const drawn=await send(socket,{type:'draw-arrival-themes'});
      assert.equal(drawn.game.encounterStep,'hosting');
      assert.equal(drawn.game.players.blue.lastThemeDraw.requested,drawn.game.players.blue.voyageSeas.length);
      assert.equal(drawn.game.players.blue.themeHand.length,drawn.game.players.blue.lastThemeDraw.drawn); assert.ok(drawn.game.players.blue.themeHand.length>0);
    }
    for (const choice of ['before','after']) {
      const initial=await conn(`room=storm-${choice}`);
      const target=reachableNodes(initial.pieces.blue,initial.voyages.blue).find(node=>!node.palace);
      assert.ok(target);
      socket.send(JSON.stringify({type:'set-admin-mode',enabled:true,ignoreStorm:true}));
      const chosen=await send(socket,{type:'choose-storm-order',choice});
      assert.equal(chosen.game.players.blue.stormChoice,choice);
      assert.deepEqual(chosen.pieces.blue,initial.pieces.blue);
      if (choice==='before') assert.notDeepEqual(chosen.storm,initial.storm);
      else assert.deepEqual(chosen.storm,initial.storm);
      const moved=await send(socket,{type:'move-ship',ship:'blue',node:target.id});
      assert.deepEqual(moved.pieces.blue,normalizedNode(target));
      assert.equal(moved.game.players.blue.stormChoice,undefined);
      if (choice==='after') assert.notDeepEqual(moved.storm,initial.storm);
      else assert.deepEqual(moved.storm,chosen.storm);
    }
    for (const choice of ['before','after']) {
      const initial=await conn(`room=storm-combined-${choice}`);
      const target=reachableNodes(initial.pieces.blue,initial.voyages.blue).find(node=>!node.palace);
      socket.send(JSON.stringify({type:'set-admin-mode',enabled:true,ignoreStorm:true}));
      const moved=await send(socket,{type:'choose-storm-order',choice,node:target.id});
      assert.deepEqual(moved.pieces.blue,normalizedNode(target));
      assert.notDeepEqual(moved.storm,initial.storm);
    }
    // A newly created game starts its sole active ship in the departure box.
    socket.terminate();
    const response = await fetch(`${server.url}/room`, {method:'POST'});
    const {id} = await response.json();
    const joined = await (await fetch(`${server.url}/join`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({room:id,name:'Captain'})})).json();
    ({socket} = await server.open(`room=${id}&token=${joined.token}`));
    const welcome = await send(socket,{type:'start-game'});
    assert.equal(welcome.game.phase,'welcome'); assert.deepEqual(welcome.pieces,{});
    await send(socket,{type:'configure-game',configuration:{trade:true,voyage:true,encounter:true,helen:true,themes:true,trial:false,simpleVoyage:false}});
    const setup=await send(socket,{type:'begin-game'});
    assert.equal(setup.game.phase,'paris');
    let paris=await send(socket,{type:'play-starting-master-shipwork'});
    // Paris's random starting cargo can include Rats, which must be stowed before Continue.
    for (const rats of paris.game.players.yellow.cargo.filter(gift=>isRats(gift) && !gift.slot)) {
      const slot=shipSlots.find(slot=>canReplaceCargo(paris.game.players.yellow.cargo,rats,slot.id));
      if (slot) paris=await send(socket,{type:'move-cargo',id:rats.id,slot:slot.id});
    }
    let initial=await send(socket,{type:'finish-starting-cargo'});
    assert.equal(initial.game.phase,'helen-year');
    initial=await send(socket,{type:'finish-helen-year'});
    assert.deepEqual(Object.keys(initial.pieces), ['yellow']);
    assert.equal(nearestGridNode(initial.pieces.yellow).id, '0,3');
    const path = initial.game.players.yellow.voyageHand[0];
    const alternate = initial.game.players.yellow.voyageHand[1];
    const preview = await send(socket,{type:'play-voyage',path:alternate});
    assert.equal(preview.game.voyageStage,'select');
    assert.equal(preview.voyageInPlay.yellow,alternate);
    assert.equal(preview.game.voyageCommitted?.yellow,undefined);
    assert.equal(preview.game.players.yellow.voyageHand.length,4);
    const played = await send(socket,{type:'play-voyage', path});
    assert.ok(reachableNodes(played.pieces.yellow, played.voyages.yellow).length);
    let passed=played;
    for (let i=0;i<4;i++) {
      passed=await send(socket,{type:'commit-voyage'});
      assert.equal(passed.game.voyageStage,'resolve');
      passed=await send(socket,{type:'discard-voyage'});
    }
    assert.equal(passed.game.voyageFinish,undefined);
    assert.equal(passed.game.phase,'end'); assert.equal(passed.game.players.yellow.themeHand.length,1);
    assert.equal(passed.game.players.yellow.voyageThemePending,true);
    passed=await send(socket,{type:'draw-arrival-themes'});
    assert.equal(passed.game.players.yellow.themeHand.length,2);
  });
});

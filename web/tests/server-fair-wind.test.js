import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, receive, send } from './helpers/server.js';
import { boardSize, stormSites } from '../src/board-sites.ts';
import { reachableNodes, normalizedNode } from '../src/voyage.ts';

test('Fair Wind resolves its voyage without queueing before other players', async () => {
  const card='/cards/theme/022-fair-wind-and-smooth-seas.webp', voyage='/cards/voyage/003-winter-03.webp';
  const storm={x:stormSites[0].x/boardSize.width,y:stormSites[0].y/boardSize.height};
  const player=hand=>({voyageHand:[],themeHand:hand,cargo:[],voyageSeas:[],voyageThemePending:true});
  const game={turn:2,season:'winter',phase:'pre-voyage',activePlayer:'blue',playerOrder:['red','blue'],roundPhase:'voyage',voyageStage:'select',voyageCommitted:{},voyageResolution:[],preVoyageQueue:['blue'],preVoyageFirst:'red',players:{blue:player([card]),red:player([])},helens:[]};
  await withServer({rooms:{test:{boardVersion:2,themeCatalogVersion:4,lobby:{started:true,solo:false,seats:[{color:'red',name:'Red',token:'red-token'},{color:'blue',name:'Blue',token:'blue-token'}]},pieces:{},storm,game,decks:{theme:{draw:[],discard:[]},'voyage-winter':{draw:Array(8).fill(voyage),discard:[]}}}}},async server=>{
  let socket, redSocket;
    socket=(await server.open('room=test&token=blue-token')).socket;
    const action=body=>send(socket,body);
    let state=await action({type:'play-theme',path:card}); assert.equal(state.game.players.blue.fairWind,true);
    assert.equal(state.game.voyageStage,'fair-wind'); assert.equal(state.game.activePlayer,'blue'); assert.equal(state.game.players.red.voyageHand.length,0);
    const target=reachableNodes(state.pieces.blue,state.voyages.blue).find(node=>!node.palace); assert.ok(target);
    for(let i=0;i<4;i++) {
      state=await action(i===0 ? {type:'move-ship',ship:'blue',node:target.id} : {type:'discard-voyage'});
      if(i===0) assert.deepEqual(state.pieces.blue,normalizedNode(target)); assert.deepEqual(state.storm,storm);
      if(i<3) {assert.equal(state.game.activePlayer,'blue'); assert.equal(state.game.voyageStage,'fair-wind');}
    }
    assert.equal(state.game.players.blue.voyageFinishPending,undefined);
    assert.equal(state.game.activePlayer,'red'); assert.equal(state.game.voyageStage,'select'); assert.equal((await (await fetch(`${server.url}/api/state?room=test`, {headers:{Authorization:'Bearer blue-token'}})).json()).game.players.red.voyageHand.length,4);
    assert.equal(state.game.players.blue.voyageDone,true);
    assert.equal(state.game.players.blue.voyageThemePending,true); assert.equal(state.game.activePlayer,'red'); assert.equal(state.game.voyageStage,'select');
    redSocket=(await server.open('room=test&token=red-token')).socket;
    socket.send(JSON.stringify({type:'draw-arrival-themes'}));
    const queued=receive(socket,3000,'No update after red queues'); redSocket.send(JSON.stringify({type:'commit-voyage'})); state=await queued;
    assert.equal(state.game.players.blue.voyageThemePending,true); assert.equal(state.game.voyageStage,'resolve');
  });
});

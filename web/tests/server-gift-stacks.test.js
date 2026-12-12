import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { withServer, send, waitFor } from './helpers/server.js';
import catalog from '../gifts.json' with {type:'json'};
import { giftCount, giftFame } from '../src/gift-stacks.ts';

for (const solo of [false,true]) test(`wire cargo actions persist physical gifts${solo ? ' for the solo active player' : ''}`, async () => {
  const source=catalog.find(g=>g.stacking.front?.key==='ostrich-egg');
  const seed={boardVersion:2,pieces:{blue:{x:0,y:0}},log:[],voyages:{},voyageInPlay:{},storm:{x:0,y:0},
    decks:{gifts:{draw:[],discard:[]}},
    game:{turn:1,season:'winter',phase:'hospitality',activePlayer:'blue',helens:[],
      players:{blue:{cargo:[{...source,id:'a',faceUp:true,slot:'gift-3'},{...source,id:'b',faceUp:true,slot:null}],voyageHand:[],themeHand:[]}},
      encounterStep:'hosting',encounter:{portPending:true,drawnGiftIds:['b']}}};
  if (solo) seed.lobby={started:true,solo:true,seats:[{color:'red',name:'Host',token:'host'},{color:'blue',name:'Blue',token:'blue'}]};
  await withServer({rooms:{stacking:seed}}, async server => {
    const query=`room=stacking${solo ? '&token=host' : ''}`;
    let {socket}=await server.open(query);
    const action=message=>send(socket,message);
    let state=await action({type:'stack-gifts',id:'b',targetId:'a'});
    assert.equal(state.game.players.blue.cargo.length,1);
    assert.equal(giftCount(state.game.players.blue.cargo[0]),2);
    assert.equal(giftFame(state.game.players.blue.cargo[0]),5);
    assert.equal(state.game.players.blue.cargo[0].fame.front,5);
    socket.send(JSON.stringify({type:'flip-cargo',id:'a'})); // A whole stack cannot flip.
    state=await action({type:'move-cargo',id:'a',slot:null});
    assert.equal(state.game.players.blue.cargo[0].faceUp,true);
    state=await action({type:'split-gift',id:'a'});
    assert.deepEqual(state.game.players.blue.cargo.map(g=>g.id).sort(),['a','b']);
    socket.send(JSON.stringify({type:'flip-cargo',id:'a'})); // The old component cannot flip.
    state=await action({type:'flip-cargo',id:'b'});
    assert.equal(state.game.players.blue.cargo.find(g=>g.id==='a').faceUp,true);
    assert.equal(state.game.players.blue.cargo.find(g=>g.id==='b').faceUp,false);
    // Socket updates can arrive before the asynchronous atomic save finishes.
    await waitFor(async()=>isDeepStrictEqual(JSON.parse(await readFile(join(server.statePath, 'stacking.json'),'utf8')).game.players.blue.cargo,state.game.players.blue.cargo),{label:'state was not saved'});
    socket.terminate();
    const reopened=await server.open(query); socket=reopened.socket;
    assert.deepEqual(reopened.initial.game.players.blue.cargo,state.game.players.blue.cargo);
    await action({type:'flip-cargo',id:'b'});
    state=await action({type:'auto-merge-gifts'});
    assert.equal(state.game.players.blue.cargo.length,1);
    assert.equal(giftCount(state.game.players.blue.cargo[0]),2);
    assert.equal(state.game.players.blue.cargo[0].slot,null);
    state=await action({type:'transfer-cargo',direction:'take'});
    assert.ok(state.game.players.blue.cargo[0].slot);
    assert.equal(giftCount(state.game.players.blue.cargo[0]),2);
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { withServer, receive } from './helpers/server.js';

test('only the host can toggle the shared standings, including after completion', async () => {
  const player={themeHand:[],voyageHand:[],voyageSeas:[],voyageThemePending:false,cargo:[]};
  await withServer({rooms:{test:{boardVersion:2,pieces:{},lobby:{started:true,seats:[{color:'blue',name:'Host',token:'host'},{color:'red',name:'Guest',token:'guest'}]},game:{turn:12,season:'spring',phase:'complete',activePlayer:'red',playerOrder:['blue','red'],players:{blue:player,red:player},helens:[]}}}},async server=>{
  const sockets=[];
    for (const token of ['host','guest']) { const {socket,initial}=await server.open(`room=test&token=${token}`); sockets.push(socket); assert.equal(initial.game.endScreenVisible,undefined); }
    sockets[1].send(JSON.stringify({type:'toggle-end-screen'}));
    await new Promise(resolve=>setTimeout(resolve,100));
    let updates=Promise.all(sockets.map(ws=>receive(ws))); sockets[0].send(JSON.stringify({type:'toggle-end-screen'}));
    let states=await updates; assert.ok(states.every(state=>state.game.endScreenVisible===false));
    updates=Promise.all(sockets.map(ws=>receive(ws))); sockets[0].send(JSON.stringify({type:'toggle-end-screen'}));
    states=await updates; assert.ok(states.every(state=>state.game.endScreenVisible===true));
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, receive } from './helpers/server.js';
import gifts from '../gifts.json' with {type:'json'};
import palaces from '../src/palaces.json' with {type:'json'};
import { boardSize } from '../src/board-sites.ts';

for (const solo of [false,true]) test(`only the allied hero generates a palace's gifts${solo ? ' in solo play' : ' in multiplayer'}`, async () => {
  const [first,second]=palaces, gift=gifts.find(g=>g.weights.front==='medium' && g.weights.back==='medium');
  const position={x:first.x/boardSize.width,y:first.y/boardSize.height};
  const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:false});
  const lobby={started:true,solo,seats:[{color:'blue',name:'Blue',token:'blue'},{color:'red',name:'Red',token:'red'}]};
  const room={boardVersion:2,lobby,pieces:{blue:position,red:{x:0,y:0}},boardGifts:{a:{...gift,...position,faceUp:true,palaceArea:'circulating'}},game:{turn:1,season:'winter',phase:'upkeep',activePlayer:'blue',playerOrder:['blue','red'],alliances:{[first.id]:['red'],[second.id]:['blue']},upkeep:{stage:'generate',cursors:{},ready:[],palaces:[{palaceId:first.id,giftIds:['a']},{palaceId:second.id,giftIds:[]}]},players:{blue:player(),red:player()},helens:[]}};
  await withServer({rooms:{test:room}},async server=>{
    const sockets=[];
    for (const token of solo ? ['blue'] : ['blue','red']) sockets.push((await server.open(`room=test&token=${token}`,4000)).socket);
    async function action(index,body) {const updates=Promise.all(sockets.map(ws=>receive(ws,4000)));sockets[index].send(JSON.stringify(body));return (await updates)[index];}
    let state;
    // Solo play follows heroes in turn order: blue generates first, then red.
    if (solo) { state=await action(0,{type:'finish-upkeep'}); assert.deepEqual(state.game.upkeep.ready,['blue']); }
    else {
      // Blue cannot touch red's palace, but both heroes generate at the same time.
      sockets[0].send(JSON.stringify({type:'move-upkeep-gift',id:'a',slot:'stored'}));
      sockets[0].send(JSON.stringify({type:'flip-upkeep-gift',id:'a'}));
    }
    const owner=solo ? 0 : 1;
    state=await action(owner,{type:'move-upkeep-gift',id:'a',slot:'stored'});
    assert.equal(state.boardGifts.a.palaceArea,'stored'); assert.equal(state.boardGifts.a.faceUp,true); assert.equal(state.game.activePlayer,'blue');
    state=await action(owner,{type:'finish-upkeep'});
    if (!solo) { assert.deepEqual(state.game.upkeep.ready,['red']); state=await action(0,{type:'finish-upkeep'}); }
    assert.notEqual(state.game.phase,'upkeep');
  });
});

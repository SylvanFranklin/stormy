import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, receive } from './helpers/server.js';
import gifts from '../gifts.json' with {type:'json'};
import palaces from '../src/palaces.json' with {type:'json'};
import { gridNodes } from '../src/voyage.ts';
import { boardSize } from '../src/board-sites.ts';

test('paid repair is shared with other players and keeps gifts aboard', async () => {
  const palace=palaces.find(p=>p.id==='enkomi'), node=gridNodes.find(n=>n.id===palace.node);
  const metal={...gifts.find(g=>g.names.front==='Tin Ingot'),id:'tin',faceUp:true,slot:'gift-3'};
  const damage={id:'damage',kind:'damage',slot:'gift-4',weights:{front:'heavy',back:'heavy'}};
  const player=cargo=>({cargo,voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:false});
  const game={turn:1,season:'winter',phase:'end',roundPhase:'encounter',activePlayer:'blue',playerOrder:['blue','red'],players:{blue:player([metal,{...metal,id:'tin-2',slot:'gift-2'},damage,{...damage,id:'damage-2',slot:'gift-5'}]),red:player([])},helens:[]};
  const lobby={started:true,seats:[{color:'blue',name:'Blue',token:'blue'},{color:'red',name:'Red',token:'red'}]};
  const rooms={test:{boardVersion:2,pieces:{blue:{x:node.x/boardSize.width,y:node.y/boardSize.height},red:{x:0,y:0}},voyages:{},voyageInPlay:{},game,lobby}};
  await withServer({rooms},async server=>{
    const actor=(await server.open('room=test&token=blue')).socket, peer=(await server.open('room=test&token=red')).socket;
    const update=async (ws,body)=>{const a=receive(actor,3000,'No update'),b=receive(peer,3000,'No update');ws.send(JSON.stringify(body));return Promise.all([a,b]);};
    assert.equal((await update(actor,{type:'draw-repair-delay'}))[1].game.repairDelayPending,true);
    const [own,other]=await update(actor,{type:'repair-ship',damageId:'damage-2'});
    for (const state of [own,other]) {
      assert.equal(state.game.phase,'end');
      assert.equal(state.game.repairComplete,true);
      assert.equal(state.game.repairDamageRemoved,1);
      assert.deepEqual(state.game.players.blue.cargo.filter(g=>g.kind==='damage').map(g=>g.id),['damage']);
      assert.equal(state.game.players.blue.cargo.filter(g=>g.id.startsWith('tin')).length,2);
    }
    let [,updated]=await update(actor,{type:'draw-repair-delay'});
    assert.equal(updated.game.repairDelayPending,true);
    assert.equal(updated.game.players.blue.nextVoyageDelays,2);
    [,updated]=await update(actor,{type:'repair-ship',damageId:'damage'});
    assert.equal(updated.game.repairComplete,true);
    assert.equal(updated.game.repairDelayPending,undefined);
    assert.equal(updated.game.players.blue.cargo.some(g=>g.kind==='damage'),false);

  });
});

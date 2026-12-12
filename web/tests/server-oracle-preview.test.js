import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, send, receive } from './helpers/server.js';
import gifts from '../gifts.json' with {type:'json'};

test('oracle payment previews are shared, validated, and cleared on leaving the oracle', async () => {
  const gift={...gifts.find(item=>item.stacking.front?.key==='vessel-tall'),id:'gift-a',faceUp:true,slot:'gift-3'};
  const player=cargo=>({cargo,voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:false});
  const game={turn:1,season:'winter',phase:'hospitality',encounterStep:'oracle',roundPhase:'encounter',activePlayer:'blue',playerOrder:['blue','red'],players:{blue:player([gift]),red:player([])},helens:[]};
  const lobby={started:true,seats:[{color:'blue',name:'Blue',token:'blue'},{color:'red',name:'Red',token:'red'}]};
  await withServer({rooms:{test:{boardVersion:2,pieces:{blue:{x:0,y:0},red:{x:0,y:0}},voyages:{},voyageInPlay:{},game,lobby}}}, async server => {
    const open=async token=>(await server.open(`room=test&token=${token}`)).socket;
    const actor=await open('blue'), peer=await open('red');
    const update=async (ws,body)=>{const a=receive(actor),b=receive(peer);ws.send(JSON.stringify(body));return Promise.all([a,b]);};
    peer.send(JSON.stringify({type:'preview-oracle-payment',giftIds:['gift-a']}));
    actor.send(JSON.stringify({type:'preview-oracle-payment',giftIds:['invalid']}));
    let [own,other]=await update(actor,{type:'preview-oracle-payment',giftIds:['gift-a']});
    assert.deepEqual(own.game.oraclePaymentPreview,['gift-a']); assert.deepEqual(other.game.oraclePaymentPreview,['gift-a']);
    assert.equal(other.game.players.blue.cargo[0].id,'gift-a');
    [,other]=await update(actor,{type:'preview-oracle-payment',giftIds:[]}); assert.deepEqual(other.game.oraclePaymentPreview,[]);
    [,other]=await update(actor,{type:'finish-encounter'}); assert.equal(other.game.oraclePaymentPreview,undefined);
  });
});

test('buying an oracle theme card automatically opens repair at the voyage position', async () => {
  const {default:palaces}=await import('../src/palaces.json',{with:{type:'json'}});
  const {gridNodes}=await import('../src/voyage.ts');
  const {boardSize}=await import('../src/board-sites.ts');
  const {canRepairAtPalace}=await import('../src/palace-gifts.ts');
  const palace=palaces.find(p=>p.id==='enkomi'), node=gridNodes.find(n=>n.id===palace.node);
  const metal={...gifts.find(g=>g.names.front==='Tin Ingot'),id:'tin',faceUp:true,slot:'gift-3'};
  const oracleGift={...gifts.find(g=>g.themeFame.front===3 && g.names.front!=='Rats'),id:'oracle-gift',faceUp:true,slot:'gift-2'};
  const damage={id:'damage',kind:'damage',slot:'gift-4',weights:{front:'heavy',back:'heavy'}};
  const player={cargo:[metal,oracleGift,damage],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:false,encounterPalace:palace.id};
  const game={turn:1,season:'winter',phase:'hospitality',encounterStep:'oracle',roundPhase:'encounter',palaceId:palace.id,activePlayer:'yellow',playerOrder:['yellow'],players:{yellow:player},helens:[]};
  const lobby={started:true,seats:[{color:'yellow',name:'Paris',token:'yellow'}]};
  await withServer({rooms:{test:{boardVersion:2,pieces:{yellow:{x:node.x/boardSize.width,y:node.y/boardSize.height}},voyages:{},voyageInPlay:{},game,lobby}}}, async server => {
    const {socket:ws}=await server.open('room=test&token=yellow');
    let state=await send(ws,{type:'choose-oracle',choice:'theme',giftIds:['oracle-gift']});
    assert.equal(state.game.phase,'end'); assert.equal(state.game.activePlayer,'yellow'); assert.equal(state.game.players.yellow.themeHand.length,1);
    assert.equal(canRepairAtPalace(state,palace,'yellow'),true);
    assert.equal(state.game.players.yellow.cargo.find(g=>g.id==='tin')?.slot,'gift-3');
    assert.equal(state.game.players.yellow.cargo.some(g=>g.kind==='damage'),true);
    state=await send(ws,{type:'draw-repair-delay'});
    assert.equal(state.game.repairDelayPending,true);
    state=await send(ws,{type:'repair-ship',damageId:'damage'});
    assert.equal(state.game.repairComplete,true); assert.equal(state.game.players.yellow.cargo.some(g=>g.kind==='damage'),false);
    state=await send(ws,{type:'next-turn'});
    assert.equal(state.game.turn,2);
  });
});

test('solo five-player oracle waits for Odysseus to continue through repair, including after reconnect', async () => {
  const {default:palaces}=await import('../src/palaces.json',{with:{type:'json'}});
  const {gridNodes}=await import('../src/voyage.ts');
  const {boardSize}=await import('../src/board-sites.ts');
  const {canRepairAtPalace}=await import('../src/palace-gifts.ts');
  const palace=palaces.find(p=>p.id==='enkomi'), node=gridNodes.find(n=>n.id===palace.node);
  const colors=['blue','red','green','purple','yellow'];
  const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:false});
  const players=Object.fromEntries(colors.map(color=>[color,player()]));
  players.blue.cargo=[{id:'damage',kind:'damage',slot:'gift-4',weights:{front:'heavy',back:'heavy'}}];
  const game={turn:1,season:'winter',phase:'hospitality',encounterStep:'oracle',roundPhase:'encounter',palaceId:palace.id,activePlayer:'blue',playerOrder:colors,players,helens:[]};
  const lobby={started:true,solo:true,seats:[{color:'blue',name:'Host',token:'host'}]};
  await withServer({rooms:{test:{boardVersion:2,pieces:{blue:{x:node.x/boardSize.width,y:node.y/boardSize.height}},voyages:{},voyageInPlay:{},game,lobby}}}, async server => {
    let {socket:ws}=await server.open('room=test&token=host');
    let state=await send(ws,{type:'finish-encounter'});
    assert.equal(state.game.phase,'end'); assert.equal(state.game.activePlayer,'blue'); assert.equal(canRepairAtPalace(state,palace,'blue'),true);
    ws.terminate(); ({socket:ws,initial:state}=await server.open('room=test&token=host'));
    assert.equal(state.game.phase,'end'); assert.equal(state.game.activePlayer,'blue');
    state=await send(ws,{type:'draw-repair-delay'});
    assert.equal(state.game.repairDelayPending,true);
    state=await send(ws,{type:'repair-ship',damageId:'damage'});
    assert.equal(state.game.repairComplete,true);
    state=await send(ws,{type:'next-turn'});
    assert.equal(state.game.activePlayer,'red');
  });
});

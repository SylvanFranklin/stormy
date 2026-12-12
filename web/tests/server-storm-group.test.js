import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, receive, send, waitFor } from './helpers/server.js';
import { gridNodes } from '../src/voyage.ts';
import { shipWater } from '../src/storm-resolution.ts';
import { boardSize, stormSites } from '../src/board-sites.ts';
const pos=p=>({x:p.x/boardSize.width,y:p.y/boardSize.height});
test('two connections independently finish loading and see the shared sweep',async()=>{
 const storm=pos(stormSites.find(p=>p.x===452)), node=gridNodes.find(n=>shipWater(pos(n))?.sea==='lykion-pelagos'), water=shipWater(pos(node));
 const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:true,voyageStarted:true,voyageDone:false});
 const encounter=tokens=>({stage:'ready',sea:water.sea,water,modifier:null,roll:{dice:[1,2],difference:1,modifiers:[],total:1},tokens});
 const players={blue:encounter(['swept']),red:encounter(['swept','swept'])};
 const rooms={test:{boardVersion:2,storm,pieces:{blue:pos(node),red:pos(node)},lobby:{started:true,seats:[{color:'blue',name:'Blue',token:'b'},{color:'red',name:'Red',token:'r'}]},game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',roundPhase:'voyage',voyageStage:'resolve',voyageResolution:['blue','red'],voyageCommitted:{},playerOrder:['blue','red'],players:{blue:player(),red:player()},helens:[],stormEncounter:players.blue,stormGroup:{players,order:['blue','red'],activePlayer:'blue',stage:'preparing',step:0}}}};
 await withServer({rooms},async server=>{
  const sockets=[]; for(const token of ['b','r']) sockets.push((await server.open(`room=test&token=${token}`)).socket);
  const [blue,red]=sockets; const both=()=>sockets.map(s=>receive(s,4000));
  let [b,r]=both(); blue.send(JSON.stringify({type:'finish-storm'}));
  assert.equal((await b).game.stormEncounter.stage,'waiting'); assert.equal((await r).game.stormEncounter.stage,'ready');
  [b,r]=both(); red.send(JSON.stringify({type:'finish-storm'}));
  assert.equal((await b).game.stormGroup.stage,'sweeping'); assert.equal((await r).game.stormGroup.stage,'sweeping');
  const [bs,rs]=await Promise.all(both());
  assert.deepEqual(bs.storm,rs.storm); assert.deepEqual(bs.pieces.blue,bs.storm); assert.deepEqual(bs.pieces.red,bs.storm);
  const [choiceBlue,choiceRed]=await Promise.all(both());
  assert.equal(choiceBlue.game.stormGroup.stage,'choosing'); assert.equal(choiceBlue.game.stormEncounter.stage,'sweep-choice'); assert.equal(choiceRed.game.stormEncounter.stage,'waiting');
  [b,r]=both(); blue.send(JSON.stringify({type:'choose-sea-god-palace',palaceId:'libya'}));
  const [chosen]=await Promise.all([b,r]); assert.equal(chosen.game.stormGroup.players.blue.stage,'dropped'); assert.equal(chosen.game.stormGroup.players.blue.palaceId,'libya');
 });
});

test('solo mode can prepare each affected ship and completes one shared sweep',async()=>{
 const storm=pos(stormSites.find(p=>p.x===452)), node=gridNodes.find(n=>shipWater(pos(n))?.sea==='lykion-pelagos'), water=shipWater(pos(node));
 const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:true,voyageStarted:true,voyageDone:false});
 const encounter=tokens=>({stage:'ready',sea:water.sea,water,modifier:null,roll:{dice:[1,2],difference:1,modifiers:[],total:1},tokens});
 const encounters={blue:encounter(['swept']),red:encounter(['swept','swept'])};
 const rooms={test:{boardVersion:2,storm,pieces:{blue:pos(node),red:pos(node)},lobby:{started:true,solo:true,seats:[{color:'blue',name:'Host',token:'b'},{color:'red',name:'Second',token:'r'}]},game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',roundPhase:'voyage',voyageStage:'resolve',voyageResolution:['blue','red'],voyageCommitted:{},playerOrder:['blue','red'],players:{blue:player(),red:player()},helens:[],stormEncounter:encounters.blue,stormGroup:{players:encounters,order:['blue','red'],activePlayer:'blue',stage:'preparing',step:0}}}};
 await withServer({rooms},async server=>{
  const {socket,initial}=await server.open('room=test&token=b'); let state=initial; assert.equal(state.game.activePlayer,'blue');
  state=await send(socket,{type:'finish-storm'}); assert.equal(state.game.activePlayer,'red'); assert.equal(state.game.stormEncounter.stage,'ready');
  state=await send(socket,{type:'finish-storm'}); assert.equal(state.game.stormGroup.stage,'sweeping');
  state=await receive(socket,4000); assert.deepEqual(state.pieces.blue,state.storm); assert.deepEqual(state.pieces.red,state.storm);
 });
});

test('a moving sweep pauses for a newly hit player and broadcasts the same stop to everyone',async()=>{
 const storm=pos(stormSites.find(p=>p.x===452)), water=shipWater(pos(gridNodes.find(n=>shipWater(pos(n))?.sea==='lykion-pelagos')));
 const otherNode=gridNodes.find(n=>shipWater(pos(n))?.sea==='libykon-pelagos' && !shipWater(pos(n),'lykion-pelagos'));
 const player=()=>({cargo:[],voyageHand:[],themeHand:[],voyageSeas:[],voyageThemePending:true,voyageStarted:true,voyageDone:false});
 const encounter=()=>({stage:'waiting',sea:water.sea,water,modifier:null,roll:{dice:[1,3],difference:2,modifiers:[],total:2},tokens:['swept','swept']});
 const encounters={blue:encounter(),red:encounter()};
 const rooms={test:{boardVersion:2,storm,pieces:{blue:storm,red:storm,green:pos(otherNode)},lobby:{started:true,seats:[{color:'blue',name:'Blue',token:'b'},{color:'red',name:'Red',token:'r'},{color:'green',name:'Green',token:'g'}]},game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',roundPhase:'voyage',voyageStage:'resolve',voyageResolution:['blue','red','green'],voyageCommitted:{},playerOrder:['blue','red','green'],players:{blue:player(),red:player(),green:player()},helens:[],stormEncounter:encounters.blue,stormGroup:{players:encounters,order:['blue','red'],activePlayer:'blue',stage:'sweeping',step:0,distance:2}}}};
 await withServer({rooms},async server=>{
  const sockets=[]; for(const token of ['b','r','g']) sockets.push((await server.open(`room=test&token=${token}`)).socket);
  const both=()=>sockets.map(s=>receive(s,4000));
  const [blue,red,green]=await Promise.all(both());
  assert.equal(blue.game.stormGroup.stage,'preparing'); assert.equal(red.game.stormGroup.stage,'preparing');
  assert.equal(green.game.stormEncounter.stage,'roll'); assert.equal(green.game.activePlayer,'green');
  assert.deepEqual(blue.storm,green.storm); assert.equal(green.game.stormGroup.players.green.sweepStart,1);
  const snapshot=await waitFor(async()=>{const s=await (await fetch(`${server.url}/api/state?room=test`, {headers:{Authorization:'Bearer b'}})).json(); return s.game.stormGroup.step>=1&&s;},{label:'sweep did not advance'});
  assert.equal(snapshot.game.stormGroup.step,1); assert.deepEqual(snapshot.storm,green.storm);
  const result=Promise.all(both()); sockets[2].send(JSON.stringify({type:'roll-storm'}));
  const states=await result; assert.equal(states[2].game.stormEncounter.stage,'result'); assert.equal(states[0].game.stormGroup.stage,'preparing');
 });
});

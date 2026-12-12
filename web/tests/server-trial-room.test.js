import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, receive, receiveUntil } from './helpers/server.js';
import { arsenalGifts } from '../src/arsenal.ts';

test('trial rooms admit two players and synchronize private combat hands', async () => {
  await withServer({},async server=>{
    const base=server.url;
    const post=(path,body)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const {id}=await (await post('/room',{mode:'trial'})).json();
    const one=await (await post('/join',{room:id,name:'One'})).json();
    const two=await (await post('/join',{room:id,name:'Two'})).json();
    assert.equal((await post('/join',{room:id,name:'Three'})).status,409);
    const connect=async token=>(await server.open(`room=${id}&token=${token}`)).socket;
    const first=await connect(one.token), second=await connect(two.token);
    const next=ws=>receive(ws);
    let a=next(first), b=next(second); first.send(JSON.stringify({type:'start-game'})); let host=await a, guest=await b;
    assert.equal(host.game.phase,'trial-unimplemented'); assert.equal(host.lobby.mode,'trial');
    for (const player of Object.values(host.game.players)) { const roles=arsenalGifts(player.cargo).map(item=>item.role); assert.ok(roles.includes('weapon') && roles.includes('armor')); assert.ok(player.cargo.length >= 3 && player.cargo.every(gift=>gift.slot)); }
    assert.equal(host.game.helens.filter(token=>token.owner).length, 2);
    assert.deepEqual(host.game.playerOrder.map(color=>host.game.helens.find(token=>token.owner===color)?.identity),['helen','illusion']);
    assert.equal(host.trialCombat.hands[0].length,3); assert.deepEqual(host.trialCombat.hands[1],['hidden','hidden','hidden']);
    assert.deepEqual(guest.trialCombat.hands[0],['hidden','hidden','hidden']); assert.equal(guest.trialCombat.hands[1].length,3);
    assert.equal((await (await fetch(`${base}/api/state?room=${id}`, {headers:{Authorization:'Bearer ' + one.token}})).json()).trialCombat,undefined);
    a=next(first); b=next(second); first.send(JSON.stringify({type:'trial-play',path:host.trialCombat.hands[0][0]})); host=await a; guest=await b;
    assert.equal(host.trialCombat.turn,1); assert.equal(host.trialCombat.hands[0].length,2); assert.equal(guest.trialCombat.turn,1);
    assert.equal(host.trialCombat.pendingRolls[0].length,2); assert.ok(host.trialCombat.pendingRolls[0][0].faces[0].path); assert.equal(guest.trialCombat.pendingRolls[0],'hidden');
    a=next(first); b=next(second); second.send(JSON.stringify({type:'trial-pass'})); host=await a; guest=await b;
    assert.equal(host.trialCombat.round,2); assert.deepEqual(host.trialCombat.results,guest.trialCombat.results);
    const reconnect=await connect(one.token); let view=next(reconnect); reconnect.send(JSON.stringify({type:'trial-done'})); assert.deepEqual((await view).trialCombat.reviewed,[true,false]);
    view=next(reconnect); reconnect.send(JSON.stringify({type:'trial-pass'})); assert.equal((await view).trialCombat.turn,1);
    const reset=ws=>receiveUntil(ws,m=>m.trialCombat?.round===1); a=reset(reconnect); b=reset(second); reconnect.send(JSON.stringify({type:'reset-game'})); host=await a; guest=await b;
    assert.equal(host.trialCombat.round,1); assert.equal(host.trialCombat.turn,0); assert.equal(host.trialCombat.hands[0].length,3); assert.equal(guest.trialCombat.hands[1].length,3); assert.deepEqual(host.trialCombat.hitPoints,[5,5]);
  });
});

test('a solo trial room lets one seat play both combatants in turn', async () => {
  await withServer({},async server=>{
    const base=server.url;
    const post=(path,body)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const {id}=await (await post('/room',{mode:'trial'})).json();
    const host=await (await post('/join',{room:id,name:'Solo'})).json();
    const {socket:ws}=await server.open(`room=${id}&token=${host.token}`);
    const next=timeout=>receive(ws,timeout);
    let update=next(); ws.send(JSON.stringify({type:'start-game',soloCount:2})); let state=await update;
    assert.equal(state.lobby.solo,true); assert.equal(state.lobby.seats.length,2); assert.equal(state.game.phase,'trial-unimplemented');
    assert.equal(state.trialCombat.hands[0].length,3); assert.equal(state.trialCombat.hands[1].length,3); assert.ok(!state.trialCombat.hands.flat().includes('hidden'));
    const card=state.trialCombat.hands[1][0];
    update=next(); ws.send(JSON.stringify({type:'trial-play',path:card,side:1})); state=await update;
    assert.equal(state.trialCombat.played[1],card); assert.deepEqual(state.trialCombat.acted,[false,true]); assert.equal(state.trialCombat.round,1);
    let stale=next(1000); ws.send(JSON.stringify({type:'trial-pass',side:1})); await assert.rejects(stale);
    update=next(); ws.send(JSON.stringify({type:'trial-pass',side:0})); state=await update;
    assert.equal(state.trialCombat.round,2); assert.deepEqual(state.trialCombat.acted,[false,false]); assert.equal(state.trialCombat.lastPlayed[1],card);
  });
});

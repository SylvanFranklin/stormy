import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, receive } from './helpers/server.js';

test('multiplayer dice rolls wait for eligible card holders to pass', async () => {
  const card='/cards/theme/031-will-of-zeus.webp', other='/cards/theme/034-kinyras.webp';
  const colors=['blue','red','green'];
  const players=Object.fromEntries(colors.map((color,i)=>[color,{voyageHand:[],themeHand:i===1?[card]:i===2?[other]:[],cargo:[],voyageSeas:[]}]));
  const room={boardVersion:2,themeCatalogVersion:4,pieces:{},log:[],decks:{theme:{draw:[],discard:[]}},lobby:{started:true,seats:colors.map(color=>({color,name:color,token:color}))},game:{turn:1,season:'winter',phase:'hospitality',encounterStep:'hosting',palaceChoice:'hospitality',encounter:{name:'Warrior Poet',needsValue:true},activePlayer:'blue',playerOrder:colors,players,helens:[]}};
  await withServer({rooms:{test:room}}, async server => {
    const sockets=[]; for (const color of colors) sockets.push((await server.open(`room=test&token=${color}`)).socket);
    const action=async (i,body)=>{const pending=sockets.map(s=>receive(s,4000)); sockets[i].send(JSON.stringify(body)); return Promise.all(pending);};
    let state=(await action(0,{type:'roll-warrior-poet'}))[0];
    assert.deepEqual(state.game.diceResponse,{players:['red','green'],passed:[]});
    sockets[0].send(JSON.stringify({type:'draw-hospitality-gifts'}));
    state=(await action(1,{type:'pass-dice-response'}))[0];
    assert.deepEqual(state.game.diceResponse.passed,['red']); assert.equal(state.game.encounter.drawPending,true);
    state=(await action(2,{type:'play-dice-theme',path:other,target:'blue',index:0,delta:0}))[0];
    assert.equal(state.game.zeusResponse.card,other);
    state=(await action(1,{type:'pass-zeus-response'}))[0];
    assert.deepEqual(state.game.diceResponse,{players:['red'],passed:[]});
    state=(await action(1,{type:'pass-dice-response'}))[0]; assert.equal(state.game.diceResponse,undefined);
    state=(await action(0,{type:'draw-hospitality-gifts'}))[0]; assert.equal(state.game.encounter.drawPending,false);
  });
});

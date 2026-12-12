import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, receive } from './helpers/server.js';
import gifts from '../gifts.json' with {type:'json'};
import hospitality from '../src/hospitality-data.json' with {type:'json'};

const card='/cards/hospitality/034-waylaid.webp';
const patroness='/cards/theme/036-divine-patroness.webp';
test('Waylaid waits for dice responses, then deals damage and draws a Theme Card', async () => {
  const gift=gifts.find(item=>item.names.front==='Canaanite God'), rats=gifts.find(item=>item.names.front==='Rats');
  const cargo=[...['a','b','c','d'].map((id,index)=>({...gift,id,slot:`gift-${index+2}`,faceUp:true})),{...rats,id:'rats',slot:'gift-1',faceUp:true}];
  const player=(cargo,themeHand)=>({cargo,themeHand,voyageHand:[],voyageSeas:[],voyageThemePending:false,visitedPalaces:[]});
  const room={boardVersion:2,themeCatalogVersion:4,pieces:{},log:[],decks:{theme:{draw:['/cards/theme/012-bird-omen.webp'],discard:[]},gifts:{draw:[],discard:[]}},lobby:{started:true,seats:[{color:'blue',name:'Blue',token:'blue'},{color:'red',name:'Red',token:'red'}]},game:{turn:1,season:'winter',phase:'hospitality',encounterStep:'hosting',palaceChoice:'hospitality',palaceId:'lapethos',activePlayer:'blue',playerOrder:['blue','red'],players:{blue:player(cargo,[]),red:player([],[patroness])},helens:[],encounter:{path:card,...hospitality[card],palace:'Lapethos',rank:2,requested:null,drawn:null,drawPending:true,needsValue:false,manual:false,waylaidStage:'roll'}}};
  await withServer({rooms:{test:room}}, async server => {
    const sockets=[]; for(const color of ['blue','red']) sockets.push((await server.open(`room=test&token=${color}`)).socket);
    async function action(index,body) {const updates=Promise.all(sockets.map(s=>receive(s,4000)));sockets[index].send(JSON.stringify(body));return updates;}
    let [state]=await action(0,{type:'roll-waylaid'});
    assert.equal(state.game.encounter.waylaidStage,'result'); assert.deepEqual(state.game.diceResponse.players,['red']);
    sockets[0].send(JSON.stringify({type:'apply-waylaid-damage'}));
    [state]=await action(1,{type:'play-dice-theme',path:patroness,target:'blue',index:0,delta:-1});
    assert.equal(state.game.diceResponse,undefined); assert.equal(state.game.encounter.waylaidStage,'result');
    const roll=state.game.encounter.waylaidRoll, expected=Math.abs(roll.dice[0]-roll.dice[1])+2;
    assert.equal(roll.total,expected);
    [state]=await action(0,{type:'apply-waylaid-damage'});
    assert.equal(state.game.encounter.waylaidStage,'complete'); assert.equal(state.game.encounter.portPending,true);
    assert.equal(state.game.players.blue.cargo.filter(item=>item.kind==='damage').length,expected);
    assert.equal(state.game.players.blue.cargo.filter(item=>item.kind!=='damage').length,5);
    assert.equal(state.game.players.blue.themeHand.length,1);
    assert.ok(!state.game.players.blue.visitedPalaces.includes('lapethos'));
  });
});

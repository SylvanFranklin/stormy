import { test } from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../cards.json' with {type:'json'};
import gifts from '../gifts.json' with {type:'json'};
import palaces from '../src/palaces.json' with {type:'json'};
import { initializeTurnGame, choosePalaceAction, departPort, finishDiplomacy } from '../src/turn-game.ts';
import { playThemeCard } from '../src/theme-cards.ts';
import { interactionState } from '../src/interaction-state.ts';
import { withServer, receive, send } from './helpers/server.js';
import { isBeggingResponseAction, highlightedThemeSchedule } from '../src/theme-implementation.ts';
const begging='/cards/theme/001-begging-off.webp', other='/cards/theme/020-shifting-wind.webp';
const rank=palaces.find(palace=>palace.id==='lapethos').rank;

function diplomacyRoom() {
  const decks=Object.fromEntries(['winter','spring','summer','autumn'].map(season=>[`voyage-${season}`,{draw:catalog.voyage.filter(p=>p.includes(`-${season}-`)),discard:[]}]));
  decks.gifts={draw:gifts.map(g=>({...g})),discard:[]}; decks.hospitality={draw:[...catalog.hospitality],discard:[]}; decks.theme={draw:[...catalog.theme],discard:[]};
  const room={boardVersion:2,themeCatalogVersion:4,decks,voyages:{},voyageInPlay:{},storm:{x:1204/1829,y:302/1225},log:[]}; initializeTurnGame(room);
  const game=room.game;
  for (const color of ['red','green']) game.players[color]={...structuredClone(game.players.blue)};
  game.playerOrder=['blue','red','green']; game.players.red.themeHand=[begging]; game.players.green.themeHand=[other]; game.players.blue.themeHand=[];
  game.phase='hospitality'; game.encounterStep='hosting'; game.palaceId='lapethos'; game.encounter=null;
  assert.ok(choosePalaceAction(room,'diplomacy'));
  room.pieces={blue:{x:.5,y:.5}};
  return room;
}

test('Begging Off cancels the attempt without spending and draws gifts equal to palace rank', () => {
  const room=diplomacyRoom(), game=room.game;
  assert.equal(playThemeCard(room,'red',begging),false, 'Begging Off needs an alliance attempt response window');
  game.beggingResponse={players:['red'],passed:[],action:{type:'roll-diplomacy',giftIds:[]},actor:'blue',ignoreStorm:false};
  assert.equal(highlightedThemeSchedule(begging,game,{},'red'),'diplomacy');
  assert.equal(highlightedThemeSchedule(begging,game,{},'blue'),null);
  const cargo=game.players.blue.cargo.length;
  assert.ok(playThemeCard(room,'red',begging));
  assert.equal(game.beggingResponse,undefined);
  assert.deepEqual(game.players.red.themeHand,[]); assert.ok(room.decks.theme.discard.includes(begging));
  assert.equal(game.diplomacy.beggedOff,'red'); assert.equal(game.diplomacy.roll,null);
  assert.equal(game.alliances?.lapethos,undefined);
  assert.equal(game.players.blue.cargo.length,cargo+rank); assert.equal(game.encounter.drawn,rank); assert.ok(game.encounter.portPending);
  assert.equal(interactionState({game},'blue'),'diplomacy-begged-off');
  assert.equal(choosePalaceAction(room,null),false);
  for (const gift of game.players.blue.cargo.filter(gift=>game.encounter.drawnGiftIds.includes(gift.id))) room.decks.gifts.discard.push(game.players.blue.cargo.splice(game.players.blue.cargo.indexOf(gift),1)[0]);
  assert.ok(departPort(room)); assert.ok(finishDiplomacy(room)); assert.equal(game.encounterStep,'helen');
});

test('Begging Off response actions belong to holders who have not continued', () => {
  const game={activePlayer:'blue',beggingResponse:{players:['red','green'],passed:['green']}};
  assert.equal(interactionState({game},'red'),'begging-response');
  assert.equal(interactionState({game},'green'),'waiting');
  assert.equal(isBeggingResponseAction(game,'red',{type:'pass-begging-response'}),true);
  assert.equal(isBeggingResponseAction(game,'red',{type:'play-theme',path:begging}),true);
  assert.equal(isBeggingResponseAction(game,'red',{type:'play-theme',path:other}),false);
  assert.equal(isBeggingResponseAction(game,'green',{type:'pass-begging-response'}),false);
  assert.equal(isBeggingResponseAction(game,'blue',{type:'pass-begging-response'}),false);
});

test('alliance attempts wait for Begging Off holders to continue or cancel', async () => {
  const seats=[{color:'blue',name:'Blue',token:'blue'},{color:'red',name:'Red',token:'red'},{color:'green',name:'Green',token:'green'}];
  const cancel=diplomacyRoom(), pass=diplomacyRoom(), solo=diplomacyRoom(), noCards=diplomacyRoom();
  for (const room of [cancel,pass,noCards]) room.lobby={started:true,seats};
  solo.lobby={started:true,solo:true,seats:[seats[0]]};
  noCards.game.players.red.themeHand=[];
  await withServer({rooms:{cancel,pass,solo,noCards}},async server=>{
  let sockets=[];
  async function join3(name) { for (const ws of sockets) ws.terminate(); sockets=[]; for(const color of ['blue','red','green']) sockets.push((await server.open(`room=${name}&token=${color}`)).socket); }
  async function action(index,body) {const waits=sockets.map(ws=>receive(ws));sockets[index].send(JSON.stringify(body));return (await Promise.all(waits))[index];}
    await join3('cancel');
    let state=await action(0,{type:'roll-diplomacy',giftIds:[]});
    assert.deepEqual(state.game.beggingResponse.players,['red']); assert.equal(state.game.diplomacy.roll,null);
    state=await action(1,{type:'play-theme',path:begging});
    assert.equal(state.game.beggingResponse,undefined); assert.equal(state.game.diplomacy.beggedOff,'red'); assert.equal(state.game.diplomacy.roll,null);
    assert.equal(state.game.encounter.drawn,rank);
    await join3('pass');
    state=await action(0,{type:'roll-diplomacy',giftIds:[]});
    assert.ok(state.game.beggingResponse);
    state=await action(1,{type:'pass-begging-response'});
    assert.equal(state.game.beggingResponse,undefined); assert.ok(state.game.diplomacy.roll); assert.equal(state.game.diplomacy.beggedOff,undefined);
    await join3('noCards');
    state=await action(0,{type:'roll-diplomacy',giftIds:[]});
    assert.equal(state.game.beggingResponse,undefined); assert.ok(state.game.diplomacy.roll);
    for (const ws of sockets) ws.terminate(); sockets=[];
    const {socket:soloSocket}=await server.open('room=solo&token=blue');
    const soloAction=body=>send(soloSocket,body);
    state=await soloAction({type:'roll-diplomacy',giftIds:[]});
    assert.deepEqual(state.game.beggingResponse.players,['red']);
    state=await soloAction({type:'play-theme',path:begging});
    assert.equal(state.game.diplomacy.beggedOff,'red');
  });
});

test('Paris continues to Helen after Military Aid is canceled by Begging Off', async () => {
  const room=diplomacyRoom(), military='/cards/theme/005-military-aid.webp';
  const game=room.game, copper=gifts.find(gift=>gift.names.front==='Copper Ingot');
  game.players.yellow={...structuredClone(game.players.blue),themeHand:[military],cargo:Array.from({length:3},(_,i)=>({...copper,id:`copper-${i}`,slot:`gift-${i+3}`,faceUp:true}))};
  game.activePlayer='yellow'; game.playerOrder=['yellow','red'];
  game.players.red.themeHand=[begging]; game.helens=[];
  room.lobby={started:true,seats:[{color:'yellow',name:'Paris',token:'yellow'},{color:'red',name:'Red',token:'red'}]};
  room.pieces.yellow={x:.5,y:.5};
  await withServer({rooms:{test:room}},async server=>{
    const sockets=[];
    for (const token of ['yellow','red']) sockets.push((await server.open(`room=test&token=${token}`)).socket);
    async function action(index,body) {const waits=sockets.map(ws=>receive(ws));sockets[index].send(JSON.stringify(body));return (await Promise.all(waits))[0];}
    let state=await action(0,{type:'play-theme',path:military});
    assert.equal(state.game.beggingResponse,undefined);
    assert.ok(state.game.diplomacy.allianceCards.includes(military));
    state=await action(0,{type:'roll-diplomacy',giftIds:['copper-0','copper-1','copper-2']});
    assert.equal(state.game.beggingResponse.actor,'yellow');
    state=await action(1,{type:'play-theme',path:begging});
    assert.equal(state.game.diplomacy.beggedOff,'red'); assert.equal(state.game.encounter.drawn,rank);
    assert.ok(state.game.players.yellow.themeHand.includes(military));
    assert.equal(state.game.players.yellow.cargo.filter(g=>g.id.startsWith('copper-')).length,3);
    state=await action(0,{type:'depart-port'});
    assert.equal(state.game.encounter.portPending,false); assert.equal(interactionState(state,'yellow'),'diplomacy-begged-off');
    state=await action(0,{type:'finish-diplomacy'});
    assert.equal(state.game.encounterStep,'helen'); assert.equal(state.game.activePlayer,'yellow');
  });
});

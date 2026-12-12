import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, receive, chooseHeroes } from './helpers/server.js';
import { boardSize, startSites } from '../src/board-sites.ts';
import { isThemeImplemented } from '../src/theme-implementation.ts';
import palaces from '../src/palaces.json' with {type:'json'};

async function withRoom(solo, run, count=4) {
  const server=await startServer(), sockets=[], url=server.url;
  try {
    const {id}=await (await fetch(`${url}/room`,{method:'POST'})).json();
    const joinSeat=async body=>fetch(`${url}/join`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({room:id,...body})});
    const seats=[]; for(let i=0;i<(solo?1:count);i++) seats.push(await (await joinSeat({name:`Player ${i+1}`})).json());
    const connections={};
    const open=async seat=>{const {socket:ws,initial}=await server.open(`room=${id}&token=${seat.token}`); sockets.push(ws); connections[seat.color]=ws; return initial;};
    for(const seat of seats) await open(seat);
    const host=connections.blue;
    const action=async (color,body)=>{
      // Random starting cargo may include Rats, which must be loaded before continuing.
      if (body.type==='finish-starting-cargo') {
        const cargo=(await fetch(`${url}/api/state?room=${id}`, {headers:{Authorization:'Bearer ' + seats[0].token}}).then(r=>r.json())).game.players.yellow?.cargo || [];
        if (cargo.some(gift=>gift.names?.front==='Rats' && !gift.slot)) await action(color,{type:'transfer-cargo',direction:'take'});
      }
      const ws=solo || color==='host'?host:connections[color], listeners=Object.values(connections);
      const updates=listeners.map(ws=>receive(ws)); ws.send(JSON.stringify(body));
      const states=await Promise.all(updates);
      return states[listeners.indexOf(ws)];
    };
    let state=await action('host',{type:'start-game',...(solo?{soloCount:count}:{})});
    state=await chooseHeroes(sockets,state);
    // Hero selection goes straight to Paris setup; these tests start from the welcome screen.
    if (state.game.phase !== 'welcome') state=await action('host',{type:'reset-game'});
    for (let i=0;i<seats.length;i++) { seats[i].color=state.lobby.seats[i].color; }
    for (const color of Object.keys(connections)) delete connections[color];
    seats.forEach((seat,i)=>{ connections[seat.color]=sockets[i]; });
    assert.equal(state.game.phase,'welcome');
    assert.equal(state.gameConfiguration.simpleVoyage,true);
    assert.equal(state.game.activePlayer,state.game.playerOrder[0]);
    if (state.game.playerOrder.includes('yellow')) assert.equal(state.game.playerOrder[0],'yellow');
    assert.equal(state.game.playerOrder.length,count);
    assert.equal(new Set(state.game.playerOrder).size,count);
    assert.deepEqual(state.pieces,{});
    const order=state.game.playerOrder;
    const snapshot=()=>fetch(`${url}/api/state?room=${id}`, {headers:{Authorization:'Bearer ' + seats[0].token}}).then(r=>r.json());
    const finishYear=async()=>{ let state; for (const color of solo ? [order[0]] : [...order.slice(1),order[0]]) state=await action(color,{type:'finish-helen-year'}); return state; };
    const clearStartingThemes=async()=>{
      const saved=new Promise(resolve=>host.once('message',raw=>resolve(JSON.parse(raw).save)));
      host.send(JSON.stringify({type:'save-game'}));
      const save=await saved;
      for (const player of Object.values(save.game.game.players)) player.themeHand=[];
      return action('host',{type:'load-game',save});
    };
    await run({state,action,finishYear,order,open,seats,joinSeat,snapshot,connections,host,guest:sockets[1],clearStartingThemes});
  } finally {await server.stop();}
}

test('a solo host rolls for every seat and chooses each hero in pick order', async () => {
  const server=await startServer();
  try {
    const {id}=await (await fetch(`${server.url}/room`,{method:'POST'})).json();
    const seat=await (await fetch(`${server.url}/join`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({room:id,name:'Host'})})).json();
    const {socket}=await server.open(`room=${id}&token=${seat.token}`);
    const act=body=>{ const next=receive(socket); socket.send(JSON.stringify(body)); return next; };
    let state=await act({type:'start-game',soloCount:3});
    const selection=state.lobby.heroSelection;
    assert.equal(state.lobby.started,true); assert.equal(state.lobby.solo,true);
    assert.deepEqual([...selection.order].sort(),[0,1,2]);
    state=await act({type:'pick-hero',hero:'red'});
    assert.equal(state.lobby.heroSelection.picks[selection.order[0]],'red');
    // A random pick takes one of the free heroes.
    state=await act({type:'pick-hero',hero:'random'});
    const second=state.lobby.heroSelection ? state.lobby.heroSelection.picks[selection.order[1]] : state.lobby.seats[selection.order[1]].color;
    assert.ok(['green','blue','yellow','purple','olive','wine'].includes(second));
    // The last seat must take Paris if he is still free; the last pick starts the game.
    const third=second === 'yellow' ? 'green' : 'yellow';
    if (third === 'yellow') { socket.send(JSON.stringify({type:'pick-hero',hero:'green'})); assert.deepEqual(state.lobby.heroSelection.picks.filter(Boolean).length,2); }
    state=await act({type:'pick-hero',hero:third});
    assert.equal(state.lobby.started,true); assert.equal(state.lobby.heroSelection,undefined);
    assert.deepEqual(new Set(selection.order.map(index=>state.lobby.seats[index].color)),new Set(['red',second,third]));
    // The game goes straight to Paris setup.
    assert.equal(state.game.phase,'paris'); assert.equal(state.game.activePlayer,'yellow');
  } finally { await server.stop(); }
});

test('solo game with 1 player does not start',async()=>{
  const server=await startServer();
  try {
    const {id}=await (await fetch(`${server.url}/room`,{method:'POST'})).json();
    const seat=await (await fetch(`${server.url}/join`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({room:id,name:'Player 1'})})).json();
    const {socket}=await server.open(`room=${id}&token=${seat.token}`);
    socket.send(JSON.stringify({type:'start-game',soloCount:1}));
    await new Promise(resolve=>setTimeout(resolve,300));
    const state=await (await fetch(`${server.url}/api/state?room=${id}`, {headers:{Authorization:'Bearer ' + seat.token}})).json();
    assert.ok(!state.lobby?.started && !state.game?.playerOrder?.length);
    socket.close();
  } finally { await server.stop(); }
});

for (const solo of [false,true]) for (const count of solo ? [2,3] : [1,2,3]) test(`${solo?'solo':'multiplayer'} game with ${count} players assigns valid heroes`,async()=>withRoom(solo,async({state,open,seats,connections})=>{
  assert.equal(state.lobby.you,state.lobby.seats[0].color);
  if (count === 2) assert.deepEqual(new Set(state.lobby.seats.map(seat=>seat.color)),new Set(['yellow','green']));
  const reconnected=await open(seats[0]);
  assert.equal(reconnected.lobby.you,seats[0].color);
  assert.equal(reconnected.game.activePlayer,state.game.playerOrder[0]);
  const update=new Promise(resolve=>connections[seats[0].color].once('message',data=>resolve(JSON.parse(data))));
  connections[seats[0].color].send(JSON.stringify({type:'begin-game'}));
  assert.equal((await update).game.phase,state.game.playerOrder.includes('yellow') ? 'paris' : 'helen-year');
},count));

test('Paris and the other players begin the shared opening voyage',async()=>withRoom(false,async({action,finishYear,snapshot,order})=>{
  await action('host',{type:'begin-game'});
  await action('yellow',{type:'play-starting-master-shipwork'});
  let state=await action('yellow',{type:'finish-starting-cargo'});
  assert.equal(state.game.phase,'helen-year'); assert.equal(state.game.stormEncounter,undefined);
  state=await finishYear();
  const room=await snapshot();
  assert.equal(state.game.phase,'voyage');
  for (const color of order) {
    assert.equal(room.game.players[color].voyageHand.length,4);
    assert.equal(room.game.players[color].voyageDone,false);
    assert.deepEqual(room.pieces[color],{x:startSites[0].x/boardSize.width,y:startSites[0].y/boardSize.height});
  }
},2));

test('Helen Year waits for each player and ignores repeated confirmations',async()=>withRoom(false,async({action,order,connections,clearStartingThemes})=>{
  let state=await action('host',{type:'begin-game'});
  if (order.includes('yellow')) {
    await action('yellow',{type:'play-starting-master-shipwork'});
    await clearStartingThemes();
    state=await action('yellow',{type:'finish-starting-cargo'});
  }
  assert.equal(state.game.phase,'helen-year');
  const [first,second,last]=order;
  state=await action(second,{type:'finish-helen-year'});
  assert.equal(state.game.phase,'helen-year'); assert.deepEqual(state.game.helenYearReady,[second]);
  connections[second].send(JSON.stringify({type:'finish-helen-year'}));
  state=await action(first,{type:'finish-helen-year'});
  assert.equal(state.game.phase,'helen-year'); assert.deepEqual(state.game.helenYearReady,[second,first]);
  state=await action(last,{type:'finish-helen-year'});
  assert.equal(state.game.phase,'voyage'); assert.equal(state.game.helenYearReady,undefined);
},3));

test('other players receive hand counts without card identities',async()=>withRoom(false,async({action,snapshot})=>{
  await action('host',{type:'begin-game'});
  await action('yellow',{type:'play-starting-master-shipwork'});
  const state=await action('yellow',{type:'finish-starting-cargo'});
  const saved=await snapshot();
  for (const [color, player] of Object.entries(state.game.players)) {
    if (color === state.lobby.you) continue;
    for (const kind of ['voyage','theme']) {
      assert.deepEqual(player[`${kind}Hand`],[]);
      assert.equal(player[`${kind}HandCount`],saved.game.players[color][`${kind}Hand`].length);
    }
  }
},2));

test('the host can change and retain the shared trail clearing schedule',async()=>withRoom(false,async({action,connections,snapshot,host,guest})=>{
  guest.send(JSON.stringify({type:'set-trail-clearing',choice:'never'}));
  let state=await action('host',{type:'set-trail-clearing',choice:'season'});
  assert.equal(state.trailClearing,'season');
  state=await action('host',{type:'set-trail-clearing',choice:'never'});
  assert.equal(state.trailClearing,'never');
  assert.equal((await snapshot()).trailClearing,'never');
  state=await action('host',{type:'reset-game'});
  assert.equal(state.trailClearing,'never');
},2));

test('the host can retain the trial combat setting when resetting',async()=>withRoom(false,async({action,snapshot})=>{
  assert.ok(!(await snapshot()).disableTrialCombat);
  let state=await action('host',{type:'set-disable-trial-combat',enabled:true});
  assert.equal(state.disableTrialCombat,true);
  state=await action('host',{type:'reset-game'});
  assert.equal(state.disableTrialCombat,true);
  assert.equal((await snapshot()).disableTrialCombat,true);
},2));

test('only the host can exclude implemented cards for the room',async()=>withRoom(false,async({action,connections,snapshot,host,guest})=>{
  guest.send(JSON.stringify({type:'exclude-implemented-themes',enabled:true}));
  let state=await action('host',{type:'exclude-implemented-themes',enabled:false});
  assert.equal(state.excludeImplementedThemes,false);
  state=await action('host',{type:'exclude-implemented-themes',enabled:true});
  assert.equal(state.excludeImplementedThemes,true);
  const saved=await snapshot();
  assert.ok(saved.excludedThemeCards.length>0);
  assert.ok(saved.excludedHospitalityCards.length>0);
  assert.ok(saved.excludedExpertTokens.length>0);
  assert.equal(state.excludedHospitalityCards,undefined);
  assert.equal(state.excludedExpertTokens,undefined);
  assert.ok(saved.decks.theme.draw.every(card=>!isThemeImplemented(card)));
  assert.equal(state.excludedThemeCards,undefined);
  state=await action('host',{type:'begin-game'});
  const parisSetup=await snapshot();
  assert.ok(parisSetup.game.players.yellow.themeHand.some(card=>card.endsWith('-master-shipwork.webp')));
  assert.ok(parisSetup.game.players.yellow.themeHand.some(card=>card.endsWith('-night-attack.webp')));
  state=await action('host',{type:'exclude-implemented-themes',enabled:false});
  assert.ok((await snapshot()).decks.theme.draw.some(isThemeImplemented));
},2));

test('reset button preserves room settings and rebuilds fresh filtered decks and Helens',async()=>withRoom(false,async({action,connections,snapshot,host,guest})=>{
  await action('host',{type:'begin-game'});
  host.send(JSON.stringify({type:'set-admin-mode',enabled:true}));
  await action('host',{type:'configure-game',configuration:{trade:false,voyage:true,encounter:true,helen:false,themes:true,trial:false}});
  await action('host',{type:'exclude-implemented-themes',enabled:true});
  let state=await action('host',{type:'reset-game'});
  assert.equal(state.disableHelens,true);
  assert.equal(state.disableTrade,true);
  assert.equal(state.excludeImplementedThemes,true);
  assert.deepEqual(state.game.helens,[]);
  let saved=await snapshot();
  assert.equal(saved.disabledHelenTokens.length,10); // nine at palaces and one aboard Paris
  assert.ok(saved.excludedThemeCards.length && saved.excludedHospitalityCards.length && saved.excludedExpertTokens.length);
  await action('host',{type:'configure-game',configuration:{trade:false,voyage:true,encounter:true,helen:true,themes:true,trial:false}});
  state=await action('host',{type:'exclude-implemented-themes',enabled:false});
  saved=await snapshot();
  assert.equal(state.game.helens.length,10);
  assert.equal(saved.excludedHospitalityCards.length,0);
  assert.equal(saved.excludedExpertTokens.length,0);
},2));

test('only the host can reset a game and all players receive a fresh welcome',async()=>withRoom(false,async({action,finishYear,connections,open,seats,snapshot,clearStartingThemes,host,guest})=>{
  await action('host',{type:'configure-game',configuration:{trade:true,voyage:true,encounter:true,helen:true,themes:true,trial:false,simpleVoyage:false}});
  const setup=await action('host',{type:'begin-game'});
  assert.equal(setup.game.phase,'paris');
  await action('yellow',{type:'play-starting-master-shipwork'});
  let started=await action('yellow',{type:'finish-starting-cargo'});
  assert.equal(started.game.phase,'helen-year'); assert.match(started.game.helenYearCard, /-summer\.webp$/);
  started=await finishYear();
  assert.equal(started.game.phase,'voyage');
  guest.send(JSON.stringify({type:'reset-game'}));
  guest.send(JSON.stringify({type:'set-admin-mode',enabled:true}));
  guest.send(JSON.stringify({type:'admin-cycle-season'}));
  const afterAttempt=await action('yellow',{type:'play-voyage',path:started.game.players.yellow.voyageHand[0]});
  assert.notEqual(afterAttempt.game.phase,'welcome');
  assert.equal(afterAttempt.game.season,'summer');
  const reset=await action('host',{type:'reset-game'});
  assert.equal(reset.reset,true);
  assert.equal(reset.game.phase,'welcome');
  assert.equal(reset.game.turn,1);
  assert.equal(reset.game.season,'summer');
  assert.deepEqual(reset.pieces,{});
  assert.deepEqual(reset.game.players.yellow.voyageHand,[]);
  assert.equal((await snapshot()).game.phase,'welcome');
  const reconnected=await open(seats[3]);
  assert.equal(reconnected.game.phase,'welcome');
  assert.equal(reconnected.lobby.you,seats[3].color);
}));

for(const solo of [false,true]) test(`${solo?'solo testing':'four connected players'} commits cards before resolving them in priority order`,async()=>withRoom(solo,async({state,action,finishYear,order,open,seats,joinSeat,snapshot,connections,clearStartingThemes,host,guest})=>{
  if(!solo) {
    assert.equal((await joinSeat({name:'Fifth'})).status,409);
    // A non-host cannot start the game.
    guest.send(JSON.stringify({type:'begin-game'}));
  }
  state=await action('host',{type:'configure-game',configuration:{trade:true,voyage:true,encounter:true,helen:true,themes:true,trial:false,simpleVoyage:false}});
  order.splice(0,order.length,...state.game.playerOrder);
  state=await action('host',{type:'begin-game'});
  assert.equal(state.game.phase,'paris');
  const paris=await snapshot();
  assert.equal(paris.game.players.yellow.cargo.length,6);
  assert.equal(paris.game.helens.filter(token=>token.owner==='yellow').length,1);
  assert.ok(state.game.helens.every(token=>!('identity' in token)));
  const master=paris.game.players.yellow.themeHand.find(card=>card.endsWith('-master-shipwork.webp'));
  assert.equal(state.game.startingMasterShipwork,master);
  if (!solo) connections[seats.find(seat=>seat.color!=='yellow').color].send(JSON.stringify({type:'play-starting-master-shipwork'}));
  await new Promise(resolve=>setTimeout(resolve,1600));
  assert.equal((await snapshot()).game.startingMasterShipwork,master);
  state=await action('yellow',{type:'play-starting-master-shipwork'});
  assert.equal(state.game.players.yellow.masterShipwork,master);
  assert.equal(state.game.phase,'paris');
  if (!solo) {
    const reconnected=await open(seats[3]);
    assert.equal(reconnected.game.phase,'paris');
    assert.equal(reconnected.game.players.yellow.cargo.length,6);
  }
  if (!solo) connections[seats.find(seat=>seat.color!=='yellow').color].send(JSON.stringify({type:'finish-starting-cargo'}));
  const giftId=paris.game.players.yellow.cargo[0].id;
  state=await action('yellow',{type:'flip-cargo',id:giftId});
  assert.equal(state.game.players.yellow.cargo.find(gift=>gift.id===giftId).faceUp,true);
  state=await action('yellow',{type:'transfer-cargo',direction:'take'});
  assert.equal(state.game.phase,'paris');
  assert.ok((await snapshot()).game.players.yellow.cargo.some(gift=>gift.slot));
  await clearStartingThemes(); // Avoid random theme responses in the priority test.
  state=await action('yellow',{type:'finish-starting-cargo'});
  assert.equal(state.game.phase,'helen-year');
  state=await finishYear();
  assert.equal(state.game.phase,'voyage'); assert.equal(Object.keys(state.pieces).length,solo ? 1 : order.length);
  assert.deepEqual(state.pieces.yellow,{x:startSites[0].x/boardSize.width,y:startSites[0].y/boardSize.height});
  for(let card=0;card<4;card++) {
    const committed=[];
    for(let i=0;i<order.length;i++) {
      const color=solo ? order[i] : [...order].reverse()[i]; if(solo) assert.equal(state.game.activePlayer,color);
      assert.equal(state.game.voyageStage,'select');
      const before=await snapshot();
      assert.equal(before.game.players[color].voyageHand.length,4-card);
      const path=before.game.players[color].voyageHand.at(-1);
      const priority=color==='yellow' ? 0 : Number(path.match(/-(\d+)\.webp$/)[1]);
      committed.push({color,priority});
      state=await action(color,{type:'play-voyage',path});
      assert.deepEqual(state.pieces,before.pieces);
      assert.deepEqual(state.storm,before.storm);
      const selectingSocket=solo?host:connections[color];
      selectingSocket.send(JSON.stringify({type:'move-ship',ship:color,node:'1,3'}));
      selectingSocket.send(JSON.stringify({type:'choose-storm-order',choice:'before'}));
      selectingSocket.send(JSON.stringify({type:'discard-voyage'}));
      state=await action(color,{type:'commit-voyage'});
      assert.ok(!state.game.handoff);
      const after=await snapshot();
      assert.equal(after.game.players[color].voyageHand.length,4-card);
      assert.deepEqual(after.storm,before.storm);
      if(card===0) assert.equal(Object.keys(state.pieces).length,solo ? Math.min(i+2,4) : 4);
      if(i<order.length-1) { assert.equal(state.game.voyageStage,'select'); assert.equal(Object.keys(state.game.voyageCommitted).length,i+1); }
      // Committed cards and the current selection survive reconnects unchanged.
      if(!solo && card===0 && i===1) {
        const reconnected=await open(seats.find(s=>s.color===color));
        assert.deepEqual(reconnected.game.playerOrder,order);
        assert.deepEqual(reconnected.game.voyageCommitted,after.game.voyageCommitted);
        assert.equal((await snapshot()).game.players[color].voyageHand.length,4);
      }
    }
    const priorities=committed.sort((a,b)=>a.priority-b.priority).map(item=>item.color);
    assert.equal(state.game.voyageStage,'resolve');
    assert.deepEqual(state.game.voyageResolution,priorities);
    for(let i=0;i<priorities.length;i++) {
      const color=priorities[i]; assert.equal(state.game.activePlayer,color);
      const before=await snapshot();
      assert.equal(before.game.voyagePlay,card+1);
      assert.equal(before.game.players[color].voyageHand.length,4-card);
      // A played card cannot be changed after priorities are compared.
      const ws=solo?host:connections[color];
      ws.send(JSON.stringify({type:'play-voyage',path:before.game.players[color].voyageHand.find(path=>path!==before.game.voyageCommitted[color]) || 'invalid'}));
      // Resolve at the departure box so random storm positions cannot interrupt
      // this test of commitment order and card consumption.
      state=await action(color,{type:'discard-voyage'});
      const after=await snapshot();
      assert.equal(after.game.players[color].voyageHand.length,3-card);
      // Each player can confirm their final card without holding up the next hero.
      // A finished voyage continues straight on without waiting for confirmation.
      if(card===3) { assert.equal(state.game.voyageFinish,undefined); assert.equal(state.game.players[color].voyageFinishPending,undefined); assert.equal(state.game.players[color].voyageDone,true); }
      assert.notEqual(state.game.phase,'handoff');
      if(i<priorities.length-1) {
        assert.equal(state.game.activePlayer,priorities[i+1]);
        assert.equal(state.game.voyageStage,'resolve');
      } else if(card<3) {
        assert.equal(state.game.activePlayer,order[0]);
        assert.equal(state.game.voyageStage,'select');
        assert.deepEqual(state.game.voyageCommitted,{});
      }
      assert.equal(state.game.turn,1);
    }
  }
  assert.equal(state.game.roundPhase,'encounter');
  assert.equal(state.game.phase,'end');
  if (!solo) for (const color of order) assert.equal(state.game.players[color].voyageFinishPending,undefined);
  for (const color of order) {
    assert.equal(state.game.players[color].voyageThemePending,true);
    state=await action(color,{type:'draw-arrival-themes'});
  }
  while (state.game.turn === 1 && state.game.roundPhase === 'encounter') {
    state=await action(state.game.activePlayer,{type:'next-turn'});
  }
  assert.equal(state.game.turn,2);
  if (state.game.phase==='helen-year') state=await finishYear();
  while (state.game.voyageStage==='inter-voyage') state=await action(state.game.activePlayer,{type:'finish-inter-voyage'});
  assert.equal(state.game.activePlayer,order[0]); assert.equal(state.game.phase,'voyage');
  assert.equal((await snapshot()).game.players[order[0]].voyageHand.length,4);
  assert.equal((await joinSeat({name:'Late'})).status,409);
  assert.equal((await snapshot()).lobby.seats[0].token,undefined);
}));

test('configuration resets the game and removes disabled theme cards',async()=>withRoom(false,async({action,connections,snapshot,host,guest})=>{
  await action('host',{type:'begin-game'});
  const config={trade:false,voyage:true,encounter:false,helen:false,themes:false,trial:false};
  guest.send(JSON.stringify({type:'configure-game',configuration:config}));
  let state=await action('host',{type:'configure-game',configuration:config});
  assert.equal(state.game.phase,'welcome'); assert.deepEqual(state.gameConfiguration,config);
  assert.equal(state.disableHelens,true); assert.equal(state.disableTrade,true);
  const saved=await snapshot(); assert.deepEqual(saved.decks.theme.draw,[]); assert.deepEqual(saved.decks.theme.discard,[]);
  state=await action('host',{type:'begin-game'});
  assert.equal(state.game.phase,'paris'); assert.deepEqual(state.game.players.yellow.themeHand,[]);
  assert.equal(state.game.startingMasterShipwork,undefined);
},2));

test('asynchronous encounters show each hero their own encounter',async()=>withRoom(false,async({action,host})=>{
  const config={trade:true,voyage:true,encounter:true,helen:true,themes:true,trial:false,simpleVoyage:true,asyncEncounters:true};
  let state=await action('host',{type:'configure-game',configuration:config});
  assert.equal(state.gameConfiguration.asyncEncounters,true);
  const saved=new Promise(resolve=>host.once('message',raw=>resolve(JSON.parse(raw).save)));
  host.send(JSON.stringify({type:'save-game'}));
  const save=await saved, game=save.game.game, [first,second]=game.playerOrder;
  Object.assign(game,{roundPhase:'encounter',phase:'end',activePlayer:first,arrivalDrawsPending:true});
  game.playerOrder.forEach((color,i)=>Object.assign(game.players[color],{voyageDone:true,encounterPalace:palaces[i].id,voyageThemePending:true,voyageSeas:['sea'],themeHand:[]}));
  await action('host',{type:'load-game',save});
  await action(first,{type:'draw-arrival-themes'});
  state=await action(second,{type:'draw-arrival-themes'});
  assert.equal(state.game.activePlayer,second); assert.equal(state.game.palaceId,palaces[1].id); assert.equal(state.game.phase,'hospitality');
  state=await action(second,{type:'choose-palace-action',choice:'hospitality'});
  assert.equal(state.game.palaceChoice,'hospitality'); assert.equal(state.game.palaceId,palaces[1].id);
  state=await action(first,{type:'choose-palace-action',choice:'hospitality'});
  assert.equal(state.game.activePlayer,first); assert.equal(state.game.palaceChoice,'hospitality'); assert.equal(state.game.palaceId,palaces[0].id);
},2));

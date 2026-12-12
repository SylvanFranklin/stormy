import test from 'node:test';
import assert from 'node:assert/strict';
import { SimGame } from '../sim.ts';
import { match, fitness } from '../rl/captain-match.ts';
import { captainPlan, captainCargo, captainCard, nightAttack, rankedMoves } from '../src/captain.ts';
import { captainWeights, captainVersion, scoreMoves } from '../src/captain-policy.ts';
import diplomacyWeights from '../src/diplomacy-weights.json' with {type:'json'};
import { keys } from '../rl/captain-weights.ts';
import { botActions } from '../src/bot.ts';
import { botLabel, normalizeBotConfig } from '../src/bot-config.ts';
import { playerFame } from '../src/fame.ts';
import { botSeatDeciding } from '../src/game-state.ts';
import { simpleTrialRoll } from '../src/trial-simple.ts';
import { giftCatalog } from '../src/gift-stacks.ts';
import { palaces } from '../src/palaces.ts';
import { exitNodes, gridNodeById, gridNodes, normalizedNode, reachableFor, voyageCards } from '../src/voyage.ts';
import exitTime from '../src/captain-exit.json' with {type:'json'};
import { normalized, stormSites } from '../src/board-sites.ts';
import { receive, startServer, waitFor } from './helpers/server.js';

const config = normalizeBotConfig({policy:'Captain'});
const side = {model:captainWeights};
const seat = {color:'red'};
function meeting() {
  const player = () => ({cargo:[],themeHand:[]});
  return {game:{phase:'voyage',helens:[],players:{red:player(),blue:player()},
    trialMeeting:{players:['red','blue'],stage:'choice',declined:[]}}};
}

test('the bundled policy contains a finite coefficient for every training feature', () => {
  assert.deepEqual(Object.keys(captainWeights).sort(),[...keys].sort());
  for (const key of keys) assert.ok(Number.isFinite(captainWeights[key]),key);
});

test('a docked ship burns a pending voyage without proposing to sail again', () => {
  const player={cargo:[],themeHand:[],encounterPalace:'sidon',voyageHand:[]};
  const game={phase:'voyage',roundPhase:'voyage',voyageStage:'resolve',activePlayer:'red',players:{red:player}};
  assert.deepEqual(botActions({game},'red',0),[{type:'discard-voyage'}]);
});

test('an arrival draw waits for the encounter while other voyage decisions stay available', () => {
  const red = {cargo:[],themeHand:[],voyageThemePending:true,voyageDone:true};
  const game = {phase:'voyage', roundPhase:'voyage', voyageStage:'resolve', activePlayer:'blue',
    players:{blue:{cargo:[],themeHand:[]},red}};
  const types = () => botActions({game},'red',0).map(a => a.type);
  assert.ok(!botSeatDeciding(game,'red'));
  assert.ok(!types().includes('draw-arrival-themes'));
  red.voyageFinishPending = true;
  assert.ok(botSeatDeciding(game,'red'));
  assert.ok(types().includes('finish-voyage'));
  delete red.voyageFinishPending;
  game.stormResponse = {players:['red'],passed:[]};
  assert.ok(botSeatDeciding(game,'red'));
  assert.deepEqual(types(),['pass-storm-response']);
  delete game.stormResponse;
  game.phase = 'hospitality';
  game.roundPhase = 'encounter';
  game.encounterStep = 'arrival';
  assert.ok(botSeatDeciding(game,'red'));
  assert.equal(types()[0],'draw-arrival-themes');
});

test('bots suggest repairs only when the hero paid a Delay or has an unused Healer', () => {
  const cargo = [{id:'hit',kind:'damage',slot:'light-1'}];
  const game = {phase:'end', activePlayer:'red', players:{red:{cargo,themeHand:[]}}};
  const repair = () => botActions({game},'red',0).find(a => a.type === 'repair-ship')?.damageId;
  assert.equal(repair(),undefined);
  cargo.push({kind:'expert',slot:'gift-1',name:'Expert Healer'});
  assert.equal(repair(),'hit');
  game.repairHealerUsed = true;
  assert.equal(repair(),undefined);
  game.repairDelayPending = true;
  assert.equal(repair(),'hit');
});

test('the browser dot product ranks the same proposals as the unattended bot', () => {
  assert.equal(botLabel(config), 'Captain');
  assert.ok(Number.isInteger(captainVersion));
  const sim = new SimGame({seed:109,hostBot:config,bots:[config,config,config]});
  const pick = sim.room.lobby.heroSelection, index = pick.order[0], hero = sim.room.lobby.seats[index];
  const plan = captainPlan(sim.room,hero,index);
  const rows = JSON.parse(JSON.stringify(plan.map(p => p.features)));
  const live = botActions(sim.room,hero.color,index,config,hero);
  assert.deepEqual(live,rankedMoves(plan,scoreMoves(rows)));
  const alternative = plan.find(p => p.action.hero !== live[0].hero);
  const key = Object.keys(alternative.features).find(k => alternative.features[k]);
  const model = {...captainWeights,[key]:500};
  assert.deepEqual(rankedMoves(plan,scoreMoves(rows,model))[0], alternative.action);
  hero.botHero = alternative.action.hero;
  assert.deepEqual(botActions(sim.room,hero.color,index,config,hero)[0], alternative.action);
});

test('private Helen identity and cards do not enter the rows sent to a client', () => {
  const room = meeting();
  room.game.helens = [{id:'secret',owner:'red',identity:'helen'}];
  const before = captainPlan(room,seat,0);
  room.game.helens[0].identity = 'princess';
  room.game.players.red.themeHand.push('/theme/001-hidden.webp');
  const after = captainPlan(room,seat,0);
  assert.deepEqual(before.map(p => p.features),after.map(p => p.features));
  assert.notEqual(before[0].bonus,after[0].bonus);
  assert.deepEqual(after.map(p => p.action.choice),['yes','no']);
  Object.assign(room.game.trialMeeting,{stage:'challenge',challenger:'blue'});
  room.game.helens[0].identity = 'helen';
  const hidden = captainPlan(room,seat,0);
  assert.equal(rankedMoves(hidden)[0].choice,'hidden');
  room.game.players.red.themeHand.length = 0;
  const plain = captainPlan(room,seat,0);
  assert.deepEqual(hidden.map(p => p.features),plain.map(p => p.features));
  assert.equal(rankedMoves(plain)[0].choice,'decline');
});

test('Captain accepts simple trials, improves the roll, and can take Helen as a spoil', () => {
  const room = meeting(), trial = room.game.trialMeeting;
  const first = () => captainPlan(room,seat,0)[0]?.action;
  Object.assign(trial,{stage:'challenge',challenger:'blue'});
  assert.equal(first().choice,'accept');
  trial.stage = 'combat';
  trial.simple = {rolls:{red:simpleTrialRoll([1,1]),blue:simpleTrialRoll([3,1])},passed:[]};
  room.game.players.red.themeHand.push('/theme/001-divine-patroness.webp');
  assert.deepEqual(first(),{type:'play-dice-theme',target:'red',path:'/theme/001-divine-patroness.webp',index:0,delta:-1});
  trial.simple.rolls.red = simpleTrialRoll([6,1]);
  assert.equal(first().type,'trial-done');
  delete trial.simple;
  Object.assign(trial,{stage:'spoils',winner:'red'});
  room.game.helens = [{id:'take-me',owner:'blue'}];
  assert.deepEqual(first(),{type:'trial-take-spoil',id:'take-me'});
});

test('the reward distinguishes a depleted token bank even at equal total fame', () => {
  const result = {complete:true,win:[0.5,0.5],bank:[75,75],fame:[125,125]};
  const equal = fitness(result,0);
  result.bank = [100,50];
  assert.ok(fitness(result,0) > equal && fitness(result,1) < equal);
  result.complete = false;
  assert.equal(fitness(result,0),-1);
});

test('the exit estimate covers the whole board and Captain takes an available exit', () => {
  for (const {id} of gridNodes) assert.ok(exitNodes.has(id) ? exitTime[id] === 0 : exitTime[id] > 0, id);
  const room = {pieces:{red:normalizedNode(gridNodeById('1,3'))},storm:normalized(stormSites[0]),voyages:{},voyageInPlay:{},
    game:{phase:'voyage',turn:12,activePlayer:'red',voyageStage:'resolve',helens:[],players:{
      red:{cargo:[],themeHand:[],voyageHand:[],visitedPalaces:[]},
    }}};
  for (const card of voyageCards) {
    room.voyages.red = card.id;
    const path = room.voyageInPlay.red = '/voyage/01-'+card.id+'.webp';
    if (!reachableFor(room,'red').some(d => exitNodes.has(d.id))) continue;
    const [move] = rankedMoves(captainPlan(room,seat,0));
    assert.ok(exitNodes.has(move.node));
    room.game.voyageStage = 'select';
    room.game.players.red.voyageHand = [path];
    assert.deepEqual(captainCard(room,seat,captainWeights),{type:'commit-voyage',path});
    return;
  }
  assert.fail('expected at least one card to reach an exit');
});

test('a useful rope repairs damage and the bot waits for hospitality gifts before Night Attack', () => {
  const rope = {...giftCatalog.find(g => g.names.front === 'Rope'),id:'r',faceUp:true};
  const player = {cargo:[rope,{id:'d',kind:'damage',slot:'gift-3'}],themeHand:['/cards/theme/013-night-attack.webp']};
  const room = {game:{phase:'hospitality',turn:7,season:'winter',activePlayer:'red',encounterStep:'hosting',players:{red:player},
    encounter:{name:'Great Harvest',portPending:true,drawnGiftIds:['r'],drawPending:true},
    palaceChoice:'hospitality',palaceId:palaces.find(p => p.rank === 2).id}};
  assert.deepEqual(captainCargo(room,'red'),[{type:'repair-with-rope',id:'r',targetId:'d'}]);
  assert.equal(nightAttack(room,'red'),undefined);
  room.game.encounter.drawPending = false;
  assert.deepEqual(nightAttack(room,'red'),{type:'play-theme',path:player.themeHand[0]});
});

test('the Master Navigator rotates to reach an exit and then sails without rotating back', () => {
  const player = {cargo:[{kind:'expert',name:'Master Navigator',slot:'gift-2'}],themeHand:[],voyageHand:[]};
  const room = {pieces:{red:normalizedNode(gridNodeById('1,3'))},storm:normalized(stormSites[0]),voyages:{},voyageInPlay:{},
    game:{phase:'voyage',turn:12,activePlayer:'red',voyageStage:'resolve',helens:[],players:{red:player}}};
  for (const card of voyageCards) {
    room.voyages.red = card.id;
    room.voyageInPlay.red = '/voyage/01-'+card.id+'.webp';
    if (reachableFor(room,'red').some(d => exitNodes.has(d.id))) continue;
    const plan = captainPlan(room,seat,0);
    if (!plan.some(p => p.action.type === 'rotate-voyage' && p.bonus >= 500)) continue;
    const [rotate] = rankedMoves(plan);
    assert.equal(rotate.type,'rotate-voyage');
    player.voyageRotation = rotate.rotation;
    const [move] = rankedMoves(captainPlan(room,seat,0));
    assert.ok(exitNodes.has(move.node));
    return;
  }
  assert.fail('expected a card whose rotated winds are needed');
});

test('a fixed-hero tournament can measure play independently of draft preference', () => {
  const heroes = ['green','yellow'];
  const result = match(7347,[side,side],6000,heroes);
  assert.ok(result.complete);
  assert.deepEqual(result.heroes,heroes);
});

test('the simulator offers the same Helen spoil to every policy', () => {
  const sim = new SimGame({seed:215,hostBot:config,bots:[config]});
  for (let i = 0; sim.room.lobby.heroSelection && i < 2; i++) sim.step();
  assert.ok(!sim.room.lobby.heroSelection);
  const [victor,loser] = sim.room.lobby.seats.map(s => s.color);
  Object.assign(sim.game,{phase:'voyage',activePlayer:victor,trialMeeting:{
    players:[victor,loser],stage:'spoils',winner:victor,declined:[],others:[],route:['7,1'],
  },helens:[{id:'available',owner:loser,identity:'illusion'}]});
  const take = {type:'trial-take-spoil',id:'available'};
  assert.ok(sim.legalActions(0).some(a => a.type === take.type && a.id === take.id));
  assert.ok(sim.act(0,take));
  assert.equal(sim.game.helens[0].owner,victor);
});

test('training replays the same full game as the shipping bot without exploration', () => {
  for (const size of [2,3,4]) {
    const seed = 90100+size;
    const game = match(seed, Array(size).fill(side));
    const live = new SimGame({seed,hostBot:config,bots:Array(size-1).fill(config)});
    const choseExit = new Set();
    while (!live.complete && live.steps < 6000) {
      const step = live.step();
      assert.notEqual(step.kind,'idle');
      if (step.kind === 'action' && exitNodes.has(step.action.node)) choseExit.add(step.seat);
    }
    assert.ok(live.complete);
    assert.ok(game.complete);
    assert.equal(game.steps,live.steps);
    assert.deepEqual(game.fame,live.room.lobby.seats.map(s => playerFame(live.room,s.color)));
    live.room.lobby.seats.forEach(({color},i) => {
      assert.equal(game.counts[i].exitChoices,Number(choseExit.has(i)));
      assert.equal(game.counts[i].exits,Number(!!live.game.players[color].exitedBoard));
    });
    assert.deepEqual(game.bank, live.room.lobby.seats.map(({color}) =>
      (live.game.players[color].fameTokens ?? []).filter(origin => origin !== color).length * 25));
    assert.ok(game.counts.every(c => c.fuzzed === 0));
  }
});

test('strategic exploration is seeded, covers palace actions and plays simple trials', () => {
  const sides = Array(4).fill({...side,fuzz:0.45});
  const games = [90200,90201,90202,90203].map(seed => match(seed,sides));
  assert.deepEqual(match(90200,sides),games[0]);
  for (const name of ['fuzzed','sack','diplomacy','hospitality','challenges','fights'])
    assert.ok(games.some(g => g.counts.some(c => c[name] > 0)),name);
  assert.ok(games.every(g => g.complete));
});

test('the server resumes delegation after a tab wakes and ignores stale or malformed scores', async () => {
  const server = await startServer({env:{STORMY_DEV_TOOLS:'1', STORMY_BOT_DELAY:'0', STORMY_HISTORY_LIMIT:'12'}});
  try {
    const {id} = await (await fetch(server.url + '/room',{method:'POST'})).json();
    const {token} = await (await fetch(server.url + '/join',{method:'POST',body:JSON.stringify({room:id,name:'Host'})})).json();
    const socket = server.connect(`room=${id}&token=${token}&view=game-v3&captain=${captainVersion}`);
    await receive(socket);
    const requests = [];
    let waiting;
    const sender = (request,scores) => socket.send(JSON.stringify({type:'captain-scores',request,scores}));
    socket.on('message',raw => {
      const data = JSON.parse(raw);
      if (waiting && (data.view || data.patch)) {
        // The server has played the first draft pick on its own. The reply can only
        // signal readiness for the next pick, never apply the first one a second time.
        sender(waiting.request,scoreMoves(waiting.rows));
        waiting = undefined;
      }
      if (data.type !== 'captain-score') return;
      requests.push(data);
      if (requests.length === 1) { waiting = data; return; }
      sender(data.request-1,[]);
      sender(data.request,requests.length === 2 ? scoreMoves(data.rows) : [null]);
    });
    socket.send(JSON.stringify({type:'start-game',bots:[config,config,config],autoplay:true,hostBot:config,botDelay:0}));
    await waitFor(async () => {
      const state = await (await fetch(`${server.url}/api/state?room=${id}`,{headers:{Authorization:'Bearer '+token}})).json();
      return state.game?.turn >= 2;
    },{timeout:30000,interval:150,label:'Captain demo did not reach turn 2'});
    assert.equal(requests.length,3);
    for (const data of requests) {
      assert.deepEqual(Object.keys(data).sort(),['request','rows','type']);
      assert.ok(data.rows.length >= 2);
      for (const row of data.rows) for (const [key,value] of Object.entries(row))
        assert.ok(Object.hasOwn(captainWeights,key) && Number.isFinite(value));
    }
  } finally { await server.stop(); }
});

test('Evolutionary-Diplomacy selects the trained alliance policy in a mixed game', () => {
  const policy = 'Evolutionary-Diplomacy';
  const diplomat = normalizeBotConfig({policy});
  assert.equal(botLabel(diplomat), policy);
  assert.deepEqual(Object.keys(diplomacyWeights).sort(), [...keys].sort());
  const seed = 12345;
  const expected = match(seed, [{model:diplomacyWeights}, side, {model:diplomacyWeights}, side]);
  const live = new SimGame({seed, hostBot:diplomat, bots:[config, diplomat, config]});
  assert.equal(live.run(), 'complete');
  assert.equal(live.steps, expected.steps);
  assert.deepEqual(live.room.lobby.seats.map(s => playerFame(live.room,s.color)), expected.fame);
  assert.ok(diplomacyWeights.negotiate > captainWeights.negotiate);
});

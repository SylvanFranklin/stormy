import test from 'node:test';
import assert from 'node:assert/strict';
import { palaceMove, allyPayment } from '../src/captain-economy.ts';
import { SimGame } from '../sim.ts';
import { captainWeights } from '../src/captain-policy.ts';
import { normalized } from '../src/board-sites.ts';
import { palaceById } from '../src/palaces.ts';
import { giftCatalog } from '../src/gift-stacks.ts';
import { stackGifts } from '../src/gift-actions.ts';
import { tradeMove, oraclePurchase } from '../src/captain-trade.ts';
import { observeRoomAction } from '../src/bot.ts';
import { proposeUpkeepTrade, answerUpkeepTrade, flipUpkeepGift, moveUpkeepGift, tradeUpkeepGift, rollDiplomacy } from '../src/turn-game.ts';
import { payAllianceCard } from '../src/theme-cards.ts';
import { fameBreakdown } from '../src/fame.ts';
import cards from '../cards.json' with {type:'json'};

const weights = {...captainWeights, reserve:0, palaceFame:1, frontFace:0, garrison:0, commodity:0, merge:0, transfer:0, spend:0};
const gift = (name, area='circulating') => ({...giftCatalog.find(g => g.names.front === name),
  ...normalized(palaceById('sidon')), palaceArea:area, faceUp:true});
function room(boardGifts) {
  return {boardGifts, game:{turn:2, phase:'upkeep', activePlayer:'red', players:{red:{cargo:[],themeHand:[]}},
    alliances:{sidon:['red']}, upkeep:{stage:'generate',palaces:[{palaceId:'sidon',giftIds:Object.keys(boardGifts)}]}}};
}

test('learned defense and fame weights can prefer opposite faces without flip loops', () => {
  const r = room({a:{...gift('Nepenthe'),faceUp:false}});
  const defense = {...weights,garrison:10};
  assert.equal(palaceMove(r,'red',defense).slot,'stored');
  assert.equal(palaceMove(r,'red',weights).type,'flip-upkeep-gift');
  assert.ok(flipUpkeepGift(r,'a','red'));
  assert.equal(palaceMove(r,'red',weights).slot,'stored');
  assert.ok(moveUpkeepGift(r,'a','stored','red'));
  assert.equal(palaceMove(r,'red',weights),undefined);
});

test('a better gift can displace a lower-valued one at capacity and merging preserves board ids', () => {
  const r = room({a:gift('Music Girls','stored'), b:gift('Ostrich Egg','stored'), c:gift('Stone Scepter')});
  const release = palaceMove(r,'red',weights);
  assert.deepEqual(release,{type:'move-upkeep-gift',id:'b',slot:'circulating'});
  assert.ok(moveUpkeepGift(r,release.id,release.slot,'red'));
  assert.deepEqual(palaceMove(r,'red',weights),{type:'move-upkeep-gift',id:'c',slot:'stored'});
  assert.ok(moveUpkeepGift(r,'c','stored','red'));
  assert.equal(palaceMove(r,'red',weights),undefined);
  const pair = room({a:gift('Ostrich Egg','stored'),b:gift('Ostrich Egg')});
  const merge = palaceMove(pair,'red',{...weights,merge:10});
  assert.deepEqual(merge,{type:'stack-gifts',id:'b',targetId:'a'});
  assert.ok(stackGifts(pair,'b','a','red'));
  assert.equal(pair.boardGifts.a.components.length,2);
  assert.equal(palaceMove(pair,'red',weights),undefined);
});

test('only neighboring allies receive surplus and a stored transfer cannot bounce back', () => {
  const r = room({a:gift('Music Girls','stored'), b:gift('Ostrich Egg','stored'), c:gift('Stone Scepter')});
  Object.assign(r.game.upkeep,{stage:'trade',traders:['red'],trader:0});
  r.game.alliances.tyre=['blue'];
  assert.equal(palaceMove(r,'red',weights),undefined);
  r.game.alliances.tyre=['red'];
  const move = palaceMove(r,'red',weights);
  assert.deepEqual(move,{type:'trade-upkeep-gift',id:'c',palaceId:'tyre'});
  assert.ok(tradeUpkeepGift(r,move.id,move.palaceId,'red'));
  assert.equal(palaceMove(r,'red',weights),undefined);
  assert.equal(fameBreakdown(r,'red').allyGifts,12);
});

test('spending a nearby ally gift requires an eligible card and improves the diplomacy roll', () => {
  const r = room({a:gift('Stone Scepter','stored')});
  r.pieces={red:normalized(palaceById('tyre'))};
  r.decks={theme:{discard:[]},gifts:{discard:[]}};
  Object.assign(r.game,{phase:'hospitality',season:'autumn',encounterStep:'hosting',palaceId:'tyre',palaceChoice:'diplomacy',diplomacy:{}});
  const spend = {...weights,spend:20};
  assert.equal(allyPayment(r,'red',spend),undefined);
  r.game.players.red.themeHand.push(cards.theme.find(path=>path.endsWith('-knowledge-sharing.webp')));
  assert.equal(allyPayment(r,'red',weights),undefined);
  const move = allyPayment(r,'red',spend);
  assert.equal(move.type,'pay-alliance-card');
  assert.ok(payAllianceCard(r,move.path,move.giftIds,undefined,move.selections));
  assert.equal(allyPayment(r,'red',spend),undefined);
  assert.ok(rollDiplomacy(r,[],()=>1));
  assert.equal(r.game.diplomacy.spent,5);
  assert.equal(r.boardGifts.a,undefined);
});

function tradingRoom() {
  const r = room({a:gift('Stone Scepter'),b:{...gift('Ostrich Egg','stored'),...normalized(palaceById('tyre'))}});
  r.game.players.blue={cargo:[],themeHand:[]};
  r.game.alliances.tyre=['blue'];
  Object.assign(r.game.upkeep,{stage:'trade',traders:['red','blue'],trader:0});
  r.lobby={seats:[{color:'red',bot:true},{color:'blue',bot:true}]};
  return r;
}

test('both bots independently approve a beneficial swap and exchange the actual goods', () => {
  const r=tradingRoom(), [red,blue]=r.lobby.seats;
  const action=tradeMove(r,red,weights);
  assert.equal(action.type,'propose-upkeep-trade');
  assert.ok(proposeUpkeepTrade(r,'red',action.offer));
  assert.equal(tradeMove(r,blue,weights).choice,'accept');
  assert.ok(answerUpkeepTrade(r,'blue',true));
  assert.equal(fameBreakdown(r,'red').allyGifts,3);
  assert.equal(fameBreakdown(r,'blue').allyGifts,5);
});

test('a declined offer is not repeated, and a bot refuses to give away its stored gift', () => {
  const r=tradingRoom(), [red,blue]=r.lobby.seats;
  const action=tradeMove(r,red,weights);
  assert.ok(proposeUpkeepTrade(r,'red',action.offer));
  observeRoomAction(r,'red',action);
  assert.ok(answerUpkeepTrade(r,'blue',false));
  assert.equal(tradeMove(r,red,weights),undefined);
  assert.ok(proposeUpkeepTrade(r,'red',{...action.offer,give:[]}));
  assert.equal(tradeMove(r,blue,weights).choice,'decline');
});

test('the Oracle uses theme credit and avoids overspending or drawing with a full hand', () => {
  const r=room({});
  Object.assign(r.game,{phase:'hospitality',encounterStep:'oracle'});
  const offer = (id,fame,credit) => ({id,front:id,faceUp:true,slot:'gift-1',fame:{front:fame},themeFame:{front:credit}});
  r.game.players.red.cargo=[offer('expensive',5,3),offer('a',1,1),offer('b',1,2)];
  const buy = oracle => oraclePurchase(r,{color:'red'},{...weights,oracle});
  assert.equal(buy(1),undefined);
  assert.deepEqual(buy(6),{type:'choose-oracle',choice:'theme',giftIds:['a','b']});
  r.game.players.red.themeHand=Array(7).fill('card');
  assert.equal(buy(100),undefined);
});

test('a matching ship and palace gift can jointly fund an otherwise impossible alliance roll', () => {
  const r=room({a:gift('Ostrich Egg','stored')});
  r.pieces={red:normalized(palaceById('tyre'))};
  r.decks={theme:{discard:[]},gifts:{discard:[]}};
  Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'tyre',palaceChoice:'diplomacy',diplomacy:{}});
  r.game.players.red.themeHand.push(cards.theme.find(path=>path.endsWith('-knowledge-sharing.webp')));
  r.game.players.red.cargo=[{...gift('Stone Scepter'),id:'ship',slot:'gift-2'}];
  const move=allyPayment(r,'red',{...weights,spend:30});
  assert.deepEqual(move.giftIds,['ship']);
  assert.equal(move.selections[0].rootId,'a');
  assert.ok(payAllianceCard(r,move.path,move.giftIds,undefined,move.selections));
  assert.ok(rollDiplomacy(r,[],()=>1));
  assert.equal(r.game.diplomacy.spent,8);
  assert.equal(r.boardGifts.a,undefined);
  assert.equal(r.game.players.red.cargo.length,0);
});

test('a live diplomacy lineup completes swaps, purchases and paid rolls in the simulator', () => {
  const bot = {policy:'Evolutionary-Diplomacy'};
  const sim = new SimGame({seed:16,hostBot:bot,bots:[bot,bot,bot]});
  const accepted = new Set();
  let swaps = 0;
  while (!sim.complete && sim.steps < 6000) {
    const move = sim.step();
    assert.notEqual(move.kind,'idle');
    if (move.action?.type === 'propose-upkeep-trade') {
      const key = [sim.game.turn,move.seat].join('/');
      assert.ok(!accepted.has(key));
      accepted.add(key);
    }
    if (move.action?.type === 'answer-upkeep-trade' && move.action.choice === 'accept') swaps++;
  }
  assert.ok(sim.complete && swaps > 0);
  assert.deepEqual(sim.errors,[]);
  assert.equal(sim.commerce.reduce((sum,row) => sum + row.trades,0),swaps);
  assert.ok(sim.commerce.some(row => row.purchases && row.paidRolls));
});

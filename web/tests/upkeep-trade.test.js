import { test } from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../cards.json' with {type:'json'};
import gifts from '../gifts.json' with {type:'json'};
import { initializeTurnGame, adminSetPhase, themeSchedule, finishUpkeep, flipUpkeepGift, tradeUpkeepGift, proposeUpkeepTrade, answerUpkeepTrade, cancelUpkeepTrade, moveUpkeepGift } from '../src/turn-game.ts';
import { tradeNeighbors, tradePartners, upkeepTraders, resolveTradeSelection } from '../src/upkeep-trade.ts';
import { upkeepController, upkeepEntry } from '../src/game-state.ts';
import { palaceById } from '../src/palaces.ts';
import { atPalace } from '../src/palace-gifts.ts';

function room() {
  const decks=Object.fromEntries(['winter','spring','summer','autumn'].map(season=>[`voyage-${season}`,{draw:catalog.voyage.filter(p=>p.includes(`-${season}-`)),discard:[]}]));
  const heavy=gifts.filter(g=>g.names?.front!=='Rats' && g.weights.front!=='light' && g.weights.back!=='light');
  decks.gifts={draw:Array.from({length:40},(_,i)=>({...heavy[i%heavy.length]})),discard:[]}; decks.hospitality={draw:[...catalog.hospitality],discard:[]}; decks.theme={draw:[...catalog.theme],discard:[]};
  const r={decks,voyages:{},voyageInPlay:{},storm:{x:1204/1829,y:302/1225}}; initializeTurnGame(r);
  r.game.playerOrder=['blue','red'];
  r.game.players.red={voyageHand:[],themeHand:[],cargo:[],voyageSeas:[],voyageThemePending:true};
  r.game.alliances={byblos:['blue'],sidon:['blue'],tyre:['red']};
  return r;
}
const at=(r,palaceId)=>Object.keys(r.boardGifts).filter(id=>atPalace(r.boardGifts[id],palaceById(palaceId)));

test('trade neighbors share a land region or a sea, not merely a land border', () => {
  assert.ok(tradeNeighbors('sidon','tyre'));        // Phoenicia
  assert.ok(tradeNeighbors('kition','ashdod'));     // Pelagos Tyron
  assert.ok(tradeNeighbors('ugarit','enkomi'));     // shared shore
  assert.equal(tradeNeighbors('awarna','ura'),false); // Lukka borders Hatti, different seas
  assert.equal(tradeNeighbors('sidon','sidon'),false);
});

test('the host setting makes both Cyprus halves one trade region', () => {
  assert.equal(tradeNeighbors('lapethos','paphos'),false); // Cyprus North and South, different seas
  assert.ok(tradeNeighbors('lapethos','paphos',{cyprusOneRegion:true}));
  assert.equal(tradeNeighbors('lapethos','byblos',{cyprusOneRegion:true}),false);
});

test('allies generate gifts privately and at once, then trade in turn order with consent across heroes', () => {
  const r=room();
  assert.ok(adminSetPhase(r,'upkeep'));
  assert.equal(r.game.upkeep.stage,'generate');
  // Both heroes manage their own palaces simultaneously; red may finish first.
  assert.equal(upkeepEntry(r.game,'blue').palaceId,'byblos'); assert.equal(upkeepEntry(r.game,'red').palaceId,'tyre');
  const redGift=upkeepEntry(r.game,'red').giftIds[0];
  assert.equal(flipUpkeepGift(r,redGift,'blue'),false);
  assert.ok(flipUpkeepGift(r,redGift,'red'));
  assert.ok(finishUpkeep(r,'red')); assert.equal(finishUpkeep(r,'red'),false);
  assert.ok(finishUpkeep(r,'blue')); assert.equal(upkeepEntry(r.game,'blue').palaceId,'sidon');
  assert.equal(r.game.upkeep.stage,'generate');
  assert.ok(finishUpkeep(r,'blue'));
  assert.equal(r.game.upkeep.stage,'trade'); assert.deepEqual(r.game.upkeep.traders,['blue','red']);
  assert.equal(r.game.activePlayer,'blue'); assert.equal(themeSchedule(r.game),'trade');
  assert.equal(upkeepController(r.game),'blue');
  assert.deepEqual(tradePartners(r.game,'sidon').map(p=>p.id).sort(),['byblos','tyre']);

  // Blue moves a gift freely between their own neighboring allies; red must wait.
  const [sidonGift]=at(r,'sidon');
  assert.equal(tradeUpkeepGift(r,sidonGift,'byblos','red'),false);
  assert.ok(tradeUpkeepGift(r,sidonGift,'byblos','blue'));
  assert.ok(at(r,'byblos').includes(sidonGift));
  assert.equal(tradeUpkeepGift(r,at(r,'tyre')[0],'byblos','blue'),false);

  // A trade with another hero's ally needs that hero's consent.
  const give=[at(r,'sidon')[0]], take=[at(r,'tyre')[0]];
  assert.equal(proposeUpkeepTrade(r,'blue',{fromPalace:'sidon',toPalace:'tyre',give:[],take:[]}),false);
  assert.equal(proposeUpkeepTrade(r,'blue',{fromPalace:'sidon',toPalace:'tyre',give:take,take:give}),false);
  assert.ok(proposeUpkeepTrade(r,'blue',{fromPalace:'sidon',toPalace:'tyre',give,take}));
  assert.equal(upkeepController(r.game),'red');
  assert.equal(finishUpkeep(r,'blue'),false); assert.equal(tradeUpkeepGift(r,at(r,'sidon')[0],'byblos','blue'),false);
  assert.ok(answerUpkeepTrade(r,'red',false));
  assert.ok(at(r,'sidon').includes(give[0])); assert.ok(at(r,'tyre').includes(take[0]));
  assert.ok(proposeUpkeepTrade(r,'blue',{fromPalace:'sidon',toPalace:'tyre',give,take}));
  assert.equal(answerUpkeepTrade(r,'blue',true),false);
  assert.ok(answerUpkeepTrade(r,'red',true));
  assert.ok(at(r,'tyre').includes(give[0])); assert.ok(at(r,'sidon').includes(take[0]));
  assert.ok(proposeUpkeepTrade(r,'blue',{fromPalace:'sidon',toPalace:'tyre',give:[at(r,'sidon')[0]],take:[]}));
  assert.equal(cancelUpkeepTrade(r,'red'),false); assert.ok(cancelUpkeepTrade(r,'blue'));

  // Traders still choose what their allies keep, but only at their own palaces.
  const tyreGift=at(r,'tyre')[0];
  assert.equal(moveUpkeepGift(r,tyreGift,'circulating','blue'),false);
  assert.ok(moveUpkeepGift(r,at(r,'sidon')[0],'circulating','blue'));

  assert.ok(proposeUpkeepTrade(r,'blue',{fromPalace:'sidon',toPalace:'tyre',give:[at(r,'sidon')[0]],take:[]}));
  assert.equal(themeSchedule(r.game),null); assert.ok(cancelUpkeepTrade(r,'blue'));
  assert.ok(finishUpkeep(r,'blue')); assert.equal(upkeepController(r.game),'red'); assert.equal(r.game.activePlayer,'red');
  const selection=resolveTradeSelection(r,'red',{});
  assert.equal(selection.mine.id,'tyre'); assert.equal(selection.ownPartner,false);
  r.game.activePlayer='red'; r.game.upkeep.turnPlayer='blue';
  assert.ok(finishUpkeep(r,'red'));
  assert.notEqual(r.game.phase,'upkeep'); assert.equal(r.game.activePlayer,'blue');
  assert.ok(Object.values(r.boardGifts).every(gift=>gift.palaceArea==='stored'));
});

test('trade is skipped when no allies neighbor one another', () => {
  const r=room(); r.game.alliances={'house-of-mopsos':['blue'],nerabos:['red']};
  assert.deepEqual(upkeepTraders(r.game),[]);
  assert.ok(adminSetPhase(r,'upkeep'));
  assert.ok(finishUpkeep(r,'blue')); assert.ok(finishUpkeep(r,'red'));
  assert.notEqual(r.game.phase,'upkeep');
});

test('saved upkeep resumes generation where the shared palace index left off', () => {
  const r=room(); assert.ok(adminSetPhase(r,'upkeep'));
  const upkeep=r.game.upkeep; delete upkeep.stage; delete upkeep.cursors; delete upkeep.ready;
  upkeep.index=upkeep.palaces.findIndex(entry=>entry.palaceId==='sidon');
  initializeTurnGame(r);
  assert.equal(r.game.upkeep.stage,'generate'); assert.equal(r.game.upkeep.index,undefined);
  assert.equal(upkeepEntry(r.game,'blue').palaceId,'sidon'); assert.equal(upkeepEntry(r.game,'red').palaceId,'tyre');
});

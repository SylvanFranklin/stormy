import { helenPalaces, helenStartPalaces } from '../src/helen-setup.ts';
import { playerFame } from '../src/fame.ts';
import { turnOrder, playerHasTurn } from '../src/game-state.ts';
import { voyageCardPriority } from '../src/voyage.ts';
import { rumorsLooksRemaining } from '../src/rumors-of-helen.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../cards.json' with {type:'json'};
import gifts from '../gifts.json' with {type:'json'};
import experts from '../experts.json' with {type:'json'};
import { existsSync } from 'node:fs';
import palaces from '../src/palaces.json' with {type:'json'};
import hospitality from '../src/hospitality-data.json' with {type:'json'};
import { marketCount } from '../src/harbor-market.ts';
import { finishStormArrival, completeStormArrival, finishShipwreck } from '../src/storm-resolution.ts';
import { nextStormSite } from '../src/storm-cycle.ts';
import { seaAt, detectStorm, shipWater } from '../src/storm-resolution.ts';
import { palaceGeography } from '../src/palaces.ts';
import { gridNodeById, gridNodes } from '../src/voyage.ts';
import { boardSize, startSites } from '../src/board-sites.ts';
import { discardExcessTheme, playThemeCard } from '../src/theme-cards.ts';
import { voyageFinishing } from '../src/game-state.ts';
import { discardArrivalTheme, settleInterVoyageWindow } from '../src/turn-game.ts';
import { syncExpertHospitality, initializeTurnGame, finishHelenYear, selectEscapeHelen, beginGame, finishStartingCargo, finishPreVoyage, finishInterVoyage, skipInterVoyage, commitVoyage, handoffVoyage as handoffVoyageNow, finishVoyage, consumeInterruptedVoyage, arriveAtPalace, drawArrivalThemes, finishUpkeep, flipUpkeepGift, moveUpkeepGift, publicRoom, adminCycleSeason, adminSetPhase, playVoyage, finishMovement, passVoyage, canMoveShip, chooseStormOrder, choosePalaceAction, setPalaceStatus, addPalaceGift, rollDiplomacy, finishDiplomacy, rollSack, drawSackGifts, adjustPalaceDie, rerollPalaceDice, loadSackDamage, finishSack, drawHospitality, drawHospitalityGifts, rollWaylaid, applyWaylaidDamage, chooseHostage, payHostage, applyHostageDamage, departPort, finishLoadingGifts, exchangeEliteMerchant, finishEliteMerchant, resolveVariable, finishHospitality, chooseUsefulContact, chooseKotharsGift, useAsaminthos, dedicateGift, revealHelens, swapHelens, finishHelen, finishEncounter, finishEncounterAndContinue, startHelenLook, lookAtHelen, finishHelenLook, chooseOracle, repairShip, drawRepairDelay, nextTurn, flipCargo, moveCargo, transferCargo } from '../src/turn-game.ts';
import {  } from '../src/ship-slots.ts';
import { asyncEncounterView, enterAsyncEncounter, settleAsyncEncounters } from '../src/async-encounters.ts';
// Most flows confirm a finished voyage straight away; the pause itself has its own test.
function handoffVoyage(r) { const color=r.game.activePlayer, ok=handoffVoyageNow(r); return voyageFinishing(r.game) ? finishVoyage(r) : r.game.players[color]?.voyageFinishPending ? finishVoyage(r,color) : ok; }

function room(lobby) {
  const decks = Object.fromEntries(['winter','spring','summer','autumn'].map(season => [`voyage-${season}`,{draw:catalog.voyage.filter(p=>p.includes(`-${season}-`)),discard:[]}]));
  // Rats must be loaded by hand; tests that need them put them in the draw pile.
  decks.gifts={draw:gifts.filter(g=>g.names?.front!=='Rats').map(g=>({...g})),discard:[]}; decks.hospitality={draw:[...catalog.hospitality],discard:[]}; decks.theme={draw:[...catalog.theme],discard:[]};
  const room={lobby,decks, voyages:{},voyageInPlay:{},storm:{x:1204/1829,y:302/1225}}; initializeTurnGame(room); return room;
}
// These encounter-specific tests use spring to isolate their printed effects.
function clearHelenAt(r, palaceId) { r.game.helens=r.game.helens.filter(token=>token.palaceId!==palaceId); }
function springRoom(lobby) { const r=room(lobby); r.game.season='spring'; return r; }
function completeLook(r) { if(r.game.helenLook) { const token=r.game.helens.find(t=>!t.owner && t.palaceId); assert.ok(lookAtHelen(r,token.id)); assert.ok(finishHelenLook(r)); } }
function card(name) { return Object.entries(hospitality).find(([,v])=>v.name===name)[0]; }
function arrive(room, hospitalityName='Chief Herald') { room.decks.hospitality.draw=[card(hospitalityName)]; const p=room.game.players.blue.voyageHand[0]; assert.ok(playVoyage(room,p)); finishMovement(room,{id:'12,5'}); assert.equal(room.game.phase,'hospitality'); assert.equal(room.game.encounter,null); assert.ok(drawArrivalThemes(room)); assert.ok(choosePalaceAction(room,'hospitality')); assert.equal(room.game.encounter.name,hospitalityName); }

test('finishing gift loading advances a completed hospitality encounter to Helen', () => {
  const r=room(); arrive(r, 'Chief Herald');
  assert.ok(drawHospitalityGifts(r));
  assert.ok(finishLoadingGifts(r));
  assert.equal(r.game.encounter.portPending, false);
  assert.equal(r.game.encounterStep, 'helen');
});

test('Wrath of Baal moves and reverses the storm at every palace and draws rank plus one', () => {
  for (const palace of palaces) {
    for (const reversed of [false,true]) {
      const r=springRoom();
      Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:palace.id,palaceChoice:'hospitality',stormReversed:reversed});
      r.pieces.blue={x:palace.x/boardSize.width,y:palace.y/boardSize.height};
      r.decks.hospitality.draw=[card('Wrath of Baal')];
      assert.ok(drawHospitality(r));
      const sea=palaceGeography[palace.id].seas[0] || (palace.id==='nerabos' ? 'issikon-pelagos' : 'aigyption-pelagos');
      assert.equal(seaAt(r.storm),sea,palace.name);
      assert.equal(r.game.stormReversed,!reversed);
      assert.equal(detectStorm(r),false);
      assert.equal(r.game.encounter.requested,palace.rank+1);
      assert.ok(drawHospitalityGifts(r));
      assert.equal(r.game.encounter.drawn,palace.rank+1);
    }
  }
});

test('a ship leaving a palace into the sea occupied by Wrath of Baal encounters the storm', () => {
  const r=room(), palace=palaces.find(p=>p.id==='ugarit');
  Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:palace.id,palaceChoice:'hospitality'});
  r.pieces.blue={x:palace.x/boardSize.width,y:palace.y/boardSize.height};
  r.decks.hospitality.draw=[card('Wrath of Baal')]; assert.ok(drawHospitality(r));
  const node=gridNodeById('18,5'); r.pieces.blue={x:node.x/boardSize.width,y:node.y/boardSize.height};
  assert.ok(detectStorm(r)); assert.equal(r.game.stormEncounter.sea,'pelagos-tyron');
});

test('Nepenthe grants two extra gifts and two Delay cards without healing', () => {
  const r=springRoom({seats:[{color:'blue'},{color:'red'}],solo:false});
  Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos',activePlayer:'blue'});
  r.game.players.blue.cargo.push({id:'hurt',kind:'damage',front:'/assets/tokens/damage.webp',slot:'gift-1'});
  r.decks.hospitality.draw=[card('Nepenthe')];
  assert.ok(choosePalaceAction(r,'hospitality'));
  assert.ok(r.game.players.blue.cargo.some(g=>g.id==='hurt'));
  assert.equal(r.game.players.blue.nextVoyageDelays,2); assert.equal(r.game.players.blue.nextVoyageTwoCards,undefined);
  assert.equal(r.game.players.red.nextVoyageDelays,undefined);
  assert.equal(r.game.encounter.requested,r.game.encounter.rank+3);
  assert.ok(drawHospitalityGifts(r)); assert.equal(r.game.encounter.drawn,r.game.encounter.rank+3);
});
test('New Ship discards all damage and takes Master Shipwork from the Theme Deck or another player', () => {
  const shipwork=catalog.theme.find(path=>path.endsWith('-master-shipwork.webp'));
  for (const source of ['deck','hand','play','none']) {
    const r=room({seats:[{color:'blue'},{color:'red'}],solo:false});
    Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos',activePlayer:'blue'});
    const blue=r.game.players.blue, red=r.game.players.red;
    blue.cargo=[{id:'hurt',kind:'damage',slot:'gift-1'},{id:'staged',kind:'damage'},{id:'keep',kind:'gift',slot:'gift-2'}];
    red.cargo=[{id:'other',kind:'damage',slot:'gift-1'}];
    blue.themeHand=[]; red.themeHand=source==='hand' ? [shipwork] : [];
    if (source==='play') red.masterShipwork=shipwork;
    r.decks.theme={draw:source==='deck' ? ['/cards/theme/top.webp',shipwork] : ['/cards/theme/top.webp'],discard:[]};
    r.decks.hospitality.draw=[card('New Ship')]; assert.ok(choosePalaceAction(r,'hospitality'));
    assert.deepEqual(blue.cargo.map(g=>g.id),['keep']); assert.equal(red.cargo[0].id,'other');
    assert.ok(drawHospitalityGifts(r));
    assert.deepEqual(blue.themeHand,source==='none' ? [] : [shipwork],source);
    assert.deepEqual(red.themeHand,[]); assert.equal(red.masterShipwork,undefined);
    assert.deepEqual(r.decks.theme.draw,['/cards/theme/top.webp']);
    assert.ok(r.game.encounter.portPending);
  }
});
test('Old Windbag draws two theme cards, enforces the hand limit, and awards hospitality gifts', () => {
  const r=springRoom({seats:[{color:'blue'},{color:'red'}],solo:false});
  Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos',activePlayer:'blue'});
  const hand=r.game.players.blue.themeHand=Array(6).fill('/cards/theme/other.webp');
  const other=[...r.game.players.red.themeHand];
  r.decks.theme={draw:['/cards/theme/first.webp'],discard:['/cards/theme/second.webp']};
  r.decks.hospitality.draw=[card('Old Windbag')];
  assert.ok(choosePalaceAction(r,'hospitality'));
  assert.deepEqual(hand.slice(-2),['/cards/theme/first.webp','/cards/theme/second.webp']);
  assert.deepEqual(r.game.players.red.themeHand,other);
  assert.equal(r.game.players.blue.themeDiscardPending,true);
  assert.equal(r.game.encounter.requested,r.game.encounter.rank+1);
  assert.equal(finishHospitality(r),false);
  assert.ok(discardExcessTheme(r,0)); assert.equal(hand.length,7);
  assert.ok(drawHospitalityGifts(r)); assert.equal(r.game.encounter.drawn,r.game.encounter.rank+1);
  assert.equal(drawHospitalityGifts(r),false); assert.equal(hand.length,7);
  assert.ok(departPort(r)); assert.ok(finishHospitality(r));
});

test('Old Windbag draws only available theme cards when the deck is exhausted', () => {
  for (const cards of [[],['/cards/theme/only.webp']]) {
    const r=room(); Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos'});
    r.decks.theme={draw:[...cards],discard:[]}; r.decks.hospitality.draw=[card('Old Windbag')];
    assert.ok(choosePalaceAction(r,'hospitality'));
    assert.deepEqual(r.game.players.blue.themeHand,cards);
    assert.equal(r.game.players.blue.nextVoyageDelays,2);
    assert.ok(drawHospitalityGifts(r));
  }
});

test('Old Windbag gives only its recipient two Delay cards, including after reload', () => {
  const r=room({seats:[{color:'blue'},{color:'red'}],solo:false});
  Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos',activePlayer:'blue'});
  r.game.players.blue.nextVoyageDelays=1;
  r.decks.hospitality.draw=[card('Old Windbag')];
  assert.ok(choosePalaceAction(r,'hospitality'));
  assert.equal(r.game.players.blue.nextVoyageDelays,3); assert.equal(r.game.players.blue.nextVoyageTwoCards,undefined);
  assert.equal(r.game.players.red.nextVoyageDelays,undefined);
  const saved=structuredClone(r); initializeTurnGame(saved);
  assert.equal(saved.game.players.blue.nextVoyageDelays,3);
});
const themeSearches=[["Sea God Festival",'-sea-god.webp'],['Queen of Heaven','-divine-patroness.webp'],["Kinnaru's Gift",'-kinyras.webp'],['Storm God Festival','-will-of-zeus.webp']];
test('theme search hospitality takes its card from the draw pile with the gifts and enforces the hand limit', () => {
  for (const [name,suffix] of themeSearches) {
    const r=room(), found=catalog.theme.find(path=>path.endsWith(suffix));
    Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos'});
    const hand=r.game.players.blue.themeHand=Array(7).fill('/cards/theme/other.webp');
    r.decks.theme={draw:['/cards/theme/other.webp',found,'/cards/theme/top.webp'],discard:[]};
    r.decks.hospitality.draw=[card(name)];
    assert.ok(choosePalaceAction(r,'hospitality')); assert.equal(hand.length,7,name);
    assert.ok(drawHospitalityGifts(r));
    assert.equal(hand.at(-1),found,name); assert.deepEqual(r.decks.theme.draw,['/cards/theme/other.webp','/cards/theme/top.webp']);
    assert.ok(departPort(r)); assert.equal(finishHospitality(r),false); assert.ok(discardExcessTheme(r,7));
    assert.equal(hand.length,7); assert.ok(finishHospitality(r),name);
  }
});

test('theme search hospitality draws a fallback when its card is absent, including an empty deck', () => {
  for (const [name,suffix] of themeSearches) for (const draw of [['/cards/theme/other.webp'],[]]) {
    const r=room(), found=catalog.theme.find(path=>path.endsWith(suffix));
    Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos'});
    r.decks.theme={draw:[...draw],discard:[found]}; r.decks.hospitality.draw=[card(name)];
    assert.ok(choosePalaceAction(r,'hospitality')); assert.ok(drawHospitalityGifts(r));
    assert.equal(r.game.players.blue.themeHand.at(-1),draw.length ? draw[0] : found,name);
    if (draw.length) assert.deepEqual(r.decks.theme.discard,[found]);
  }
});

test('Wise Elder draws three theme cards and enforces the hand limit', () => {
  const r=room();
  Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos'});
  const hand=r.game.players.blue.themeHand=Array(6).fill('/cards/theme/other.webp');
  r.decks.theme={draw:['/cards/theme/a.webp','/cards/theme/b.webp','/cards/theme/c.webp','/cards/theme/d.webp'],discard:[]};
  r.decks.hospitality.draw=[card('Wise Elder')];
  assert.ok(choosePalaceAction(r,'hospitality'));
  assert.equal(hand.length,9); assert.equal(r.decks.theme.draw.length,1);
  assert.equal(finishHospitality(r),false); assert.ok(discardExcessTheme(r,0)); assert.ok(discardExcessTheme(r,0));
  assert.equal(hand.length,7); assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r)); assert.ok(finishHospitality(r));
});
test('Wise Elder reshuffles theme discards when the draw pile runs out', () => {
  const r=room();
  Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos'});
  r.decks.theme={draw:['/cards/theme/a.webp'],discard:['/cards/theme/b.webp']};
  r.decks.hospitality.draw=[card('Wise Elder')];
  assert.ok(choosePalaceAction(r,'hospitality'));
  assert.deepEqual([...r.game.players.blue.themeHand].sort(),['/cards/theme/a.webp','/cards/theme/b.webp']);
});

test('palace visits prevent repeat hospitality for that player', () => {
  const r=room({seats:[{color:'blue'},{color:'red'}],solo:false});
  const palace=palaces[0], other=palaces[1];
  r.game.roundPhase='encounter'; r.game.activePlayer='blue';
  r.game.players.blue.voyageThemePending=false; r.game.players.red.voyageThemePending=false;
  arriveAtPalace(r,palace);
  assert.deepEqual(r.game.players.blue.visitedPalaces,[palace.id]);
  assert.equal(r.game.palacePreviouslyVisited,false);
  assert.ok(choosePalaceAction(r,'diplomacy'));
  arriveAtPalace(r,palace);
  assert.equal(r.game.palacePreviouslyVisited,true);
  assert.equal(choosePalaceAction(r,'hospitality'),false);
  r.game.palaceChoice='hospitality';
  assert.equal(drawHospitality(r),false);
  assert.equal(r.game.encounter,null);
  arriveAtPalace(r,other);
  assert.ok(choosePalaceAction(r,'hospitality'));
  r.game.activePlayer='red'; arriveAtPalace(r,palace);
  assert.equal(r.game.palacePreviouslyVisited,false);
  assert.ok(choosePalaceAction(r,'hospitality'));
});

test('Gift to the Gods requires one most valuable individual gift after loading', () => {
  const r=room(); arrive(r,'Gift to the Gods');
  const cargo=r.game.players.blue.cargo;
  const low={front:'/fixtures/low',back:'/fixtures/low-back',weights:{front:'heavy',back:'heavy'},fame:{front:1,back:1}};
  const high={front:'/fixtures/high',back:'/fixtures/high-back',weights:{front:'heavy',back:'heavy'},fame:{front:3,back:3}};
  cargo.splice(0,cargo.length,{...low,id:'low',slot:'gift-4',faceUp:false},{...high,id:'high',slot:'gift-5',faceUp:false});
  assert.equal(dedicateGift(r,['high']),false);
  assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r));
  assert.equal(finishHospitality(r),false);
  assert.equal(choosePalaceAction(r,'sack',true),false);
  assert.equal(dedicateGift(r,['low']),false);
  assert.equal(dedicateGift(r,['low','high']),false);
  const saved=structuredClone(r);
  assert.ok(dedicateGift(saved,['high']));
  assert.equal(saved.decks.gifts.discard.at(-1).front,high.front);
  assert.equal(saved.game.players.blue.cargo.some(g=>g.id==='high'),false);
  assert.equal(dedicateGift(saved,['low']),false);
  assert.ok(finishHospitality(saved));
});

test('Gift to the Gods handles stacked pieces and empty cargo', () => {
  const r=room(); arrive(r,'Gift to the Gods');
  r.decks.gifts.draw=[]; r.decks.gifts.discard=[];
  assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r));
  const cargo=r.game.players.blue.cargo; cargo.splice(0,cargo.length);
  const stackable=gifts.find(g=>g.stacking?.back && g.names?.front!=='Rats');
  const a={...stackable,id:'a',faceUp:false}, b={...stackable,id:'b',faceUp:false};
  cargo.push({...a,slot:'gift-1',components:[a,b]});
  assert.equal(dedicateGift(r,['a']),false);
  assert.ok(dedicateGift(r,['parts:[["a","b"]]']));
  assert.equal(cargo[0].id,'a'); assert.ok(finishHospitality(r));
  const empty=room(); arrive(empty,'Gift to the Gods');
  empty.decks.gifts.draw=[]; empty.decks.gifts.discard=[];
  assert.ok(drawHospitalityGifts(empty)); assert.ok(departPort(empty));
  assert.ok(finishHospitality(empty));
});

test('Favorable Omen draws two theme cards and privately examines one palace Helen after gifts', () => {
  const r=room();
  r.game.players.blue.themeHand=['a','b','c','d','e','f'];
  r.decks.theme={draw:['new'],discard:['reshuffled']};
  Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos'});
  r.game.helens=[{id:'palace',identity:'helen',palaceId:'ura'},{id:'other',identity:'illusion',palaceId:'thebes'},{id:'ship',identity:'princess-1',owner:'blue'}];
  r.decks.hospitality.draw=[card('Favorable Omen')];
  assert.ok(choosePalaceAction(r,'hospitality'));
  assert.deepEqual(r.game.players.blue.themeHand.slice(-2),['new','reshuffled']);
  assert.equal(r.game.encounter.requested,3);
  assert.equal(finishHospitality(r),false);
  assert.ok(discardExcessTheme(r,0)); assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r));
  assert.ok(finishHospitality(r)); assert.equal(r.game.helenLook.source,'hospitality-omen');
  assert.equal(r.game.helenLook.card,card('Favorable Omen'));
  assert.equal(finishHelenLook(r),false); assert.equal(lookAtHelen(r,'ship'),null);
  assert.equal(lookAtHelen(r,'other').identity,'illusion');
  assert.equal(lookAtHelen(r,'palace'),null);
  assert.equal(publicRoom(r).game.helens.find(token=>token.id==='other').identity,undefined);
  const saved=structuredClone(r); assert.ok(finishHelenLook(saved)); assert.equal(saved.game.encounterStep,'helen');
});

test('Favorable Omen continues when no palace Helen is available', () => {
  const r=room(); arrive(r,'Favorable Omen'); r.game.helens=[];
  assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r)); assert.ok(finishHospitality(r));
  assert.equal(r.game.helenLook,null); assert.equal(r.game.encounterStep,'helen');
});

test('Rumors of Helen variants allow one private look per listed region after gifts', () => {
  for (const [path,first,second,outside] of [
    ['/cards/hospitality/026-rumors-of-helen.webp','ura','ugarit','tyre'],
    ['/cards/hospitality/027-rumors-of-helen.webp','tyre','ashdod','ugarit'],
    ['/cards/hospitality/028-rumors-of-helen.webp','libya','thebes','tyre'],
  ]) {
    const r=room(); r.decks.hospitality.draw=[path];
    Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos'});
    assert.ok(choosePalaceAction(r,'hospitality')); assert.equal(r.game.encounter.requested,2);
    r.game.helens=[{id:'first',identity:'helen',palaceId:first},{id:'second',identity:'princess-1',palaceId:second},
      {id:'north',identity:'princess-2',palaceId:'lapethos'},{id:'south',identity:'princess-3',palaceId:'paphos'},
      {id:'outside',identity:'illusion',palaceId:outside},{id:'ship',identity:'helen',owner:'blue'}];
    assert.equal(finishHospitality(r),false); assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r));
    assert.ok(finishHospitality(r)); assert.equal(r.game.helenLook.source,'hospitality-rumors');
    assert.equal(r.game.helenLook.card,path); assert.equal(r.game.helenLook.remaining,3); assert.equal(rumorsLooksRemaining(r.game.helenLook),3);
    assert.equal(finishHospitality(r),false); assert.equal(lookAtHelen(r,'outside'),null); assert.equal(lookAtHelen(r,'ship'),null);
    assert.equal(lookAtHelen(r,'north').identity,'princess-2'); assert.equal(rumorsLooksRemaining(r.game.helenLook),2);
    assert.equal(lookAtHelen(r,'south'),null); assert.equal(lookAtHelen(r,'north').identity,'princess-2');
    const saved=structuredClone(r); assert.equal(lookAtHelen(saved,'first').identity,'helen');
    assert.equal(rumorsLooksRemaining(saved.game.helenLook),1);
    assert.equal(lookAtHelen(saved,'second').identity,'princess-1'); assert.equal(rumorsLooksRemaining(saved.game.helenLook),0);
    assert.equal(lookAtHelen(saved,'north'),null); assert.equal(saved.game.helenLook.remaining,1);
    assert.ok(finishHelenLook(saved)); assert.equal(saved.game.encounterStep,'helen');
    assert.ok(finishHelenLook(r)); assert.equal(r.game.encounterStep,'helen');
  }
});

test('Rumors of Helen may be skipped or resolved with no eligible palace Helens', () => {
  for (const helens of [[{id:'valid',identity:'helen',palaceId:'ura'}], [{id:'outside',identity:'helen',palaceId:'tyre'}], []]) {
    const r=room(); arrive(r,'Rumors of Helen'); r.game.helens=helens;
    assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r)); assert.ok(finishHospitality(r));
    if (r.game.helenLook?.source==='hospitality-rumors') { assert.equal(r.game.helenLook.remaining,1); assert.ok(finishHelenLook(r)); }
    assert.equal(r.game.encounterStep,'helen');
  }
});

test('Harbor Market offers Rank gifts for one exchange of equal or greater Fame', () => {
  const r=springRoom(); arrive(r,'Harbor Market');
  const e=r.game.encounter, cargo=r.game.players.blue.cargo;
  const low={front:'/fixtures/low',back:'/fixtures/low-back',weights:{front:'heavy',back:'heavy'},fame:{front:1,back:1}};
  const high={front:'/fixtures/high',back:'/fixtures/high-back',weights:{front:'heavy',back:'heavy'},fame:{front:3,back:3}};
  cargo.push({...low,id:'cheap',slot:'gift-4',faceUp:false},{...high,id:'rich',slot:'gift-5',faceUp:false});
  r.decks.gifts.draw=Array.from({length:e.rank},()=>({...high})); r.decks.gifts.discard=[];
  assert.equal(e.requested,e.rank); assert.ok(drawHospitalityGifts(r));
  assert.equal(e.eliteMerchant.offers.length,e.rank); assert.equal(e.portPending,undefined);
  assert.equal(finishHospitality(r),false); assert.equal(choosePalaceAction(r,'sack',true),false);
  const offer=e.eliteMerchant.offers[0].id;
  assert.equal(exchangeEliteMerchant(r,[offer],['cheap']),false);
  assert.ok(exchangeEliteMerchant(r,[offer],['rich']));
  assert.equal(e.eliteMerchant.complete,true); assert.deepEqual(e.eliteMerchant.offers,[]);
  assert.equal(exchangeEliteMerchant(r,[offer],['cheap']),false);
  const bought=r.game.players.blue.cargo.find(g=>g.id===offer);
  assert.ok(bought && !bought.slot); assert.ok(!r.game.players.blue.cargo.some(g=>g.id==='rich'));
  assert.equal(e.portPending,true); assert.ok(moveCargo(r,offer,'gift-5'));
  assert.ok(finishLoadingGifts(r)); assert.notEqual(r.game.encounterStep,'hosting');
});

test('Harbor Market can decline the exchange and returns its wares', () => {
  const r=springRoom(); arrive(r,'Harbor Market'); const e=r.game.encounter;
  assert.ok(drawHospitalityGifts(r)); const before=r.decks.gifts.discard.length;
  assert.ok(finishEliteMerchant(r)); assert.equal(r.decks.gifts.discard.length,before+e.rank);
  assert.ok(finishHospitality(r));
});
test('Harbor Market counts individual gifts in stacks and excludes damage', () => {
  const gift={...gifts[0],id:'one'};
  assert.equal(marketCount([{...gift,components:[gift,{...gift,id:'two'}]}, {...gift,id:'loaded',slot:'gift-4'}, {kind:'damage'}]),2);
});

test('Paris starts with six gifts, a Helen, and the two specified theme cards', () => {
  const r=room({seats:[{color:'yellow'},{color:'blue'}],solo:false});
  assert.ok(beginGame(r));
  assert.equal(r.game.players.yellow.cargo.length,6);
  assert.equal(r.game.helens.filter(token=>token.owner==='yellow').length,1);
  for (const name of ['master-shipwork','night-attack']) {
    const card=catalog.theme.find(path=>path.endsWith(`-${name}.webp`));
    assert.ok(r.game.players.yellow.themeHand.includes(card));
    assert.ok(!r.decks.theme.draw.includes(card));
  }
  assert.equal(finishStartingCargo(r),false);
  assert.equal(beginGame(r),false);
});
test('Paris joins the shared opening voyage after starting cargo', async () => {
  const {playStartingMasterShipwork}=await import('../src/theme-cards.ts');
  const r=room({seats:[{color:'yellow'},{color:'blue'}],solo:false});
  assert.ok(beginGame(r)); assert.equal(r.game.initialParisStorm,undefined);
  assert.ok(playStartingMasterShipwork(r)); assert.ok(finishStartingCargo(r));
  assert.equal(r.game.phase,'voyage'); assert.equal(r.game.stormEncounter,undefined);
  for (const color of ['yellow','blue']) {
    assert.equal(r.game.players[color].voyageHand.length,4);
    assert.equal(r.game.players[color].voyageDone,false);
    assert.deepEqual(r.pieces[color],{x:startSites[0].x/boardSize.width,y:startSites[0].y/boardSize.height});
  }
  assert.ok(commitVoyage(r,r.game.players.yellow.voyageHand[0],'yellow'));
  assert.ok(commitVoyage(r,r.game.players.blue.voyageHand[0],'blue'));
});
test('saved starting cargo phases migrate to Paris', () => {
  const r=room({seats:[{color:'yellow'}],solo:false});
  assert.ok(beginGame(r)); r.game.phase='starting-cargo';
  initializeTurnGame(r);
  assert.equal(r.game.phase,'paris');
});
test('the window before week 1 gives each card holder a chance before commitments', async () => {
  const {playThemeCard,playStartingMasterShipwork}=await import('../src/theme-cards.ts');
  const r=room({seats:[{color:'yellow'},{color:'blue'}],solo:false});
  assert.ok(beginGame(r));
  const doldrums=catalog.theme.find(path=>path.endsWith('-doldrums.webp'));
  const other=catalog.theme.find(path=>path.endsWith('-hidden.webp'));
  r.game.players.yellow.themeHand.push(doldrums);
  r.game.players.blue.themeHand.push(other);
  assert.ok(playStartingMasterShipwork(r)); assert.ok(finishStartingCargo(r));
  assert.equal(r.game.phase,'voyage'); assert.equal(r.game.voyageStage,'inter-voyage'); assert.equal(r.game.preVoyage,true); assert.equal(r.game.activePlayer,'yellow');
  assert.equal(r.game.players.blue.voyageHand.length,4);
  assert.equal(commitVoyage(r,'invalid'),false);
  assert.equal(playThemeCard(r,'blue',doldrums),false);
  assert.ok(playThemeCard(r,'yellow',doldrums)); assert.equal(r.game.doldrums,true);
  assert.ok(r.decks.theme.discard.includes(doldrums));
  assert.ok(finishPreVoyage(r)); assert.equal(r.game.activePlayer,'blue');
  assert.ok(playThemeCard(r,'blue',other,palaces[0].id));
  assert.deepEqual(r.game.hiddenPalaces[palaces[0].id],['blue']);
  assert.ok(finishPreVoyage(r)); assert.equal(r.game.phase,'voyage'); assert.equal(r.game.voyageStage,'select'); assert.equal(r.game.preVoyage,undefined); assert.equal(r.game.activePlayer,'yellow');
  assert.equal(finishPreVoyage(r),false);
  for (const color of ['yellow','blue']) {
    r.game.players[color].voyageHand=['/cards/voyage/003-winter-03.webp'];
    assert.ok(commitVoyage(r,'/cards/voyage/003-winter-03.webp',color));
  }
  const before={...r.storm};
  assert.equal(chooseStormOrder(r,'before'),false); assert.ok(canMoveShip(r));
  assert.ok(passVoyage(r)); assert.deepEqual(r.storm,before);
  r.game.roundPhase='encounter'; r.game.phase='end'; r.game.activePlayer='blue'; for (const player of Object.values(r.game.players)) player.voyageThemePending=false;
  assert.ok(nextTurn(r)); r.game.phase='end'; assert.ok(nextTurn(r)); assert.equal(r.game.doldrums,false);
});
test('Dioskouroi grants only its player a voyage bonus for this turn', async () => {
  const {playThemeCard,playStartingMasterShipwork}=await import('../src/theme-cards.ts');
  const r=room({seats:[{color:'yellow'},{color:'blue'}],solo:false}); assert.ok(beginGame(r));
  const card=catalog.theme.find(path=>path.endsWith('-dioskouroi.webp'));
  r.game.players.blue.themeHand.push(card); assert.ok(playStartingMasterShipwork(r)); assert.ok(finishStartingCargo(r));
  assert.equal(r.game.voyageStage,'inter-voyage'); assert.equal(r.game.preVoyage,true); assert.equal(r.game.activePlayer,'blue');
  assert.equal(playThemeCard(r,'yellow',card),false); assert.ok(playThemeCard(r,'blue',card));
  assert.equal(r.game.players.blue.voyageBonus,2); assert.equal(r.game.players.yellow.voyageBonus,undefined);
  assert.ok(r.decks.theme.discard.includes(card)); assert.ok(finishPreVoyage(r));
  assert.equal(r.game.players.blue.voyageBonus,2);
  r.game.roundPhase='encounter'; r.game.phase='end'; r.game.activePlayer=r.game.playerOrder.at(-1); for (const player of Object.values(r.game.players)) player.voyageThemePending=false;
  assert.ok(nextTurn(r)); assert.equal(r.game.players.blue.voyageBonus,undefined);
  r.game.phase='hospitality'; r.game.stormEncounter={stage:'cargo'}; r.game.players.blue.themeHand.push(card); r.game.activePlayer='blue';
  assert.equal(playThemeCard(r,'blue',card),false);
});
test('Fair Wind players resolve every card before the normal priority rounds', async () => {
  const {playThemeCard,playStartingMasterShipwork}=await import('../src/theme-cards.ts');
  const r=room({seats:[{color:'yellow'},{color:'blue'},{color:'red'}],solo:false}); assert.ok(beginGame(r));
  const cards=catalog.theme.filter(path=>path.endsWith('-fair-wind-and-smooth-seas.webp'));
  r.game.players.blue.themeHand.push(cards[0]); r.game.players.red.themeHand.push(cards[1]);
  assert.ok(playStartingMasterShipwork(r)); assert.ok(finishStartingCargo(r));
  const order=r.game.interVoyageQueue.slice();
  for(const color of order) { assert.equal(r.game.activePlayer,color); assert.ok(playThemeCard(r,color,r.game.players[color].themeHand.find(c=>cards.includes(c)))); assert.ok(finishPreVoyage(r)); }
  assert.equal(r.game.voyageStage,'fair-wind');
  for (const color of order) {
    assert.equal(r.game.activePlayer,color); const player=r.game.players[color];
    assert.equal(player.voyageHand.length,4); assert.equal(commitVoyage(r,player.voyageHand[0],color),false);
    for (let i=0;i<4;i++) {
      const storm='/cards/voyage/003-winter-03.webp'; player.voyageHand[0]=storm;
      assert.ok(playVoyage(r,storm,color)); const before={...r.storm};
      assert.equal(chooseStormOrder(r,'before'),false); assert.ok(canMoveShip(r));
      assert.ok(passVoyage(r)); assert.deepEqual(r.storm,before);
      assert.ok(handoffVoyage(r));
      if(i<3) {assert.equal(r.game.activePlayer,color); assert.equal(r.game.voyageStage,'fair-wind');}
    }
  }
  assert.equal(r.game.voyageStage,'select'); assert.equal(r.game.activePlayer,'yellow');
  assert.equal(r.game.players.yellow.voyageHand.length,4);
  assert.equal(r.game.players.blue.voyageDone,true); assert.equal(r.game.players.red.voyageDone,true);
  assert.equal(r.game.players.blue.fairWind,true);
});

test('Fair Wind burns remaining cards upon arrival and expires next turn', async () => {
  const {playThemeCard,playStartingMasterShipwork}=await import('../src/theme-cards.ts');
  const r=room({seats:[{color:'yellow'},{color:'blue'}],solo:false}); assert.ok(beginGame(r));
  const card=catalog.theme.find(path=>path.endsWith('-fair-wind-and-smooth-seas.webp'));
  r.game.players.blue.themeHand.push(card); assert.ok(playStartingMasterShipwork(r)); assert.ok(finishStartingCargo(r)); assert.ok(playThemeCard(r,'blue',card)); assert.ok(finishPreVoyage(r));
  assert.equal(r.game.activePlayer,'blue'); assert.equal(r.game.players.blue.fairWindCard,card); finishMovement(r,{id:palaces[0].node});
  const saved=structuredClone(r);
  saved.game.phase='end'; saved.game.voyageFinish={player:'blue',confirmed:false};
  initializeTurnGame(saved);
  assert.equal(saved.game.activePlayer,'yellow'); assert.equal(saved.game.players.blue.voyageDone,true); assert.equal(saved.game.voyageFinish,undefined);
  assert.ok(handoffVoyage(r));
  assert.equal(r.game.players.blue.voyageHand.length,0); assert.equal(r.game.players.blue.encounterPalace,palaces[0].id);
  assert.equal(r.game.activePlayer,'yellow'); assert.equal(r.game.voyageStage,'select');
  assert.equal(r.game.voyageFinish,undefined); assert.equal(r.game.players.blue.voyageDone,true);
  r.game.roundPhase='encounter'; r.game.phase='end'; r.game.activePlayer='blue'; for (const player of Object.values(r.game.players)) player.voyageThemePending=false;
  assert.ok(nextTurn(r)); r.game.phase='end'; assert.ok(nextTurn(r)); assert.equal(r.game.players.blue.fairWind,undefined); assert.equal(r.game.players.blue.fairWindCard,undefined);
});
test('Helen setup adds two tokens for each player after the second', () => {
  assert.deepEqual([2,3,4].map(n=>helenPalaces(n).length),[9,11,13]);
  assert.deepEqual(helenPalaces(4).slice(9),['house-of-mopsos','kanopos','kition','askalon']);
  const r=room({seats:[{color:'blue'},{color:'red'},{color:'green'}],solo:false}); assert.equal(r.game.helens.length,11); assert.equal(new Set(r.game.helens.map(h=>h.palaceId)).size,11);
});
test('Paris brings an extra Helen token and every setup palace keeps one', () => {
  const r=room({seats:[{color:'yellow'},{color:'red'},{color:'green'}],solo:false});
  assert.deepEqual(r.game.helens.filter(h=>h.palaceId).map(h=>h.palaceId).sort(),helenPalaces(3).sort());
  assert.equal(r.game.helens.filter(h=>h.owner==='yellow').length,1); assert.equal(r.game.helens.length,12);
});
test('deals four seasonal cards and places Helen and eight hidden phantoms at the fixed setup palaces', () => {
  const r=room(); assert.equal(r.game.phase,'voyage'); assert.equal(r.game.players.blue.voyageHand.length,4); assert.ok(r.game.players.blue.voyageHand.every(p=>p.includes('-summer-')));
  assert.equal(r.game.helens.length,9); assert.equal(r.game.helens.filter(h=>h.identity==='helen').length,1); assert.equal(r.game.helens.filter(h=>h.identity==='illusion').length,8); assert.deepEqual(r.game.helens.map(h=>h.palaceId),helenStartPalaces); assert.equal(new Set(r.game.helens.map(h=>h.id)).size,9); assert.ok(publicRoom(r).game.helens.every(h=>!('identity' in h)));
  assert.equal(playVoyage(r,'not-in-hand'),false);
});
test('arrival discards unplayed voyages and grants the palace rank gift reward', () => {
  const r=springRoom(); clearHelenAt(r,'lapethos'); arrive(r); assert.equal(r.game.palaceId,'lapethos'); assert.equal(r.game.players.blue.voyageHand.length,0); assert.equal(r.decks['voyage-summer'].discard.length,4);
  assert.equal(r.game.encounter.requested,2); assert.equal(r.game.encounter.drawn,null); assert.equal(r.game.players.blue.cargo.length,0); assert.equal(finishHospitality(r),false); assert.ok(drawHospitalityGifts(r)); assert.equal(drawHospitalityGifts(r),false); assert.equal(r.game.encounter.drawn,2); assert.equal(r.game.players.blue.cargo.length,3);
  assert.equal(r.game.players.blue.cargo[2].name,'Chief Herald');
  const gift=r.game.players.blue.cargo[0]; assert.equal(gift.faceUp,false); assert.ok(flipCargo(r,gift.id)); assert.equal(gift.faceUp,true);
  assert.equal(drawHospitality(r),false); assert.equal(finishHospitality(r),false); assert.ok(departPort(r)); assert.equal(r.game.players.blue.cargo.length,3); assert.equal(r.decks.gifts.discard.length,0); assert.ok(finishHospitality(r)); assert.equal(r.game.encounterStep,'helen'); completeLook(r); assert.equal(finishHelen(r),false); assert.equal(r.game.phase,'end'); assert.ok(nextTurn(r)); assert.equal(r.game.turn,2);
});
test('a successful sack destroys the palace oracle, but a failed sack does not', () => {
  const setup=()=>{ const r=springRoom(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='enkomi'; r.boardGifts={}; assert.ok(choosePalaceAction(r,'sack')); return r; };
  // A surprise sack (Night Attack) only has to exceed Enkomi's rank of 4.
  const win=setup(); win.game.sack.surprise=true; assert.ok(rollSack(win,((dice)=>()=>dice.shift())([1,6]))); assert.equal(win.game.sack.success,true);
  assert.ok(drawSackGifts(win)); assert.ok(departPort(win)); assert.ok(finishSack(win)); assert.notEqual(win.game.encounterStep,'oracle');
  const loss=setup(); loss.game.sack.surprise=true; assert.ok(rollSack(loss,((dice)=>()=>dice.shift())([1,5]))); assert.equal(loss.game.sack.success,false); assert.equal(loss.game.sack.damageIds.length,0); assert.ok(loadSackDamage(loss)); assert.ok(finishSack(loss)); assert.equal(loss.game.encounterStep,'oracle');
});
test('after a successful sack, Sea Peoples can be left at the palace and taken back before moving on', async () => {
  const {leaveSackSeaPeoples, reclaimSackSeaPeoples}=await import('../src/turn-game.ts');
  const {palaceBoardGifts}=await import('../src/palace-gifts.ts');
  const r=springRoom(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='enkomi'; r.boardGifts={}; assert.ok(choosePalaceAction(r,'sack'));
  const soldier=gifts.find(g=>g.names.back==='Sea People'), other=gifts.find(g=>g.names.back!=='Sea People');
  r.game.players.blue.cargo=[{...soldier,id:'soldier',faceUp:false,slot:'gift-4'},{...other,id:'other',faceUp:false,slot:'gift-5'}];
  assert.equal(leaveSackSeaPeoples(r,'soldier'),false);
  r.game.sack.surprise=true; assert.ok(rollSack(r,((dice)=>()=>dice.shift())([1,6]))); assert.equal(leaveSackSeaPeoples(r,'soldier'),false);
  assert.ok(drawSackGifts(r)); assert.ok(departPort(r));
  assert.equal(leaveSackSeaPeoples(r,'other'),false);
  assert.ok(leaveSackSeaPeoples(r,'soldier')); assert.equal(r.game.players.blue.cargo.some(g=>g.id==='soldier'),false);
  const enkomi=palaces.find(p=>p.id==='enkomi'); assert.deepEqual(palaceBoardGifts(r,enkomi).map(g=>g.id),['soldier']); assert.deepEqual(r.game.sack.garrisonIds,['soldier']);
  assert.ok(reclaimSackSeaPeoples(r,'soldier')); assert.ok(r.game.players.blue.cargo.find(g=>g.id==='soldier')?.slot); assert.equal(r.boardGifts.soldier,undefined);
  assert.ok(leaveSackSeaPeoples(r,'soldier')); assert.ok(finishSack(r)); assert.ok(r.boardGifts.soldier); assert.equal(reclaimSackSeaPeoples(r,'soldier'),false);
});
test('Ambush forces a sack resolution at -1 and cannot be skipped', () => {
  const setup=()=>{ const r=springRoom(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos'; r.decks.hospitality.draw=[card('Ambush')]; assert.ok(choosePalaceAction(r,'hospitality')); assert.equal(r.game.encounter.drawPending,false); assert.equal(drawHospitalityGifts(r),false); assert.equal(choosePalaceAction(r,'sack',true),false); assert.ok(finishHospitality(r)); assert.equal(r.game.sack.ambush,true); assert.equal(finishHospitality(r),false); assert.equal(choosePalaceAction(r,null),false); return r; };
  const win=setup(); win.game.season='winter'; assert.ok(rollSack(win,((dice)=>()=>dice.shift())([1,6]))); assert.deepEqual(win.game.sack.roll.modifiers.find(m=>m.label==='Ambush'),{label:'Ambush',value:-1}); assert.equal(win.game.sack.roll.total,5); assert.equal(win.game.sack.target,4); assert.ok(win.game.sack.success); assert.ok(drawSackGifts(win)); assert.ok(departPort(win)); assert.ok(finishSack(win)); assert.equal(win.game.encounterStep,'helen');
  const loss=setup(); assert.ok(rollSack(loss,((dice)=>()=>dice.shift())([1,4]))); assert.equal(loss.game.sack.roll.total,2); assert.equal(loss.game.sack.damageIds.length,2); assert.ok(loadSackDamage(loss)); assert.ok(transferCargo(loss,'take')); assert.ok(finishSack(loss)); assert.equal(loss.game.encounterStep,'helen');
  const sacked=setup(); sacked.game.sackedPalaces={lapethos:['red']}; assert.ok(rollSack(sacked,((dice)=>()=>dice.shift())([1,6]))); assert.deepEqual(sacked.game.sackedPalaces.lapethos,['red']); assert.ok(rerollPalaceDice(sacked,()=>1)); assert.deepEqual(sacked.game.sackedPalaces.lapethos,['red']);
});
test('Contest rolls two dice plus rank', () => {
  const r=springRoom(); arrive(r,'Contest'); const e=r.game.encounter; assert.equal(e.needsValue,false); assert.equal(e.contestRoll.length,2); assert.ok(e.contestRoll.every(d=>d>=1 && d<=6)); assert.equal(e.requested,e.contestRoll[0]+e.contestRoll[1]+e.rank); assert.equal(resolveVariable(r,3),false); assert.equal(finishHospitality(r),false); assert.ok(drawHospitalityGifts(r)); assert.equal(r.game.players.blue.cargo.length,e.requested); assert.ok(departPort(r)); assert.ok(finishHospitality(r));
});
test('Hostage requires rank gifts or the two-die damage differential', () => {
  const r=springRoom(); arrive(r,'Hostage'); const e=r.game.encounter, cargo=r.game.players.blue.cargo;
  const gift=gifts.find(g=>g.names.front==='Canaanite God');
  assert.equal(e.manual,false); assert.equal(finishHospitality(r),false); assert.equal(chooseHostage(r,'gifts'),false);
  cargo.push({...gift,id:'a',slot:'gift-2'}, {...gift,id:'b',slot:'gift-3'}, {...gift,id:'c',slot:'gift-4'});
  assert.ok(chooseHostage(r,'gifts')); assert.ok(chooseHostage(r,'cancel')); assert.ok(chooseHostage(r,'gifts')); assert.equal(payHostage(r,['a']),false); assert.equal(payHostage(r,['a','a']),false);
  assert.ok(payHostage(r,['a','b'])); assert.deepEqual(cargo.map(g=>g.id),['c']); assert.ok(finishHospitality(r));
  const q=springRoom(); arrive(q,'Hostage'); assert.ok(chooseHostage(q,'damage',((d)=>()=>d.shift())([5,2]))); assert.equal(q.game.encounter.hostageRoll.total,3);
  assert.equal(finishHospitality(q),false); assert.ok(applyHostageDamage(q)); assert.equal(q.game.players.blue.cargo.filter(g=>g.kind==='damage').length,3); assert.equal(finishHospitality(q),false);
  q.game.players.blue.cargo.forEach(gift => { gift.weights={front:'medium',back:'medium'}; });
  assert.ok(transferCargo(q,'take')); assert.ok(departPort(q)); assert.ok(finishHospitality(q));
  const w=springRoom(); arrive(w,'Hostage'); assert.ok(chooseHostage(w,'damage',((d)=>()=>d.shift())([6,1]))); assert.ok(applyHostageDamage(w)); [4,5,6].forEach((n,i)=>Object.assign(w.game.players.blue.cargo[i],{slot:`gift-${n}`,weights:{front:'heavy',back:'heavy'}})); assert.equal(departPort(w),false); assert.ok(finishShipwreck(w)); assert.equal(w.game.players.blue.shipwrecked,true);
});
test('Hostage supports dice cards and restores an older unresolved encounter', async () => {
  const {playDiceTheme}=await import('../src/theme-cards.ts');
  const r=springRoom(); r.log=[]; arrive(r,'Hostage'); delete r.game.encounter.hostageStage; r.game.encounter.manual=true;
  initializeTurnGame(r); assert.equal(r.game.encounter.hostageStage,'choice'); assert.equal(r.game.encounter.manual,false);
  assert.ok(chooseHostage(r,'damage',((d)=>()=>d.shift())([5,2])));
  const path=catalog.theme.find(p=>p.endsWith('-divine-patroness.webp')); r.game.players.blue.themeHand.push(path);
  assert.ok(playDiceTheme(r,'blue',path,'blue',0,-1)); assert.equal(r.game.encounter.hostageRoll.total,2);
  r.game.diceResponse={players:['blue'],passed:[]}; assert.equal(applyHostageDamage(r),false); delete r.game.diceResponse;
  assert.ok(applyHostageDamage(r)); assert.equal(r.game.players.blue.cargo.filter(g=>g.kind==='damage').length,2);
});
test('Waylaid deals Intercept damage after dice cards, draws a Theme Card, and skips the encounter', async () => {
  const {playDiceTheme}=await import('../src/theme-cards.ts');
  const {diceScheduleAvailable}=await import('../src/theme-implementation.ts');
  const r=springRoom(); r.log=[]; arrive(r,'Waylaid'); const g=r.game, p=g.players.blue, rank=g.encounter.rank;
  assert.equal(g.encounter.manual,false); assert.equal(g.encounter.waylaidStage,'roll');
  assert.ok(!p.visitedPalaces.includes('lapethos')); assert.equal(finishHospitality(r),false);
  assert.equal(drawHospitalityGifts(r),false); assert.equal(choosePalaceAction(r,'sack',true),false);
  const soldier=gifts.find(gift=>gift.names.back==='Sea People');
  p.cargo=[{...soldier,id:'soldier',slot:'gift-4',faceUp:false}];
  const diceCard=catalog.theme.find(path=>path.endsWith('-divine-patroness.webp'));
  p.themeHand.push(diceCard);
  assert.ok(rollWaylaid(r,((values)=>()=>values.shift())([3,1])));
  assert.deepEqual(g.encounter.waylaidRoll.modifiers,[{label:'Palace Rank',value:rank},{label:'Sea Peoples',value:-1}]);
  assert.equal(g.encounter.waylaidRoll.total,2+rank-1); assert.equal(diceScheduleAvailable(g),true);
  g.diceResponse={players:['blue'],passed:[]}; assert.equal(applyWaylaidDamage(r),false); delete g.diceResponse;
  assert.ok(playDiceTheme(r,'blue',diceCard,'blue',0,-1));
  const total=1+rank-1; assert.equal(g.encounter.waylaidRoll.total,total);
  assert.ok(applyWaylaidDamage(r)); assert.equal(g.encounter.waylaidStage,'complete');
  assert.equal(p.cargo.filter(gift=>gift.kind==='damage').length,total); assert.equal(p.themeHand.length,1);
  assert.equal(diceScheduleAvailable(g),false); assert.equal(applyWaylaidDamage(r),false);
  assert.equal(finishHospitality(r),false,'damage must be loaded first');
  p.cargo.filter(gift=>gift.kind==='damage').forEach(gift=>{ gift.weights={front:'medium',back:'medium'}; });
  assert.ok(transferCargo(r,'take')); assert.ok(finishLoadingGifts(r));
  assert.equal(g.phase,'end'); assert.equal(g.encounterStep,'hosting'); assert.ok(!p.visitedPalaces.includes('lapethos'));
});

test('Waylaid with no damage ends at once and can shipwreck when heavily damaged', () => {
  const zero=springRoom(); arrive(zero,'Waylaid'); zero.game.encounter.rank=1;
  const soldier=gifts.find(gift=>gift.names.back==='Sea People');
  zero.game.players.blue.cargo=[{...soldier,id:'s1',slot:'gift-4',faceUp:false}];
  assert.ok(rollWaylaid(zero,()=>1)); assert.equal(zero.game.encounter.waylaidRoll.total,0);
  assert.ok(applyWaylaidDamage(zero)); assert.equal(zero.game.phase,'end'); assert.equal(zero.game.players.blue.cargo.length,1);
  assert.equal(zero.game.players.blue.themeHand.length,1);
  const w=springRoom(); arrive(w,'Waylaid'); assert.ok(rollWaylaid(w,((d)=>()=>d.shift())([6,1]))); assert.ok(applyWaylaidDamage(w));
  [4,5,6].forEach((n,i)=>Object.assign(w.game.players.blue.cargo.filter(g=>g.kind==='damage')[i],{slot:`gift-${n}`,weights:{front:'heavy',back:'heavy'}}));
  assert.equal(departPort(w),false); assert.ok(finishShipwreck(w)); assert.equal(w.game.players.blue.shipwrecked,true);
});
test('a saved manual Waylaid encounter resumes at the new roll step', () => {
  const r=springRoom(); arrive(r,'Hostage'); r.game.encounter.hostageStage='complete';
  const p=r.game.players.blue; p.visitedPalaces=['lapethos']; r.game.palacePreviouslyVisited=false;
  Object.assign(r.game.encounter,{name:'Waylaid',path:card('Waylaid'),manual:true,drawPending:false});
  initializeTurnGame(r);
  assert.equal(r.game.encounter.waylaidStage,'roll'); assert.equal(r.game.encounter.manual,false);
  assert.ok(!p.visitedPalaces.includes('lapethos')); assert.ok(rollWaylaid(r,()=>1));
  r.game.encounter.waylaidStage='payment'; initializeTurnGame(r); assert.equal(r.game.encounter.waylaidStage,'result');
});

test('Waylaid enforces the theme hand limit and preserves earlier visits', () => {
  const r=springRoom(); const p=r.game.players.blue;
  r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos';
  r.game.palaceChoice='hospitality'; r.game.palacePreviouslyVisited=true; p.visitedPalaces=['lapethos'];
  r.decks.hospitality.draw=[card('Waylaid')];
  assert.ok(drawHospitality(r,()=>1,true));
  assert.deepEqual(p.visitedPalaces,['lapethos']);
  p.themeHand=catalog.theme.slice(0,7); p.voyageThemePending=false;
  assert.ok(rollWaylaid(r,()=>1)); assert.ok(applyWaylaidDamage(r));
  assert.equal(p.themeHand.length,8); assert.equal(p.themeDiscardPending,true);
  assert.ok(discardExcessTheme(r,0)); assert.equal(p.themeHand.length,7);
});

test('exhausting cards skips hospitality and advances seasons after three turns', () => {
  const r=room(); for(let turn=1;turn<=4;turn++) { assert.equal(r.game.turn,turn); assert.equal(r.game.season,turn<=3?'summer':'autumn'); while(r.game.players.blue.voyageHand.length) {assert.ok(playVoyage(r,r.game.players.blue.voyageHand[0])); assert.ok(passVoyage(r));} assert.equal(r.game.phase,'end'); assert.ok(nextTurn(r)); }
});
test('selecting and reselecting cards keeps the hand and applies storm only when consumed', () => {
  const r=room(), player=r.game.players.blue;
  const storm='/cards/voyage/003-winter-03.webp', calm='/cards/voyage/001-winter-01.webp';
  player.voyageHand=[storm,calm];
  const initial={...r.storm};
  assert.ok(playVoyage(r,storm)); assert.deepEqual(r.storm,initial); assert.deepEqual(player.voyageHand,[storm,calm]);
  assert.ok(playVoyage(r,calm)); assert.deepEqual(r.storm,initial); assert.deepEqual(player.voyageHand,[storm,calm]);
  assert.ok(playVoyage(r,storm)); assert.deepEqual(r.storm,initial); assert.ok(canMoveShip(r));
  finishMovement(r,{id:'0,3'}); assert.notDeepEqual(r.storm,initial); assert.deepEqual(player.voyageHand,[calm]); assert.equal(r.decks['voyage-winter'].discard.filter(x=>x===storm).length,1);
});
test('storm order advances the storm exactly once', () => {
  for (const choice of ['before','after']) {
    const r=room(), player=r.game.players.blue, storm='/cards/voyage/003-winter-03.webp', calm='/cards/voyage/001-winter-01.webp';
    player.voyageHand=[storm,calm]; assert.ok(playVoyage(r,storm));
    const initial={...r.storm}; assert.ok(canMoveShip(r));
    assert.equal(chooseStormOrder(r,'invalid'),false); assert.ok(chooseStormOrder(r,choice));
    assert.ok(canMoveShip(r)); assert.equal(playVoyage(r,calm),false); assert.equal(chooseStormOrder(r,choice),false);
    if(choice==='before') assert.notDeepEqual(r.storm,initial); else assert.deepEqual(r.storm,initial);
    const beforeMove={...r.storm}; initializeTurnGame(r); assert.ok(canMoveShip(r));
    finishMovement(r,{id:'0,3'});
    if(choice==='before') assert.deepEqual(r.storm,beforeMove); else assert.notDeepEqual(r.storm,beforeMove);
    assert.equal(player.stormChoice,undefined); assert.ok(canMoveShip(r));
  }
});
test('legacy active storm cards return to the hand without applying their storm twice', () => {
  const r=room(), player=r.game.players.blue, storm='/cards/voyage/003-winter-03.webp';
  player.voyageHand=[player.voyageHand[0]]; r.voyages.blue='winter-3'; r.voyageInPlay.blue=storm;
  const initial={...r.storm}; initializeTurnGame(r);
  assert.ok(player.voyageHand.includes(storm)); assert.equal(player.preappliedStormPath,storm);
  assert.ok(playVoyage(r,player.voyageHand[0])); assert.ok(playVoyage(r,storm));
  finishMovement(r,{id:'0,3'}); assert.deepEqual(r.storm,initial); assert.ok(!player.voyageHand.includes(storm));
});
const firstDisplayedVoyage = hand => [...hand].sort((a,b) => Number(a.match(/-(\d+)\.webp$/)[1])-Number(b.match(/-(\d+)\.webp$/)[1]))[0];

test('the first card is selected automatically, and the remaining card is selected after each consumption', () => {
  const r=room(), hand=r.game.players.blue.voyageHand;
  assert.equal(r.voyageInPlay.blue,firstDisplayedVoyage(hand)); assert.equal(r.game.voyagePlay,1);
  assert.ok(playVoyage(r,hand[1])); assert.equal(r.game.voyagePlay,1); const chosen=hand[1];
  assert.equal(r.voyageInPlay.blue,chosen); assert.ok(passVoyage(r));
  assert.equal(hand.length,3); assert.equal(r.voyageInPlay.blue,firstDisplayedVoyage(hand)); assert.equal(r.game.voyagePlay,2);
  assert.ok(passVoyage(r)); assert.equal(hand.length,2); assert.equal(r.voyageInPlay.blue,firstDisplayedVoyage(hand)); assert.equal(r.game.voyagePlay,3);
  assert.ok(passVoyage(r)); assert.equal(hand.length,1); assert.equal(r.voyageInPlay.blue,firstDisplayedVoyage(hand)); assert.equal(r.game.voyagePlay,4);
  assert.ok(passVoyage(r)); assert.equal(r.game.phase,'end'); assert.equal(r.voyageInPlay.blue,undefined);
});
test('reconnecting selects the first card only when no card is already selected', () => {
  const r=room(), hand=r.game.players.blue.voyageHand;
  delete r.voyageInPlay.blue; delete r.voyages.blue; initializeTurnGame(r);
  assert.equal(r.voyageInPlay.blue,firstDisplayedVoyage(hand));
  assert.ok(playVoyage(r,hand[2])); initializeTurnGame(r);
  assert.equal(r.voyageInPlay.blue,hand[2]);
});

test('palace arrival waits for an approach before drawing hospitality', () => {
  const r=springRoom(); r.decks.hospitality.draw=[card('Chief Herald')]; finishMovement(r,{id:'12,5'});
  assert.equal(r.game.phase,'hospitality'); assert.equal(r.game.encounter,null); assert.equal(drawHospitality(r),false); assert.ok(drawArrivalThemes(r));
  assert.ok(choosePalaceAction(r,'diplomacy')); assert.equal(r.game.encounter,null);
  assert.ok(choosePalaceAction(r,'sack')); assert.equal(r.decks.hospitality.draw.length,1);
  assert.equal(choosePalaceAction(r,'invalid'),false); assert.ok(choosePalaceAction(r,null));
  initializeTurnGame(r); assert.equal(r.game.palaceChoice,null);
  assert.ok(choosePalaceAction(r,'hospitality')); assert.equal(r.game.encounter.name,'Chief Herald'); assert.equal(r.game.encounter.drawn,null); assert.ok(drawHospitalityGifts(r)); assert.equal(r.game.encounter.drawn,2);
  assert.equal(choosePalaceAction(r,null),false);
});

test('Chief Herald joins without allying the palace and stays aboard for every Diplomacy attempt', () => {
  for (const color of ['blue','red']) {
    const r=springRoom(); r.game.players[color] ??= structuredClone(r.game.players.blue); Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos',activePlayer:color,alliances:{ugarit:[color],byblos:['green']}});
    r.decks.hospitality.draw=[card('Chief Herald')];
    assert.ok(choosePalaceAction(r,'hospitality'));
    assert.equal(r.game.alliances.lapethos,undefined); assert.equal(r.game.encounter.allianceGifts,undefined);
    assert.ok(drawHospitalityGifts(r));
    assert.equal(r.game.encounter.drawn,2);
    assert.equal(drawHospitalityGifts(r),false);
    assert.equal(r.game.players[color].cargo.filter(g=>g.name==='Chief Herald').length,1);
  }
});
test('allied palaces only permit sacking for every player', () => {
  for (const ally of ['blue','red']) {
    const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos';
    r.game.alliances={lapethos:[ally]}; r.decks.hospitality.draw=[card('Chief Herald')];
    assert.equal(choosePalaceAction(r,'hospitality'),false);
    assert.equal(r.game.palaceChoice,null); assert.equal(r.decks.hospitality.draw.length,1);
    assert.equal(choosePalaceAction(r,'diplomacy'),false); assert.equal(r.game.palaceChoice,null); assert.ok(choosePalaceAction(r,'sack'));
    r.game.palaceChoice='hospitality'; assert.equal(drawHospitality(r),false);
    r.game.alliances.lapethos=[]; assert.ok(drawHospitality(r));
  }
});

test('staying outside skips an allied palace encounter without altering it', () => {
  for (const ally of ['blue','red']) {
    const r=room(); Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos',alliances:{lapethos:[ally]}});
    const helens=structuredClone(r.game.helens), cargo=structuredClone(r.game.players.blue.cargo);
    assert.ok(choosePalaceAction(r,'stay-outside'));
    assert.equal(r.game.phase,'end'); assert.deepEqual(r.game.alliances.lapethos,[ally]);
    assert.deepEqual(r.game.helens,helens); assert.deepEqual(r.game.players.blue.cargo,cargo);
    assert.equal(r.game.encounter,null); assert.equal(choosePalaceAction(r,'stay-outside'),false);
  }
  const r=room(); Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos',alliances:{}});
  assert.equal(choosePalaceAction(r,'stay-outside'),false);
  r.game.alliances.lapethos=['red']; assert.ok(choosePalaceAction(r,'sack'));
  assert.equal(choosePalaceAction(r,'stay-outside'),false);
});

test('cargo slots enforce weight, capacity, and the Helen-only space', () => {
  const r=room(), cargo=r.game.players.blue.cargo;
  const gift=(id,weight)=>({id,faceUp:true,weights:{front:weight,back:weight}});
  cargo.push(gift('heavy','heavy'),gift('medium','medium'),gift('light','light'),gift('light2','light'));
  assert.ok(moveCargo(r,'heavy','gift-4')); assert.equal(moveCargo(r,'medium','gift-4'),false);
  assert.ok(moveCargo(r,'medium','gift-3')); assert.ok(moveCargo(r,'heavy','gift-3')); assert.equal(cargo.find(g=>g.id==='medium').slot,null);
  assert.equal(moveCargo(r,'heavy','gift-2'),false); assert.equal(moveCargo(r,'medium','gift-1'),false);
  assert.equal(moveCargo(r,'light','helen'),false); assert.equal(moveCargo(r,'missing','gift-1'),false);
  assert.ok(moveCargo(r,'light','gift-1')); assert.ok(moveCargo(r,'light2','gift-1'));
  assert.ok(moveCargo(r,'heavy',null)); assert.ok(moveCargo(r,'medium','gift-2'));
  assert.ok(moveCargo(r,'heavy','gift-3')); assert.equal(moveCargo(r,'heavy','gift-3'),true);
});
test('flipping uses the visible side weight and returns incompatible cargo to staging', () => {
  const r=room(), gift={id:'two-sided',faceUp:true,weights:{front:'heavy',back:'light'}};
  r.game.phase='hospitality'; r.game.encounter={portPending:true,drawnGiftIds:[gift.id]};
  r.game.players.blue.cargo.push(gift); assert.ok(moveCargo(r,gift.id,'gift-4'));
  assert.ok(flipCargo(r,gift.id)); assert.equal(gift.slot,null);
  assert.ok(moveCargo(r,gift.id,'gift-1')); assert.ok(flipCargo(r,gift.id)); assert.equal(gift.slot,null);
});
test('only gifts drawn in the current hospitality loading encounter can flip', () => {
  const r=room(), old={id:'old',slot:'gift-4',faceUp:true,weights:{front:'heavy',back:'heavy'}};
  r.game.players.blue.cargo.push(old); arrive(r); assert.ok(drawHospitalityGifts(r));
  const fresh=r.game.players.blue.cargo.find(g => g.id !== 'old');
  assert.equal(flipCargo(r,old.id),false); assert.ok(moveCargo(r,old.id,null)); assert.equal(flipCargo(r,old.id),false);
  assert.ok(flipCargo(r,fresh.id)); assert.ok(moveCargo(r,fresh.id, null));
  const slot=['gift-1','gift-2','gift-3','gift-4','gift-5','gift-6','gift-7','gift-8'].find(slot => moveCargo(r,fresh.id,slot));
  assert.ok(slot); assert.ok(departPort(r)); assert.equal(flipCargo(r,fresh.id),false);
  r.game.encounter.portPending=true; r.game.encounter.drawnGiftIds=[];
  assert.ok(moveCargo(r,fresh.id,null)); assert.equal(flipCargo(r,fresh.id),false);
});
test('legacy cargo is hydrated and invalid placements return to staging', () => {
  const r=room(), original=gifts[0], cargo=r.game.players.blue.cargo;
  cargo.push({...original,weights:undefined,id:'old',faceUp:false,slot:'helen'});
  initializeTurnGame(r); assert.deepEqual(cargo[0].weights,original.weights); assert.equal(cargo[0].slot,null);
});

test('bulk transfer respects weight and capacity, and leaves excess gifts in staging', () => {
  const r=room(), cargo=r.game.players.blue.cargo;
  const add=(weight,n)=>{for(let i=0;i<n;i++) cargo.push({id:`${weight}-${i}`,faceUp:true,weights:{front:weight,back:weight}})};
  add('medium',4); add('heavy',5); add('light',3);
  assert.ok(transferCargo(r,'take'));
  assert.equal(cargo.filter(g=>g.slot && g.weights.front==='medium').length,4);
  assert.equal(cargo.filter(g=>g.slot && g.weights.front==='heavy').length,3);
  assert.equal(cargo.filter(g=>g.slot==='gift-1').length,3);
  assert.equal(transferCargo(r,'take'),false);
  assert.ok(transferCargo(r,'dump')); assert.ok(cargo.every(g=>!g.slot));
  assert.equal(transferCargo(r,'dump'),false); assert.equal(transferCargo(r,'invalid'),false);
});
test('take all reserves shared spaces for gifts that need them', () => {
  const r=room(), cargo=r.game.players.blue.cargo;
  cargo.push({id:'heavy',faceUp:true,weights:{front:'heavy'}},{id:'medium',faceUp:true,weights:{front:'medium'}});
  assert.ok(transferCargo(r,'take'));
  assert.equal(cargo[0].slot,'gift-4'); assert.equal(cargo[1].slot,'gift-2');
});

test('take all prioritizes damage and randomly displaces compatible gifts', () => {
  const r=room(), cargo=r.game.players.blue.cargo;
  for (const [i,slot] of ['gift-3','gift-4','gift-5','gift-6','gift-7'].entries()) cargo.push({id:`gift-${i}`,slot,faceUp:true,weights:{front:i===0?'medium':'heavy'}});
  cargo.push({id:'staged-gift',faceUp:true,weights:{front:'heavy'}}, ...[0,1].map(i=>({id:`damage-${i}`,kind:'damage',faceUp:true,weights:{front:'heavy'}})));
  const bounds=[]; assert.ok(transferCargo(r,'take',n=>{bounds.push(n); return 0}));
  assert.deepEqual(bounds,[5,4]); assert.equal(cargo.find(g=>g.id==='damage-0').slot,'gift-3'); assert.equal(cargo.find(g=>g.id==='damage-1').slot,'gift-4');
  assert.equal(cargo.find(g=>g.id==='gift-0').slot,null); assert.equal(cargo.find(g=>g.id==='gift-1').slot,null); assert.ok(!cargo.find(g=>g.id==='staged-gift').slot);
  assert.ok(transferCargo(r,'take',()=>0)); assert.equal(cargo.find(g=>g.id==='gift-0').slot,'gift-2'); assert.equal(cargo.find(g=>g.id==='damage-0').slot,'gift-3');
});
test('take all uses empty damage slots first, never displaces damage, and displaces Rats last', () => {
  const r=room(), cargo=r.game.players.blue.cargo;
  const rats=gifts.find(g=>g.names?.front==='Rats');
  cargo.push({...rats,id:'rats',faceUp:true,slot:'gift-3'}, ...['gift-4','gift-5','gift-6'].map((slot,i)=>({id:`old-damage-${i}`,kind:'damage',slot,faceUp:true,weights:{front:'heavy'}})), ...[0,1].map(i=>({id:`new-damage-${i}`,kind:'damage',faceUp:true,weights:{front:'heavy'}})));
  const bounds=[]; assert.ok(transferCargo(r,'take',n=>{bounds.push(n); return 0}));
  assert.deepEqual(bounds,[1],'only the Rats can make room for the second damage');
  assert.equal(cargo.find(g=>g.id==='new-damage-0').slot,'gift-7'); assert.equal(cargo.find(g=>g.id==='new-damage-1').slot,'gift-3'); assert.equal(cargo.find(g=>g.id==='rats').slot,null);
  assert.ok(['gift-4','gift-5','gift-6'].every(slot=>cargo.find(g=>g.slot===slot)?.kind==='damage'));
});
test('palace gifts remain staged until the visit ends', () => {
  const r=room(); arrive(r); assert.ok(drawHospitalityGifts(r));
  const cargo=r.game.players.blue.cargo, loaded=cargo[0], staged=cargo[1];
  const slot=loaded.weights.back==='heavy' ? 'gift-4' : loaded.weights.back==='medium' ? 'gift-2' : 'gift-1';
  assert.ok(moveCargo(r,loaded.id,slot)); assert.ok(departPort(r));
  assert.ok(r.game.players.blue.cargo.some(g=>g.id===loaded.id));
  assert.ok(r.game.players.blue.cargo.some(g=>g.id===staged.id && !g.slot));
  assert.equal(departPort(r),false); assert.ok(finishHospitality(r));
  assert.ok(r.game.players.blue.cargo.some(g=>g.id===staged.id));
  completeLook(r); if (r.game.phase==='hospitality' && r.game.encounterStep==='helen') assert.ok(finishHelen(r));
  if (r.game.phase==='hospitality' && r.game.encounterStep==='oracle') assert.ok(finishEncounter(r));
  assert.ok(nextTurn(r)); assert.ok(!r.game.players.blue.cargo.some(g=>g.id===staged.id));
  assert.ok(r.decks.gifts.discard.some(g=>g.front===staged.front));
});

test('Helen exchange compares and swaps without exposing identities publicly', () => {
  const r=springRoom(); arrive(r,'Hostage'); r.game.encounter.hostageStage='complete'; r.game.helens=[{id:'p',identity:'helen',palaceId:'lapethos'},{id:'s',identity:'illusion',owner:'blue',palaceId:null}];
  assert.ok(finishHospitality(r)); assert.equal(r.game.encounterStep,'helen');
  assert.deepEqual(revealHelens(r,'lapethos','ship'),{tokenId:'s',identity:'illusion'});
  assert.deepEqual(revealHelens(r,'lapethos','palace'),{tokenId:'p',identity:'helen'});
  assert.equal(revealHelens(r,'lapethos','invalid'),null);
  assert.ok(publicRoom(r).game.helens.every(t=>!('identity' in t)));
  assert.ok(swapHelens(r)); assert.deepEqual(revealHelens(r,'lapethos','ship'),{tokenId:'p',identity:'helen'}); assert.equal(r.game.helens[0].owner,'blue'); assert.equal(r.game.helens[1].palaceId,'lapethos'); assert.ok(swapHelens(r)); assert.equal(r.game.helens[0].palaceId,'lapethos'); assert.equal(r.game.helens[1].owner,'blue'); assert.ok(swapHelens(r)); assert.equal(r.game.helens[0].owner,'blue');
  assert.ok(finishHelen(r)); assert.equal(r.game.phase,'end'); assert.equal(finishHelen(r),false); assert.equal(finishEncounter(r),false);
});
test('Helen exchange takes the nearest other palace token in either one-token case', () => {
  for(const hasShip of [true,false]) {
    const r=springRoom(); arrive(r,'Hostage'); r.game.encounter.hostageStage='complete';
    r.game.helens=[{id:'near',identity:'helen',palaceId:'paphos'},{id:'far',identity:'illusion',palaceId:'thebes'}];
    if(hasShip) r.game.helens.push({id:'old',identity:'princess-1',owner:'blue',palaceId:null});
    else r.game.helens.push({id:'local',identity:'princess-1',palaceId:'lapethos'});
    assert.ok(finishHospitality(r)); assert.equal(r.game.helens[0].owner,'blue');
    assert.equal(publicRoom(r).game.helenSourcePalaceId,'paphos');
    initializeTurnGame(r); assert.equal(r.game.encounterStep,'helen'); assert.equal(r.game.helens[0].owner,'blue');
    assert.equal(r.game.helens[2].palaceId,'lapethos'); assert.equal(publicRoom(r).game.helenOptions.canCompare,false);
  }
});
test('an empty ship and palace may inspect only one palace Helen', () => {
  const r=springRoom(); arrive(r,'Hostage'); r.game.encounter.hostageStage='complete'; r.game.helens=[{id:'a',identity:'helen',palaceId:'paphos'},{id:'b',identity:'illusion',palaceId:'thebes'}];
  assert.ok(finishHospitality(r)); assert.equal(publicRoom(r).game.helenOptions.canLook,true); assert.equal(finishHelen(r),false);
  assert.equal(revealHelens(r,'paphos').palace,'helen'); initializeTurnGame(r); assert.equal(revealHelens(r,'thebes'),null); assert.equal(revealHelens(r,'paphos').palace,'helen');
});
test('the Helen phase can skip its optional look after the oracle', () => {
  const r=springRoom(); arrive(r,'Hostage'); r.game.encounter.hostageStage='complete'; r.game.palaceId='enkomi';
  r.game.helens=[{id:'a',identity:'helen',palaceId:'paphos'}];
  assert.ok(finishHospitality(r)); assert.equal(r.game.encounterStep,'oracle');
  assert.ok(finishEncounterAndContinue(r,'oracle')); assert.equal(r.game.helenLook.source,'helen');
  assert.ok(finishHelenLook(r)); assert.equal(r.game.helenLook,null);
  assert.equal(r.game.phase,'end'); assert.equal(r.game.helens[0].palaceId,'paphos');
});
test('Helen exchange handles an empty supply of other palace tokens', () => {
  const r=springRoom(); arrive(r,'Hostage'); r.game.encounter.hostageStage='complete'; r.game.helens=[{id:'only',identity:'helen',owner:'blue',palaceId:null}];
  assert.ok(finishHospitality(r)); assert.match(r.game.helenResult,/No other palace/); assert.equal(publicRoom(r).game.helenSourcePalaceId,null); assert.equal(r.game.helens[0].owner,'blue');
});

test('season accents and voyage progress survive reconnects and reset on a new turn', () => {
  const r=room(); assert.equal(r.game.seasonColor,'#e99d22'); assert.ok(passVoyage(r)); assert.equal(r.game.voyagePlay,2);
  delete r.game.voyagePlay; delete r.game.seasonColor; initializeTurnGame(r);
  assert.equal(r.game.voyagePlay,2); assert.equal(r.game.seasonColor,'#e99d22');
  r.game.phase='end'; r.game.turn=3; assert.ok(nextTurn(r));
  assert.equal(r.game.season,'autumn'); assert.equal(r.game.seasonColor,'#85144b'); assert.equal(r.game.voyagePlay,1);
});

test('oracle precedes Helen only at an oracle palace', () => {
  const r=springRoom(); arrive(r,'Hostage'); r.game.encounter.hostageStage='complete'; r.game.palaceId='enkomi';
  r.game.helens=[{id:'local',identity:'helen',palaceId:'enkomi'}];
  assert.ok(finishHospitality(r)); assert.equal(r.game.encounterStep,'oracle');
  assert.ok(finishEncounterAndContinue(r,'oracle')); assert.equal(publicRoom(r).game.helenOptions.hasOracle,true);
  assert.ok(finishHelen(r)); assert.equal(r.game.phase,'end');
  const q=springRoom(); clearHelenAt(q,'lapethos'); arrive(q,'Hostage'); q.game.encounter.hostageStage='complete'; assert.ok(finishHospitality(q)); assert.equal(publicRoom(q).game.helenOptions.hasOracle,false);
  completeLook(q); assert.equal(finishHelen(q),false); assert.equal(q.game.phase,'end');
});

test('voyage trails survive new voyages and clear at a season change by default', () => {
  const r=room({seats:[{color:'blue'},{color:'red'}],solo:false});
  r.pieces[r.game.activePlayer]={x:1040/1829,y:467/1225};
  const trail=[['8,1','9,2']];
  r.game.players.blue.voyageTrail=structuredClone(trail);
  r.game.players.red.voyageTrail=structuredClone(trail);
  assert.ok(adminSetPhase(r,'hospitality','hosting'));
  assert.deepEqual(r.game.players.blue.voyageTrail,trail);
  assert.deepEqual(r.game.players.red.voyageTrail,trail);
  assert.ok(adminSetPhase(r,'voyage'));
  assert.deepEqual(r.game.players.blue.voyageTrail,trail);
  assert.deepEqual(r.game.players.red.voyageTrail,trail);
  assert.ok(adminCycleSeason(r));
  assert.deepEqual(r.game.players.blue.voyageTrail,[]);
  assert.deepEqual(r.game.players.red.voyageTrail,[]);
});

test('voyage trails clear only at the season boundary unless set to never', () => {
  for (const clearing of ['season','never']) {
    const r=room(); r.trailClearing=clearing;
    const trail=[['8,1','9,2']]; r.game.players.blue.voyageTrail=structuredClone(trail);
    r.game.phase='end'; r.game.turn=2; assert.ok(nextTurn(r));
    assert.equal(r.game.season,'summer'); assert.deepEqual(r.game.players.blue.voyageTrail,trail);
    r.game.phase='end'; assert.ok(nextTurn(r));
    assert.equal(r.game.season,'autumn'); assert.deepEqual(r.game.players.blue.voyageTrail,clearing==='never' ? trail : []);
    r.game.players.blue.voyageTrail=structuredClone(trail); assert.ok(adminCycleSeason(r));
    assert.deepEqual(r.game.players.blue.voyageTrail,clearing==='never' ? trail : []);
  }
});

test('phase changes discard voyage cards and deal a fresh hand on entry', () => {
  const r=room(); r.pieces={blue:{x:1040/1829,y:467/1225}}; const hand=[...r.game.players.blue.voyageHand];
  assert.equal(adminSetPhase(r,'invalid'),false); assert.equal(adminSetPhase(r,'hospitality','invalid'),false);
  assert.ok(adminSetPhase(r,'hospitality','hosting')); assert.equal(r.game.players.blue.voyageHand.length,0); assert.equal(r.decks['voyage-summer'].discard.length,hand.length); assert.equal(r.game.palaceId,'lapethos'); assert.equal(r.game.encounterStep,'hosting');
  assert.ok(adminSetPhase(r,'hospitality','helen')); assert.equal(r.game.encounterStep,'helen');
  const positions=JSON.stringify(r.game.helens); assert.ok(adminSetPhase(r,'hospitality','helen')); assert.equal(JSON.stringify(r.game.helens),positions);
  assert.ok(adminSetPhase(r,'hospitality','oracle')); assert.equal(r.game.encounterStep,'oracle');
  assert.ok(adminSetPhase(r,'upkeep')); assert.ok(adminSetPhase(r,'voyage')); assert.equal(r.game.players.blue.voyageHand.length,4);
  assert.ok(adminSetPhase(r,'end')); assert.equal(r.game.players.blue.voyageHand.length,0); const before=r.decks['voyage-summer'].discard.length;
  assert.ok(nextTurn(r)); assert.equal(r.decks['voyage-summer'].discard.length,before); assert.equal(r.game.players.blue.voyageHand.length,4);
});
test('moving cargo onto an occupied compatible space sends its occupant to staging', () => {
  const r=room(), cargo=r.game.players.blue.cargo;
  cargo.push({id:'old',slot:'gift-4',faceUp:true,weights:{front:'heavy'}}, {id:'incoming',slot:null,faceUp:true,weights:{front:'heavy'}}, {id:'medium',slot:null,faceUp:true,weights:{front:'medium'}});
  assert.equal(moveCargo(r,'medium','gift-4'),false);
  assert.equal(cargo[0].slot,'gift-4');
  assert.ok(moveCargo(r,'incoming','gift-4'));
  assert.equal(cargo[0].slot,null); assert.equal(cargo[1].slot,'gift-4');
  assert.ok(moveCargo(r,'old','gift-4'));
  assert.equal(cargo[1].slot,null); assert.equal(cargo[0].slot,'gift-4');
});
test('ship preview swaps compatible occupied slots without moving cargo into staging', () => {
  const r=room(), cargo=r.game.players.blue.cargo;
  cargo.push({id:'a',slot:'gift-3',faceUp:true,weights:{front:'heavy',back:'light'}}, {id:'b',slot:'gift-4',faceUp:true,weights:{front:'heavy',back:'heavy'}}, {id:'c',slot:'gift-2',faceUp:true,weights:{front:'medium',back:'medium'}});
  assert.ok(moveCargo(r,'a','gift-4',false));
  assert.equal(cargo[0].slot,'gift-4'); assert.equal(cargo[1].slot,'gift-3');
  assert.equal(moveCargo(r,'a',null,false),false);
  assert.equal(moveCargo(r,'a','gift-2',false),false);
  assert.equal(flipCargo(r,'a',false),false); assert.equal(cargo[0].slot,'gift-4'); assert.equal(cargo[0].faceUp,true);
  assert.ok(moveCargo(r,'b','gift-5',false)); assert.equal(cargo[1].slot,'gift-5');
});

test('Helen look waits for one board token and can be reused', () => {
  const r=room(); r.game.helens=[{id:'a',identity:'helen',palaceId:'paphos'},{id:'b',identity:'illusion',palaceId:'thebes'},{id:'ship',identity:'princess-1',owner:'blue'}];
  assert.ok(startHelenLook(r,'test')); assert.equal(startHelenLook(r,'test'),false); assert.equal(finishHelenLook(r),false);
  assert.equal(lookAtHelen(r,'ship'),null); assert.deepEqual(lookAtHelen(r,'a'),{tokenId:'a',identity:'helen'}); assert.equal(lookAtHelen(r,'b'),null);
  assert.ok(publicRoom(r).game.helens.every(t=>!('identity' in t))); assert.ok(finishHelenLook(r));
  assert.ok(startHelenLook(r,'test-again')); assert.deepEqual(lookAtHelen(r,'b'),{tokenId:'b',identity:'illusion'}); assert.ok(finishHelenLook(r));
});
test('Helen look supports any count and direct sequential selections', () => {
  const r=room(); r.game.helens=['a','b','c','d'].map(id=>({id,identity:id,palaceId:id}));
  assert.equal(startHelenLook(r,'test',0),false);
  assert.ok(startHelenLook(r,'test',3));
  assert.equal(lookAtHelen(r,'a').identity,'a');
  assert.equal(lookAtHelen(r,'a').identity,'a'); // reconnecting does not consume another look
  assert.equal(lookAtHelen(r,'b').identity,'b');
  assert.equal(lookAtHelen(r,'a'),null);
  assert.equal(lookAtHelen(r,'c').identity,'c');
  assert.equal(lookAtHelen(r,'d'),null);
  assert.ok(finishHelenLook(r));
  assert.ok(startHelenLook(r,'test',10));
  assert.equal(r.game.helenLook.remaining,4);
  assert.ok(lookAtHelen(r,'a')); assert.ok(finishHelenLook(r));
});
test('oracle purchases require valid gift payment and grant one reward', async () => {
  const {discardExcessTheme}=await import('../src/theme-cards.ts');
  const setup=()=>{const r=room();r.decks.theme={draw:['one'],discard:[]};r.game.phase='hospitality';r.game.encounterStep='oracle';r.game.helens=[{id:'a',identity:'helen',palaceId:'paphos'}];r.game.players.blue.cargo=[{...gifts.find(g=>g.names.front==='Iron Knife'),id:'one',slot:'gift-1',faceUp:true},{...gifts.find(g=>g.names.front==='Canaanite God'),id:'two',slot:'gift-3',faceUp:true}];return r};
  const a=setup(); assert.equal(chooseOracle(a,'theme'),false); assert.equal(chooseOracle(a,'theme',['one']),false); assert.equal(chooseOracle(a,'theme',['two','two']),false); assert.equal(chooseOracle(a,'theme',['two','missing']),false); assert.equal(a.game.players.blue.cargo.length,2);
  assert.ok(chooseOracle(a,'theme',['one','two'])); assert.deepEqual(a.game.players.blue.themeHand,['one']); assert.notEqual(a.game.encounterStep,'oracle'); assert.equal(a.game.players.blue.cargo.length,0); assert.equal(a.decks.gifts.discard.length,2); assert.equal(chooseOracle(a,'look',['one','two']),false);
  const b=setup(); assert.ok(chooseOracle(b,'look',['one','two'])); assert.equal(finishEncounter(b),false); assert.equal(finishHelenLook(b),false); assert.ok(lookAtHelen(b,'a')); assert.ok(finishHelenLook(b)); assert.equal(b.game.phase,'hospitality'); assert.equal(b.game.encounterStep,'oracle');
  const c=setup(); c.game.players.blue.themeHand=Array(7).fill('card'); assert.ok(chooseOracle(c,'theme',['one','two'])); assert.equal(c.game.players.blue.themeHand.length,8); assert.equal(c.game.players.blue.themeDiscardPending,true); assert.equal(c.game.players.blue.cargo.length,0); assert.equal(nextTurn(c),false); assert.ok(discardExcessTheme(c,7)); assert.equal(c.game.players.blue.themeHand.length,7); assert.equal(c.game.players.blue.themeDiscardPending,undefined); assert.deepEqual(c.decks.theme.discard,['one']); assert.equal(discardExcessTheme(c,0),false);
  const d=setup(); d.decks.theme={draw:[],discard:['recycled']}; assert.ok(chooseOracle(d,'theme',['one','two'])); assert.deepEqual(d.game.players.blue.themeHand,['recycled']);
  const e=setup(); e.game.players.blue.cargo[1].faceUp=false; assert.equal(chooseOracle(e,'look',['one','two']),false);
  const f=setup(); f.game.players.blue.cargo[1].slot=null; assert.ok(chooseOracle(f,'look',['one','two']));
});

test('both oracle purchases accept exactly three fame and reject two', () => {
  for (const choice of ['theme','look']) for (const amount of [2,3]) {
    const r=room(), gift=gifts.find(item=>item.fame.front===amount && item.themeFame.front===amount);
    r.decks.theme={draw:['theme'],discard:[]};
    Object.assign(r.game,{phase:'hospitality',encounterStep:'oracle',helens:[{id:'helen',identity:'helen',palaceId:'paphos'}]});
    r.game.players.blue.cargo=[{...gift,id:'payment',slot:'gift-2',faceUp:true}];
    assert.equal(chooseOracle(r,choice,['payment']),amount===3);
    assert.equal(r.game.players.blue.cargo.length,amount===3 ? 0 : 1);
  }
});

test('Goat buys either oracle reward from the ship or palace staging', () => {
  for (const source of gifts.filter(g=>g.names.front==='Goat')) for (const choice of ['theme','look']) {
    const setup=()=>{
      const r=room(); r.decks.theme={draw:['reward'],discard:[]};
      Object.assign(r.game,{phase:'hospitality',encounterStep:'oracle',helens:[{id:'helen',identity:'helen',palaceId:'paphos'}]});
      r.game.players.blue.cargo=[{...source,id:'goat',faceUp:true,slot:'gift-2'}]; return r;
    };
    const r=setup(); assert.ok(chooseOracle(r,choice,['goat']));
    assert.equal(r.game.players.blue.cargo.length,0); assert.equal(r.decks.gifts.discard.length,1);
    const back=setup(); back.game.players.blue.cargo[0].faceUp=false; assert.equal(chooseOracle(back,choice,['goat']),false);
    const staged=setup(); staged.game.players.blue.cargo[0].slot=null; assert.ok(chooseOracle(staged,choice,['goat']));
    if (choice==='theme') { const full=setup(); full.game.players.blue.themeHand=Array(7).fill('card'); assert.ok(chooseOracle(full,choice,['goat'])); assert.equal(full.game.players.blue.themeDiscardPending,true); }
  }
});

test('diplomacy spends gifts before a single roll and requires exceeding twice palace rank', () => {
  const setup=()=>{const r=room();r.game.phase='hospitality';r.game.encounterStep='hosting';r.game.palaceId='lapethos';r.game.encounter=null;assert.ok(choosePalaceAction(r,'diplomacy'));return r};
  const tie=setup(); assert.ok(rollDiplomacy(tie,[],((values)=>()=>values.shift())([1,4]))); assert.equal(tie.game.diplomacy.rank,2); assert.equal(tie.game.diplomacy.success,false); assert.equal(tie.game.alliances,undefined); assert.equal(rollDiplomacy(tie,[]),false); assert.equal(choosePalaceAction(tie,null),false); assert.ok(finishDiplomacy(tie)); assert.equal(tie.game.encounterStep,'helen');
  const light=gifts.find(gift=>gift.weights.front==='light' && gift.fame.front===3);
  const r=setup(); r.game.players.blue.cargo=[{...light,id:'a',slot:'gift-1',faceUp:true},{...light,id:'b',slot:'gift-1',faceUp:true}];
  assert.equal(rollDiplomacy(r,['b','b']),false); assert.equal(r.game.players.blue.cargo.length,2);
  assert.ok(rollDiplomacy(r,['a','b'],((values)=>()=>values.shift())([1,3]))); assert.equal(r.game.diplomacy.spent,6); assert.equal(r.game.diplomacy.roll.total,5); assert.equal(r.game.diplomacy.success,true); assert.deepEqual(r.game.alliances.lapethos,['blue']); assert.equal(r.decks.gifts.discard.length,2); assert.equal(r.game.players.blue.cargo.length,0);
  initializeTurnGame(r); assert.deepEqual(r.game.alliances.lapethos,['blue']); assert.ok(finishDiplomacy(r));
});

test('palace status validates markers and sacking removes alliances', () => {
  const r=room(); assert.equal(setPalaceStatus(r,'invalid','allied','blue',true),false); assert.equal(setPalaceStatus(r,'lapethos','allied','purple',true),false); assert.equal(setPalaceStatus(r,'lapethos','bad','blue',true),false);
  assert.ok(setPalaceStatus(r,'lapethos','allied','blue',true)); assert.equal(setPalaceStatus(r,'lapethos','allied','red',true),false);
  assert.ok(setPalaceStatus(r,'lapethos','sacked','green',true)); assert.equal(r.game.alliances.lapethos,undefined);
  assert.equal(setPalaceStatus(r,'lapethos','allied','blue',true),false); assert.equal(setPalaceStatus(r,'lapethos','sacked','red',true),false);
  initializeTurnGame(r); assert.equal(r.game.alliances.lapethos,undefined); assert.deepEqual(r.game.sackedPalaces.lapethos,['green']);
  assert.ok(setPalaceStatus(r,'lapethos','sacked','green',false));
  assert.equal(setPalaceStatus(r,'lapethos','allied','red',true),false);
  r.game.players.red=structuredClone(r.game.players.blue);
  assert.ok(setPalaceStatus(r,'lapethos','allied','red',true));
});

test('divine palace controls only create alliances for heroes in the solo game', () => {
  const r=room({started:true,solo:true,seats:[{color:'yellow'},{color:'blue'}]});
  assert.ok(setPalaceStatus(r,'lapethos','allied','blue',true));
  assert.equal(setPalaceStatus(r,'ugarit','allied','red',true),false);
  assert.equal(setPalaceStatus(r,'ugarit','allied','green',true),false);
  assert.equal(r.game.alliances.ugarit,undefined);
  assert.ok(setPalaceStatus(r,'ugarit','allied','yellow',true));
  r.game.alliances.byblos=['red'];
  assert.ok(setPalaceStatus(r,'byblos','allied','red',false));
  assert.equal(r.game.alliances.byblos,undefined);
});

test('an aboard Master Archer adds one to sack rolls, including adjusted dice', () => {
  const setup=slot=>{const r=room();r.game.phase='hospitality';r.game.encounterStep='hosting';r.game.palaceId='lapethos';r.game.encounter=null;r.game.players.blue.cargo.push({id:'archer',kind:'expert',name:'Master Archer',front:'/experts/master-archer.webp',slot});assert.ok(choosePalaceAction(r,'sack'));return r};
  const aboard=setup('gift-2'); assert.ok(rollSack(aboard,((dice)=>()=>dice.shift())([1,5])));
  assert.deepEqual(aboard.game.sack.roll.modifiers,[{label:'Master Archer',value:1}]); assert.equal(aboard.game.sack.roll.total,5); assert.ok(aboard.game.sack.success);
  assert.ok(rerollPalaceDice(aboard,()=>3)); assert.equal(aboard.game.sack.roll.total,1); assert.equal(aboard.game.sack.success,false); assert.equal(aboard.game.sack.damageIds.length,3);
  const staged=setup(null); assert.ok(rollSack(staged,((dice)=>()=>dice.shift())([1,5])));
  assert.deepEqual(staged.game.sack.roll.modifiers,[]); assert.equal(staged.game.sack.roll.total,4); assert.equal(staged.game.sack.success,false);
});

test('sack requires exceeding twice rank and failed attacks load mandatory damage', () => {
  const setup=()=>{const r=room();r.game.phase='hospitality';r.game.encounterStep='hosting';r.game.palaceId='lapethos';r.game.encounter=null;assert.ok(choosePalaceAction(r,'sack'));return r};
  const win=setup(); assert.ok(rollSack(win,((dice)=>()=>dice.shift())([1,6]))); assert.equal(win.game.sack.success,true); assert.deepEqual(win.game.sackedPalaces.lapethos,['blue']); assert.equal(rollSack(win),false); assert.equal(choosePalaceAction(win,null),false); assert.ok(drawSackGifts(win)); assert.ok(departPort(win)); assert.ok(finishSack(win)); assert.equal(win.game.encounterStep,'helen');
  const loss=setup(); assert.ok(rollSack(loss,((dice)=>()=>dice.shift())([1,3]))); assert.equal(loss.game.sack.success,false); assert.equal(loss.game.sackedPalaces,undefined); assert.equal(loss.game.players.blue.cargo.filter(g=>g.kind==='damage').length,0); assert.equal(loss.game.sack.damageIds.length,2); assert.equal(finishSack(loss),false); assert.ok(loadSackDamage(loss)); assert.equal(loss.game.players.blue.cargo.filter(g=>g.kind==='damage').length,2); assert.equal(finishSack(loss),false); assert.ok(transferCargo(loss,'take')); assert.ok(finishSack(loss)); assert.equal(loss.game.encounterStep,'helen'); assert.equal(loss.game.players.blue.cargo.filter(g=>g.kind==='damage' && g.slot).length,2);
  const blocked=setup(); blocked.game.sackedPalaces={lapethos:['red']}; assert.equal(rollSack(blocked),false); assert.ok(choosePalaceAction(blocked,null)); assert.equal(choosePalaceAction(blocked,'sack'),false);
});

test('failed sack with heavy damage in the middle slots leads to shipwreck rather than Helen', () => {
  const r=room(), palace=palaces.find(p=>p.id==='lapethos');
  Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:palace.id,encounter:null});
  r.pieces={blue:{x:palace.x/boardSize.width,y:palace.y/boardSize.height}};
  r.game.players.blue.cargo=Array.from({length:1},(_,i)=>({id:`damage-${i}`,kind:'damage',slot:`gift-${i+3}`}));
  assert.ok(choosePalaceAction(r,'sack')); assert.ok(rollSack(r,()=>1));
  assert.equal(r.game.players.blue.cargo.filter(g=>g.kind==='damage').length,1);
  assert.ok(loadSackDamage(r)); assert.equal(r.game.players.blue.cargo.filter(g=>g.kind==='damage').length,5); [4,5,6].forEach((n,i)=>Object.assign(r.game.players.blue.cargo[i],{slot:`gift-${n}`,weights:{front:'heavy',back:'heavy'}})); assert.equal(finishSack(r),false);
  assert.ok(finishShipwreck(r)); assert.equal(r.game.players.blue.shipwrecked,true);
  assert.equal(r.game.phase,'end'); assert.equal(r.game.sack,null); assert.deepEqual(r.game.players.blue.cargo,[]);
  assert.equal(r.game.encounterStep,'hosting');
});

test('admin die adjustments update palace outcomes and preserve existing cargo and alliances', () => {
  const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos'; r.game.encounter=null;
  r.game.players.blue.cargo.push({id:'existing',kind:'damage',slot:'gift-4'});
  assert.ok(choosePalaceAction(r,'sack')); assert.ok(rollSack(r,((v)=>()=>v.shift())([1,5])));
  assert.ok(adjustPalaceDie(r,1)); assert.deepEqual(r.game.sack.roll.dice,[1,6]); assert.equal(r.game.sack.roll.total,5); assert.equal(r.game.sack.success,true); assert.deepEqual(r.game.sackedPalaces.lapethos,['blue']); assert.deepEqual(r.game.players.blue.cargo.map(g=>g.id),['existing']);
  assert.ok(adjustPalaceDie(r,0)); assert.equal(r.game.sack.success,false); assert.equal(r.game.players.blue.cargo.length,1); assert.equal(r.game.sackedPalaces.lapethos,undefined); assert.equal(adjustPalaceDie(r,2),false);
  assert.ok(loadSackDamage(r)); assert.equal(adjustPalaceDie(r,0),false);
  const d=room(); d.game.phase='hospitality'; d.game.encounterStep='hosting'; d.game.palaceId='lapethos'; assert.ok(choosePalaceAction(d,'diplomacy')); d.game.alliances={lapethos:['blue']}; assert.ok(rollDiplomacy(d,[],((v)=>()=>v.shift())([1,6]))); assert.ok(adjustPalaceDie(d,1)); assert.deepEqual(d.game.diplomacy.roll.dice,[1,1]); assert.equal(d.game.diplomacy.success,false); assert.deepEqual(d.game.alliances.lapethos,['blue']);
});

test('palace rerolls preserve bonuses and reverse outcomes without duplicating effects', () => {
  const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos';
  assert.ok(choosePalaceAction(r,'diplomacy')); r.game.alliances={lapethos:['red']}; assert.ok(rollDiplomacy(r,[],()=>1));
  r.game.diplomacy.roll.modifiers=[{label:'Gifts',value:1}];
  assert.ok(rerollPalaceDice(r,((v)=>()=>v.shift())([1,5]))); assert.equal(r.game.diplomacy.roll.total,5); assert.deepEqual(r.game.alliances.lapethos,['blue']);
  assert.ok(rerollPalaceDice(r,()=>1)); assert.deepEqual(r.game.alliances.lapethos,['red']); assert.equal(r.game.diplomacy.roll.total,1);
  const s=room(); s.game.phase='hospitality'; s.game.encounterStep='hosting'; s.game.palaceId='lapethos';
  assert.ok(choosePalaceAction(s,'sack')); assert.ok(rollSack(s,()=>1));
  assert.ok(rerollPalaceDice(s,((v)=>()=>v.shift())([1,6]))); assert.equal(s.game.players.blue.cargo.length,0); assert.deepEqual(s.game.sackedPalaces.lapethos,['blue']);
  assert.ok(rerollPalaceDice(s,()=>1)); assert.equal(s.game.sack.damageIds.length,4); assert.equal(s.game.players.blue.cargo.length,0); assert.equal(s.game.sackedPalaces.lapethos,undefined);
  assert.ok(rerollPalaceDice(s,()=>1)); assert.equal(s.game.sack.damageIds.length,4);
  assert.ok(loadSackDamage(s)); assert.equal(s.game.players.blue.cargo.length,4); assert.equal(rerollPalaceDice(s,()=>1),false);
});

test('theme schedules follow turn and storm stages', async () => {
  const { themeSchedule } = await import('../src/turn-game.ts');
  assert.equal(themeSchedule({phase:'paris'}), 'paris');
  assert.equal(themeSchedule({phase:'voyage',voyagePlay:1,voyageStage:'inter-voyage',preVoyage:true}), 'voyage');
  assert.equal(themeSchedule({phase:'voyage',voyagePlay:1,voyageStage:'select'}), null);
  assert.equal(themeSchedule({phase:'voyage',voyagePlay:2,voyageStage:'inter-voyage'}), 'voyage');
  assert.equal(themeSchedule({phase:'voyage',voyagePlay:2,stormEncounter:{stage:'roll'}}), 'storm-resolution');
  assert.equal(themeSchedule({phase:'hospitality',encounterStep:'hosting'}), 'encounter');
  assert.equal(themeSchedule({phase:'hospitality',encounterStep:'helen'}), 'encounter');
  assert.equal(themeSchedule({phase:'hospitality',encounterStep:'oracle'}), 'oracle');
  assert.equal(themeSchedule({phase:'end'}), 'repair');
});

test('in-progress diplomacy restores a previous alliance on die adjustment', () => {
  const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos';
  assert.ok(choosePalaceAction(r,'diplomacy')); r.game.alliances={lapethos:['red']}; assert.ok(rollDiplomacy(r,[],((v)=>()=>v.shift())([1,6])));
  assert.deepEqual(r.game.alliances.lapethos,['blue']); assert.ok(adjustPalaceDie(r,1)); assert.deepEqual(r.game.alliances.lapethos,['red']);
  r.game.alliances.lapethos=['red','blue']; initializeTurnGame(r); assert.deepEqual(r.game.alliances.lapethos,['red']);
});

test('admin city gifts draw from the supply and retain their city position', () => {
  const r=room(), count=r.decks.gifts.draw.length, top=r.decks.gifts.draw.at(-1);
  assert.equal(addPalaceGift(r,'missing'),false); assert.equal(r.decks.gifts.draw.length,count);
  r.decks.gifts.faceUp=true; assert.ok(addPalaceGift(r,'lapethos')); assert.ok(addPalaceGift(r,'lapethos'));
  const stored=Object.values(r.boardGifts); assert.equal(stored.length,2); assert.equal(stored[0].front,top.front); assert.equal(stored[0].faceUp,true); assert.equal(stored[1].faceUp,false);
  assert.deepEqual([stored[0].x,stored[0].y],[stored[1].x,stored[1].y]); assert.equal(r.decks.gifts.draw.length,count-2);
  r.decks.gifts.draw=[]; assert.equal(addPalaceGift(r,'lapethos'),false);
});

test('Helen exchange records the starting situation before tokens move', () => {
  for (const [ship, palace, expected] of [[true,true,'both'],[true,false,'ship'],[false,true,'palace'],[false,false,'neither']]) {
    const r=room();
    r.game.palaceId='ugarit';
    const location=palaces.find(p => p.id === 'ugarit');
    r.pieces={blue:{x:location.x/1829,y:location.y/1225}};
    r.game.helens=[
      ...(ship ? [{id:'ship',identity:'illusion',owner:'blue'}] : []),
      ...(palace ? [{id:'here',identity:'illusion',palaceId:'ugarit'}] : []),
      {id:'other',identity:'helen',palaceId:'sidon'}
    ];
    assert.ok(adminSetPhase(r,'hospitality','helen'));
    assert.equal(publicRoom(r).game.helenCase,expected);
  }
});

for (const expert of experts) {
  test(`${expert.name} hospitality stages its expert alongside gifts and supports loading`, () => {
    assert.ok(existsSync(new URL(`../public${expert.front}`, import.meta.url)));
    const r=springRoom(); arrive(r,expert.name);
    assert.ok(drawHospitalityGifts(r));
    const cargo=r.game.players.blue.cargo, token=cargo.find(item=>item.kind==='expert');
    assert.equal(token.name,expert.name);
    assert.equal(cargo.length,r.game.encounter.requested+1);
    assert.ok(r.game.encounter.drawnGiftIds.includes(token.id));
    assert.equal(moveCargo(r,token.id,'gift-4'),false);
    assert.ok(moveCargo(r,token.id,'gift-2'));
    assert.ok(flipCargo(r,token.id));
    assert.equal(token.slot,'gift-2');
    assert.ok(departPort(r));
    assert.ok(r.game.players.blue.cargo.includes(token));
    assert.ok(r.game.players.blue.cargo.some(item=>!item.slot));
    initializeTurnGame(r);
    assert.equal(token.slot,'gift-2');
    assert.equal(r.decks.experts.draw.some(item=>item.name===expert.name),false);
    syncExpertHospitality(r);
    assert.ok(r.decks.hospitality.held.includes(card(expert.name)));
    assert.ok(!r.decks.hospitality.discard.includes(card(expert.name)));
    r.game.encounter=null; r.decks.hospitality.draw=[];
    assert.equal(drawHospitality(r),false);
    assert.ok(moveCargo(r,token.id,null)); syncExpertHospitality(r);
    assert.ok(r.decks.hospitality.discard.includes(card(expert.name)));
    assert.ok(drawHospitality(r));
  });
}

test('expert cards survive saved rooms and stay out through a discard reshuffle', () => {
  const r=room(), expert=experts.find(item=>item.name==='Expert Healer');
  const path=card(expert.name), ordinary=card('Contest');
  r.game.players.red={...r.game.players.blue,cargo:[{...expert,id:'other-expert',slot:'gift-2'}]};
  r.decks.hospitality={draw:[],discard:[path,ordinary]};
  syncExpertHospitality(r);
  assert.deepEqual(r.decks.hospitality.held,[path]);
  const saved=JSON.parse(JSON.stringify(r));
  initializeTurnGame(saved); syncExpertHospitality(saved);
  saved.game.phase='hospitality'; saved.game.encounterStep='hosting'; saved.game.palaceChoice='hospitality'; saved.game.palaceId='lapethos'; saved.game.encounter=null;
  assert.ok(drawHospitality(saved)); assert.equal(saved.game.encounter.path,ordinary);
  saved.game.encounter=null; saved.decks.hospitality.discard=[];
  assert.equal(drawHospitality(saved),false);
  saved.game.players.red.cargo=[]; syncExpertHospitality(saved);
  assert.deepEqual(saved.decks.hospitality.held,[]);
  assert.ok(drawHospitality(saved)); assert.equal(saved.game.encounter.path,path);
});

test('unloaded experts return to their own pool and can be recruited again', () => {
  const r=room(); arrive(r,'Expert Healer');
  assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r));
  assert.equal(r.decks.experts.discard.length,0);
  assert.ok(finishHospitality(r)); completeLook(r); if(r.game.phase==='hospitality' && r.game.encounterStep==='helen') assert.ok(finishHelen(r));
  if(r.game.phase==='hospitality' && r.game.encounterStep==='oracle') assert.ok(finishEncounter(r));
  assert.ok(nextTurn(r)); assert.equal(r.decks.experts.discard.length,1);
  r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceChoice='hospitality'; r.game.palaceId='lapethos';
  assert.ok(r.decks.gifts.discard.every(item=>item.kind!=='expert'));
  r.game.encounter=null; r.decks.hospitality.draw=[card('Expert Healer')];
  assert.ok(drawHospitality(r));
  r.decks.gifts={draw:[],discard:[]};
  assert.ok(drawHospitalityGifts(r));
  assert.equal(r.game.encounter.drawn,0);
  assert.equal(r.game.players.blue.cargo[0].name,'Expert Healer');
  assert.ok(transferCargo(r,'take'));
  assert.ok(r.game.players.blue.cargo[0].slot);
});

test('ordinary hospitality never draws experts', () => {
  const r=room(); arrive(r,'Contest'); assert.ok(drawHospitalityGifts(r));
  assert.ok(r.game.players.blue.cargo.every(item=>item.kind!=='expert'));
  assert.equal(r.decks.experts.draw.length,experts.length);
});

test('all allied palaces generate rank gifts before voyage and upkeep advances without redrawing', () => {
  const r=room(), [first,second]=palaces.slice(0,2);
  r.game.alliances={[first.id]:['blue'],[second.id]:['red']};
  assert.ok(addPalaceGift(r,first.id));
  const oldId=Object.keys(r.boardGifts)[0], oldGift={...r.boardGifts[oldId]}, supply=r.decks.gifts.draw.length;
  r.game.phase='end'; assert.ok(nextTurn(r));
  assert.equal(r.game.turn,2); assert.equal(r.game.phase,'upkeep');
  assert.equal(r.game.players.blue.voyageHand.length,0); assert.equal(r.voyages.blue,undefined);
  assert.deepEqual(r.game.upkeep.palaces.map(entry=>entry.palaceId),[first.id,second.id]);
  assert.equal(r.decks.gifts.draw.length,supply-first.rank-second.rank);
  assert.deepEqual(r.boardGifts[oldId],oldGift);
  for (const palace of [first,second]) {
    const entry=r.game.upkeep.palaces.find(entry=>entry.palaceId===palace.id);
    assert.equal(entry.giftIds.length,palace.rank);
    for (const giftId of entry.giftIds) {
      const gift=r.boardGifts[giftId]; assert.equal(gift.faceUp,false);
      assert.equal(gift.x,palace.x/1829); assert.equal(gift.y,palace.y/1225);
    }
  }
  const count=Object.keys(r.boardGifts).length, entry=r.game.upkeep.palaces[0];
  assert.ok(flipUpkeepGift(r,entry.giftIds[0])); assert.equal(r.boardGifts[entry.giftIds[0]].faceUp,true);
  assert.equal(flipUpkeepGift(r,oldId),false); assert.equal(r.boardGifts[oldId].faceUp,oldGift.faceUp);
  assert.equal(flipUpkeepGift(r,'missing'),false);
  assert.equal(flipUpkeepGift(r,r.game.upkeep.palaces[1].giftIds[0]),false);
  initializeTurnGame(r); assert.equal(Object.keys(r.boardGifts).length,count); assert.deepEqual(r.game.upkeep.ready,[]);
  assert.ok(finishUpkeep(r)); assert.equal(r.game.phase,'upkeep'); assert.deepEqual(r.game.upkeep.ready,['blue']);
  assert.equal(flipUpkeepGift(r,oldId),false);
  initializeTurnGame(r); assert.deepEqual(r.game.upkeep.ready,['blue']); assert.equal(Object.keys(r.boardGifts).length,count);
  assert.ok(finishUpkeep(r)); assert.equal(r.game.phase,'voyage'); assert.equal(r.game.upkeep,null);
  assert.equal(r.game.players.blue.voyageHand.length,4); assert.ok(r.voyages.blue);
  assert.equal(finishUpkeep(r),false); assert.equal(flipUpkeepGift(r,oldId),false);
  assert.ok(Object.values(r.boardGifts).every(gift=>gift.palaceArea==='stored'));
});

test('trade stores generated Rats when space permits and clears circulation at the end', () => {
  const r=room(), [first,second]=palaces.slice(0,2);
  const rat=gifts.find(g=>g.names.front==='Rats');
  const ordinary=gifts.find(g=>g.weights.back==='heavy' && g.names.front!=='Rats' && g.names.back!=='Sea People');
  r.game.alliances={[first.id]:['blue'],[second.id]:['blue']};
  r.decks.gifts={draw:Array(first.rank+second.rank).fill(ordinary).map(g=>({...g})),discard:[]};
  r.decks.gifts.draw[r.decks.gifts.draw.length-1]={...rat};
  r.decks.gifts.draw[second.rank-1]={...rat};
  r.boardGifts={};
  for (let i=0;i<second.rank;i++) r.boardGifts[`full-${i}`]={...ordinary,x:second.x/1829,y:second.y/1225,faceUp:false,palaceArea:'stored'};
  r.game.phase='end'; assert.ok(nextTurn(r));
  const firstRat=r.game.upkeep.palaces[0].giftIds[0], secondRat=r.game.upkeep.palaces[1].giftIds[0];
  assert.equal(r.boardGifts[firstRat].palaceArea,'stored');
  assert.equal(r.boardGifts[secondRat].palaceArea,'circulating');
  assert.ok(finishUpkeep(r));
  assert.ok(r.boardGifts[secondRat]);
  assert.ok(finishUpkeep(r));
  assert.ok(r.boardGifts[firstRat]); assert.equal(r.boardGifts[secondRat],undefined);
  assert.equal(r.decks.gifts.discard.length,first.rank+second.rank-1);
  assert.equal(Object.keys(r.boardGifts).length,second.rank+1);
});

test('upkeep reuses discarded gifts, handles an empty supply and skips unallied palaces', () => {
  const r=room(), [first,second]=palaces.slice(0,2);
  r.game.alliances={[first.id]:['blue'],[second.id]:['green']};
  r.decks.gifts={draw:[],discard:[{...gifts[0]}]};
  r.game.phase='end'; assert.ok(nextTurn(r));
  assert.equal(r.game.upkeep.palaces[0].giftIds.length,1);
  assert.equal(r.game.upkeep.palaces[1].giftIds.length,0);
  assert.equal(Object.keys(r.boardGifts).length,1);
  assert.ok(finishUpkeep(r)); assert.ok(finishUpkeep(r)); assert.equal(r.game.phase,'voyage');
  r.game.alliances={[first.id]:[]}; r.game.phase='end'; assert.ok(nextTurn(r));
  assert.equal(r.game.phase,'voyage'); assert.equal(r.game.upkeep,null);
});

test('multiplayer generates all allied palace gifts once per numbered turn', () => {
  const r=room(), palace=palaces[0];
  r.game.playerOrder=['blue','red'];
  r.game.players.red={voyageHand:[],themeHand:[],cargo:[],voyageSeas:[],voyageThemePending:true};
  r.game.alliances={[palace.id]:['red']};
  r.game.phase='end'; assert.ok(nextTurn(r));
  assert.equal(r.game.activePlayer,'red'); assert.equal(r.game.turn,1); assert.equal(r.game.phase,'voyage');
  assert.equal(Object.keys(r.boardGifts || {}).length,0);
  r.game.phase='end'; assert.ok(nextTurn(r));
  assert.equal(r.game.activePlayer,'blue'); assert.equal(r.game.turn,2); assert.equal(r.game.phase,'upkeep');
  assert.equal(Object.keys(r.boardGifts).length,palace.rank);
  assert.ok(finishUpkeep(r)); r.game.phase='end'; assert.ok(nextTurn(r));
  assert.equal(r.game.activePlayer,'red'); assert.equal(r.game.phase,'voyage');
  assert.equal(Object.keys(r.boardGifts).length,0);
});

test('diplomacy awards one bonus per three fame without limiting the number of groups', () => {
  const gift=gifts.find(item=>item.fame.front===1 && item.weights.front==='light');
  for (const total of [3,4,6,9,16,25,50]) {
    const r=room();
    r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos'; r.game.encounter=null;
    assert.ok(choosePalaceAction(r,'diplomacy'));
    r.game.players.blue.cargo=Array.from({length:total},(_,i)=>({...gift,id:`payment-${i}`,faceUp:true,slot:'gift-1'}));
    const ids=r.game.players.blue.cargo.map(item=>item.id);
    assert.ok(rollDiplomacy(r,ids,()=>1));
    assert.equal(r.game.diplomacy.spent,total);
    assert.equal(r.game.diplomacy.roll.total,Math.floor(total/3)+1);
    assert.deepEqual(r.game.diplomacy.roll.modifiers,[{label:'Gifts',value:Math.floor(total/3)},{label:'Talthybius',value:1}]);
    assert.equal(r.game.players.blue.cargo.length,0);
    assert.equal(r.decks.gifts.discard.length,total);
  }
});

test('diplomacy rejects medium and heavy gifts, mixed payments, and less than three fame', () => {
  const r=room(); Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos',encounter:null});
  assert.ok(choosePalaceAction(r,'diplomacy'));
  const light=gifts.find(g=>g.weights.front==='light' && g.fame.front===1);
  const medium=gifts.find(g=>g.weights.front==='medium');
  const heavy=gifts.find(g=>g.weights.front==='heavy');
  r.game.players.blue.cargo=[{...light,id:'light',slot:'gift-1',faceUp:true},{...medium,id:'medium',slot:'gift-2',faceUp:true},{...heavy,id:'heavy',slot:'gift-4',faceUp:true}];
  for (const ids of [['light'],['medium'],['heavy'],['light','heavy']]) assert.equal(rollDiplomacy(r,ids,()=>1),false);
  assert.equal(r.game.players.blue.cargo.length,3); assert.equal(r.game.diplomacy.roll,null);
});

function upkeepRoom() {
  const r=room(), palace=palaces[0];
  const types=['Fruits','Vessel Red','Rhyton','Kantharos','Amphora Three'];
  r.decks.gifts.draw=Array.from({length:30},(_,i)=>({...gifts.find(g=>g.names.back===types[i%types.length] && g.weights.back==='heavy' && g.weights.front!=='light')}));
  r.game.alliances={[palace.id]:['blue']}; r.game.phase='end'; nextTurn(r);
  r.pieces={blue:{x:palace.x/1829,y:palace.y/1225}};
  return {r,palace,ids:r.game.upkeep.palaces[0].giftIds};
}
test('palace storage is capped by rank and stored gifts persist across upkeep', () => {
  const {r,palace,ids}=upkeepRoom();
  assert.ok(ids.every(id=>r.boardGifts[id].palaceArea==='circulating'));
  for (const id of ids) assert.ok(moveUpkeepGift(r,id,'stored'));
  assert.ok(addPalaceGift(r,palace.id));
  const extra=Object.keys(r.boardGifts).find(id=>!ids.includes(id));
  assert.equal(r.boardGifts[extra].palaceArea,'circulating');
  assert.equal(moveUpkeepGift(r,extra,'stored'),false);
  assert.ok(moveUpkeepGift(r,ids[0],'circulating'));
  assert.ok(moveUpkeepGift(r,extra,'stored'));
  assert.equal(flipUpkeepGift(r,extra),false);
  assert.ok(flipUpkeepGift(r,ids[0]));
  assert.ok(finishUpkeep(r)); r.game.phase='end'; assert.ok(nextTurn(r));
  assert.equal(r.boardGifts[ids[0]],undefined);
  assert.equal(r.boardGifts[extra].palaceArea,'stored');
  assert.equal(flipUpkeepGift(r,ids[0]),false);
  initializeTurnGame(r); assert.equal(r.boardGifts[extra].palaceArea,'stored');
});
test('allied parked ships exchange gifts with either palace area using compatible cargo slots', () => {
  const {r,palace,ids}=upkeepRoom(), giftId=ids[0];
  // Controlled faces exercise weight checks when loading and flipping aboard.
  r.boardGifts[giftId].weights={back:'medium',front:'heavy'};
  assert.equal(moveUpkeepGift(r,giftId,'gift-1'),false);
  assert.equal(moveUpkeepGift(r,giftId,'helen'),false);
  assert.ok(moveUpkeepGift(r,giftId,'gift-2'));
  assert.equal(r.boardGifts[giftId],undefined);
  const loaded=r.game.players.blue.cargo.find(g=>g.id===giftId);
  assert.equal(loaded.slot,'gift-2'); assert.equal(loaded.x,undefined);
  assert.equal(flipUpkeepGift(r,giftId),false); assert.equal(loaded.faceUp,false);
  assert.ok(moveUpkeepGift(r,giftId,'gift-3')); assert.ok(flipUpkeepGift(r,giftId));
  assert.ok(moveUpkeepGift(r,giftId,'stored')); assert.equal(r.game.players.blue.cargo.length,0);
  assert.equal(r.boardGifts[giftId].palaceArea,'stored'); assert.equal(r.boardGifts[giftId].faceUp,true);
  assert.ok(moveUpkeepGift(r,giftId,'gift-4'));
  assert.ok(moveUpkeepGift(r,giftId,'circulating'));
  assert.equal(r.boardGifts[giftId].palaceArea,'circulating');
  const old={...gifts[0],id:'old-ship-gift',faceUp:false,slot:'gift-1'};
  r.game.players.blue.cargo.push(old);
  assert.ok(moveUpkeepGift(r,old.id,'circulating')); assert.equal(flipUpkeepGift(r,old.id),false);
  assert.equal(moveUpkeepGift(r,'missing','stored'),false);
});
test('ship trades reject absent ships, other alliances, damage and occupied cargo spaces', () => {
  const {r,palace,ids}=upkeepRoom(), giftId=ids[0];
  r.boardGifts[giftId].weights={back:'medium',front:'medium'};
  r.pieces.blue={x:0,y:0}; assert.equal(moveUpkeepGift(r,giftId,'gift-2'),false);
  r.pieces.blue={x:palace.x/1829,y:palace.y/1225}; r.game.alliances[palace.id]=['red'];
  assert.equal(moveUpkeepGift(r,giftId,'gift-2'),false);
  r.game.players.blue.cargo.push({...gifts[0],id:'aboard',slot:'gift-2'});
  assert.equal(moveUpkeepGift(r,'aboard','stored'),false);
  r.game.alliances[palace.id]=['blue']; assert.equal(moveUpkeepGift(r,giftId,'gift-2'),false);
  r.game.players.blue.cargo.push({id:'damage',kind:'damage'}); assert.equal(moveUpkeepGift(r,'damage','stored'),false);
  assert.equal(moveUpkeepGift(r,giftId,'bogus'),false);
  assert.ok(finishUpkeep(r)); assert.equal(moveUpkeepGift(r,giftId,'stored'),false);
});

test('saved upkeep migrates arriving gifts and moves excess legacy storage into circulation without redrawing', () => {
  const {r,palace,ids}=upkeepRoom();
  for (const gift of Object.values(r.boardGifts)) delete gift.palaceArea;
  for (let i=0;i<palace.rank+2;i++) r.boardGifts[`legacy-${i}`]={...gifts[0],x:palace.x/1829,y:palace.y/1225};
  const count=Object.keys(r.boardGifts).length;
  initializeTurnGame(r);
  assert.equal(Object.keys(r.boardGifts).length,count);
  assert.ok(ids.every(id=>r.boardGifts[id].palaceArea==='circulating'));
  assert.equal(Object.values(r.boardGifts).filter(g=>g.palaceArea==='stored').length,palace.rank);
  assert.equal(flipUpkeepGift(r,'legacy-0'),false);
});

test('only the city ally can organize gifts, even while their ship is away', async () => {
  const {stackGifts,splitGift}=await import('../src/gift-actions.ts');
  const {moveAllUpkeepGifts}=await import('../src/turn-game.ts');
  const {r,palace,ids}=upkeepRoom();
  r.game.players.red={voyageHand:[],themeHand:[],cargo:[],voyageSeas:[],voyageThemePending:true};
  r.game.alliances[palace.id]=['red']; r.pieces.red={x:0,y:0};
  const giftId=ids[0], gift=r.boardGifts[giftId]; gift.weights={back:'medium',front:'medium'};
  assert.equal(moveUpkeepGift(r,giftId,'stored','blue'),false);
  assert.equal(moveAllUpkeepGifts(r,palace.id,'stored','blue'),false);
  assert.equal(flipUpkeepGift(r,giftId,'blue'),false);
  assert.ok(moveUpkeepGift(r,giftId,'stored','red'));
  assert.ok(flipUpkeepGift(r,giftId,'red'));
  assert.equal(moveUpkeepGift(r,giftId,'gift-2','red'),false);
  const source=gifts.find(g=>g.stacking.front?.key==='ostrich-egg');
  const position={x:palace.x/boardSize.width,y:palace.y/boardSize.height};
  r.boardGifts.a={...source,...position,faceUp:true,palaceArea:'circulating'};
  r.boardGifts.b={...source,...position,faceUp:true,palaceArea:'circulating'};
  assert.equal(stackGifts(r,'a','b','blue'),false);
  assert.ok(stackGifts(r,'a','b','red'));
  assert.equal(splitGift(r,'b','blue'),false);
  assert.ok(splitGift(r,'b','red'));
});

test('a parked allied player can trade during another player’s upkeep without accessing their cargo', () => {
  const {r,palace,ids}=upkeepRoom();
  r.game.players.red={voyageHand:[],themeHand:[],cargo:[],voyageSeas:[],voyageThemePending:true};
  r.game.alliances[palace.id]=['red']; r.pieces.red={...r.pieces.blue};
  const giftId=ids[0]; r.boardGifts[giftId].weights={back:'medium',front:'medium'};
  assert.ok(moveUpkeepGift(r,giftId,'gift-2','red'));
  assert.equal(r.game.players.red.cargo.length,1); assert.equal(r.game.players.blue.cargo.length,0);
  assert.equal(moveUpkeepGift(r,giftId,'stored','blue'),false);
  assert.ok(flipUpkeepGift(r,giftId,'red'));
  assert.ok(moveUpkeepGift(r,giftId,'stored','red'));
  r.pieces.red={x:0,y:0};
  assert.equal(moveUpkeepGift(r,giftId,'gift-2','red'),false);
  assert.ok(flipUpkeepGift(r,giftId,'red'));
});

test('sack must proceed to Helen after gifts or mandatory damage loading', () => {
  const setup = () => {
    const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos'; r.game.encounter=null;
    assert.ok(choosePalaceAction(r,'sack')); return r;
  };
  const win=setup(); assert.equal(finishSack(win),false);
  assert.ok(rollSack(win,((dice)=>()=>dice.shift())([1,6])));
  assert.ok(drawSackGifts(win)); assert.ok(departPort(win)); assert.ok(finishSack(win));
  assert.equal(win.game.phase,'hospitality'); assert.equal(win.game.encounterStep,'helen');
  const loss=setup(); assert.ok(rollSack(loss,((dice)=>()=>dice.shift())([1,3])));
  assert.equal(finishSack(loss),false); assert.ok(loadSackDamage(loss)); assert.equal(finishSack(loss),false);
  assert.ok(transferCargo(loss,'take')); assert.ok(finishSack(loss));
  assert.equal(loss.game.phase,'hospitality'); assert.equal(loss.game.encounterStep,'helen');
  assert.equal(loss.game.players.blue.cargo.filter(g=>g.kind==='damage' && g.slot).length,2);
});

function repairRoom(total=15) {
  const r=room(), palace=palaces[0], gift=gifts.find(item=>item.fame.front===1 && item.weights.front==='light');
  r.game.phase='end';
  r.pieces={blue:{x:palace.x/boardSize.width,y:palace.y/boardSize.height}};
  r.game.players.blue.cargo=[
    ...Array.from({length:total},(_,i)=>({...gift,id:`pay-${i}`,faceUp:true,slot:'gift-1'})),
    ...['gift-4','gift-3','gift-5'].map((slot,i)=>({id:`damage-${i}`,kind:'damage',slot}))
  ];
  return r;
}
test('Master Shipwork after a paid Delay returns the Delay and lets the turn end', () => {
  const r=repairRoom(4), card=catalog.theme.find(path=>path.endsWith('-master-shipwork.webp'));
  r.game.players.blue.themeHand=[card];
  assert.equal(drawRepairDelay(r),true);
  assert.equal(r.game.players.blue.nextVoyageDelays,1);
  assert.ok(playThemeCard(r,'blue',card));
  assert.equal(r.game.players.blue.cargo.some(g=>g.kind==='damage'),false);
  assert.equal(r.game.repairDelayPending,undefined);
  assert.equal(r.game.players.blue.nextVoyageDelays,0);
  assert.ok(nextTurn(r));
});
test('a paid Delay with nothing left to repair does not hold the turn', () => {
  const r=repairRoom(4);
  assert.equal(drawRepairDelay(r),true);
  r.game.players.blue.cargo=r.game.players.blue.cargo.filter(g=>g.kind!=='damage');
  assert.ok(nextTurn(r));
});
test('repairs require a Delay card up front and are optional', () => {
  const r=repairRoom(4), giftsBefore=structuredClone(r.game.players.blue.cargo.filter(g=>g.kind!=='damage'));
  assert.equal(repairShip(r,'damage-2'),false);
  assert.equal(drawRepairDelay(r),true);
  assert.equal(nextTurn(r),false);
  assert.equal(repairShip(r,'missing'),false);
  assert.equal(repairShip(r,'damage-2'),true);
  assert.deepEqual(r.game.players.blue.cargo.filter(g=>g.kind==='damage').map(g=>g.id),['damage-0','damage-1']);
  assert.deepEqual(r.game.players.blue.cargo.filter(g=>g.kind!=='damage'),giftsBefore);
  assert.equal(r.game.repairComplete,true);
  assert.equal(repairShip(r,'damage-0'),false);
});

test('Expert Healer grants one free repair before Delay payments', () => {
  const r=repairRoom(0), healer=experts.find(expert=>expert.name==='Expert Healer');
  r.game.players.blue.cargo.push({...healer,id:'healer',slot:'gift-2'});
  assert.equal(nextTurn(r),false);
  assert.equal(drawRepairDelay(r),false);
  assert.equal(repairShip(r,'damage-0'),true);
  assert.equal(repairShip(r,'damage-2'),false);
  assert.equal(r.game.repairDamageRemoved,1);
  assert.equal(r.game.repairComplete,true);
  assert.equal(drawRepairDelay(r),true);
  assert.equal(repairShip(r,'damage-2'),true);
  assert.equal(r.game.repairDamageRemoved,2);
});

test('repair can remove Rats, including when no damage is aboard', () => {
  const rats=gifts.find(g=>g.names.front==='Rats');
  const r=repairRoom(0);
  r.game.players.blue.cargo=[{...rats,id:'rats',slot:'gift-3',faceUp:true}];
  assert.equal(drawRepairDelay(r),true);
  assert.equal(nextTurn(r),false);
  assert.equal(repairShip(r,'rats'),true);
  assert.equal(r.game.repairComplete,true);
  assert.equal(r.game.players.blue.cargo.length,0);
  assert.equal(r.decks.gifts.discard.filter(g=>g.names?.front==='Rats').length,1);
  assert.equal(repairShip(r,'rats'),false);
});

test('Healer allows a player to choose Rats and damage in either order', () => {
  const rats=gifts.find(g=>g.names.front==='Rats'), healer=experts.find(g=>g.name==='Expert Healer');
  for (const order of [['rats','damage-1'],['damage-1','rats']]) {
    const r=repairRoom(0);
    r.game.players.blue.cargo.push({...rats,id:'rats',slot:'gift-7',faceUp:true},{...healer,id:'healer',slot:'gift-2'});
    assert.equal(repairShip(r,order[0]),true);
    assert.equal(drawRepairDelay(r),true);
    assert.equal(nextTurn(r),false);
    assert.equal(repairShip(r,order[1]),true);
    assert.equal(r.game.repairComplete,true);
    assert.equal(r.decks.gifts.discard.filter(g=>g.names?.front==='Rats').length,1);
    assert.equal(r.game.players.blue.cargo.some(g=>g.id==='damage-0'),true);
  }
});

test('Delay trades a voyage card next turn for one extra chosen repair', () => {
  const r=repairRoom(0), player=r.game.players.blue;
  assert.equal(drawRepairDelay(r),true);
  assert.equal(player.nextVoyageDelays,1);
  assert.equal(drawRepairDelay(r),false);
  assert.equal(nextTurn(r),false);
  assert.equal(repairShip(r,'missing'),false);
  assert.equal(repairShip(r,'damage-0'),true);
  assert.equal(r.game.repairComplete,true);
  assert.deepEqual(player.cargo.filter(g=>g.kind==='damage').map(g=>g.id),['damage-1','damage-2']);
  assert.equal(nextTurn(r),true);
  assert.equal(r.game.phase,'voyage');
  assert.equal(player.voyageHand.length,3);
  // Alone at sea, the delayed opening week passes at once.
  assert.equal(player.voyageDelayTotal,1);
  assert.equal(player.voyageDelays,0);
  assert.equal(player.nextVoyageDelays,undefined);
});

test('Delay repairs stack only while a next voyage card remains', () => {
  const r=repairRoom(0), player=r.game.players.blue;
  player.nextVoyageTwoCards=true;
  assert.equal(drawRepairDelay(r),true);
  assert.equal(repairShip(r,'damage-1'),true);
  assert.equal(drawRepairDelay(r),false);
  assert.equal(nextTurn(r),true);
  assert.equal(player.voyageHand.length,1);
  assert.equal(player.voyageDelayTotal,1);
});

test('repair requires an eligible palace and waits for arrival draws', () => {
  for (const change of [r=>r.pieces.blue={x:0,y:0}, r=>r.game.sackedPalaces={[palaces[0].id]:['red']}, r=>r.game.arrivalDrawsPending=true, r=>r.game.phase='hospitality']) {
    const r=repairRoom(); change(r); const before=structuredClone(r);
    assert.equal(repairShip(r,'damage-0'),false); assert.deepEqual(r,before);
  }
});

test('arrivals draw after voyages finish and resume encounters in order', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]});
  r.decks.theme={draw:[...catalog.theme],discard:[]};
  const order=[...r.game.playerOrder];
  assert.ok(beginGame(r));
  const firstPath=catalog.voyage.find(path=>path.endsWith('-winter-01.webp'));
  r.game.players[order[0]].voyageHand=[firstPath];
  assert.ok(commitVoyage(r,firstPath));
  const secondPath=catalog.voyage.find(path=>path.endsWith('-winter-02.webp'));
  r.game.players[order[1]].voyageHand=[secondPath];
  assert.ok(commitVoyage(r,secondPath,order[1]));
  assert.equal(r.game.activePlayer,order[0]);
  r.game.players[order[0]].voyageSeas=['lykion-pelagos'];
  finishMovement(r,{id:palaces[0].node});
  assert.ok(handoffVoyage(r));
  assert.equal(r.game.players[order[0]].encounterPalace,palaces[0].id);
  assert.equal(r.game.players[order[0]].voyageThemePending,true);
  assert.equal(drawArrivalThemes(r,order[0]),false);
  assert.equal(r.game.handoff,null);
  assert.equal(r.game.phase,'voyage');
  assert.equal(r.game.activePlayer,order[1]);
  assert.equal(r.game.encounter,null);
  r.game.stormEncounter={stage:'arrival'};
  assert.equal(handoffVoyage(r),false);
  delete r.game.stormEncounter;
  finishMovement(r,{id:palaces[1].node});
  assert.ok(handoffVoyage(r));
  assert.equal(r.game.arrivalDrawsPending,true);
  assert.equal(r.game.players[order[1]].voyageThemePending,true);
  assert.ok(drawArrivalThemes(r,order[1]));
  assert.equal(r.game.phase,'end'); assert.equal(r.game.encounter,null);
  assert.equal(nextTurn(r),false);
  assert.ok(drawArrivalThemes(r,order[0]));
  assert.equal(r.game.encounterStep,'hosting');
  const themes=[...r.game.players[order[0]].themeHand];
  assert.ok(themes.length);
  const saved=structuredClone(r); initializeTurnGame(saved);
  assert.deepEqual(saved.game.playerOrder,order);
  assert.deepEqual(saved.game.handoff,r.game.handoff);
  assert.equal(saved.game.phase,'hospitality');
  assert.equal(saved.game.roundPhase,'encounter');
  assert.equal(saved.game.activePlayer,order[0]);
  assert.equal(saved.game.phase,'hospitality');
  assert.equal(saved.game.palaceId,palaces[0].id);
  assert.deepEqual(saved.game.players[order[0]].themeHand,themes);
  assert.ok(choosePalaceAction(saved,'hospitality'));
  saved.game.phase='end';
  assert.ok(nextTurn(saved)); assert.equal(saved.game.handoff,null);
  assert.equal(saved.game.activePlayer,order[1]);
  assert.equal(saved.game.palaceId,palaces[1].id);
  assert.equal(saved.game.encounter,null);
  assert.equal(saved.game.palaceChoice,null);
  assert.equal(saved.game.encounterStep,'hosting');
});

test('games without Paris randomize only the participating seats and persist the result', () => {
  const orders=new Set();
  for(let i=0;i<16;i++) {
    const r=room({started:true,seats:[{color:'blue'},{color:'red'},{color:'green'}]});
    assert.equal(r.game.playerOrder.length,3);
    assert.equal(r.game.playerOrder.includes('yellow'),false);
    orders.add(r.game.playerOrder.join(','));
    const saved=structuredClone(r); initializeTurnGame(saved);
    assert.deepEqual(saved.game.playerOrder,r.game.playerOrder);
    assert.deepEqual(saved.pieces,{});
  }
  assert.ok(orders.size>1);
});

test('saved voyage handoff resumes automatically without requiring a pass action', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]});
  assert.ok(beginGame(r));
  const next=r.game.playerOrder[1];
  delete r.game.voyageStage;
  assert.ok(passVoyage(r));
  r.game.handoff={player:next,phase:'voyage'};
  r.game.phase='handoff';
  initializeTurnGame(r);
  assert.equal(r.game.activePlayer,next);
  assert.equal(r.game.phase,'voyage');
  assert.equal(r.game.handoff,null);
  assert.equal(r.game.players[next].voyageHand.length,4);
  assert.equal(r.game.players[r.game.playerOrder[0]].voyageHand.length,3);
});

test('priority commitments prevent early movement, lock cards, and survive storms and reconnects', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]});
  beginGame(r);
  const [high,low]=r.game.playerOrder;
  const path=n=>catalog.voyage.find(path=>path.endsWith(`-winter-${String(n).padStart(2,'0')}.webp`));
  for(const [color,priorities] of [[high,[9,6]],[low,[3,2]]]) {
    r.game.players[color].voyageStarted=true;
    r.game.players[color].voyageHand=priorities.map(path);
  }
  assert.ok(playVoyage(r,path(9)));
  const before=structuredClone({pieces:r.pieces,storm:r.storm});
  assert.equal(canMoveShip(r),false);
  assert.equal(chooseStormOrder(r,'before'),false);
  assert.equal(passVoyage(r),false);
  assert.ok(commitVoyage(r,path(9)));
  assert.equal(r.game.activePlayer,high);
  assert.ok(playVoyage(r,path(3),low));
  assert.equal(chooseStormOrder(r,'before'),false);
  assert.ok(commitVoyage(r,path(3),low));
  assert.deepEqual(r.storm,before.storm);
  assert.equal(r.game.activePlayer,low);
  assert.deepEqual(r.game.voyageResolution,[low,high]);
  assert.deepEqual(r.game.voyageResolutionOrder,[low,high]);
  assert.equal(playVoyage(r,path(2)),false);
  assert.equal(commitVoyage(r,path(2)),false);
  assert.equal(r.voyageInPlay[low],path(3));
  assert.ok(canMoveShip(r));
  assert.ok(chooseStormOrder(r,'after'));
  assert.ok(canMoveShip(r));
  r.game.stormEncounter={stage:'roll'};
  assert.equal(handoffVoyage(r),false);
  assert.equal(r.game.activePlayer,low);
  const resumed=structuredClone(r); initializeTurnGame(resumed);
  assert.deepEqual(resumed.game.voyageResolution,[low,high]);
  assert.equal(resumed.voyageInPlay[low],path(3));
  delete resumed.game.stormEncounter;
  finishMovement(resumed,{id:'1,3'});
  assert.ok(handoffVoyage(resumed));
  assert.equal(resumed.game.activePlayer,high);
  assert.deepEqual(resumed.game.voyageResolution,[high]);
  assert.deepEqual(resumed.game.voyageResolutionOrder,[low,high]);
  assert.equal(resumed.voyageInPlay[high],path(9));
  assert.equal(resumed.game.voyageStage,'resolve');
  assert.ok(canMoveShip(resumed));
});

test('arrived ships keep their remaining cards and resolve storms without leaving the palace', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]});
  beginGame(r);
  const [first,second]=r.game.playerOrder;
  const path=n=>catalog.voyage.find(path=>path.endsWith(`-winter-${String(n).padStart(2,'0')}.webp`));
  for(const [color,priorities] of [[first,[1,3]],[second,[2,4]]]) {
    r.game.players[color].voyageStarted=true;
    r.game.players[color].voyageHand=priorities.map(path);
  }
  assert.ok(commitVoyage(r,path(1),first)); assert.ok(commitVoyage(r,path(2),second));
  const palace=palaces[0];
  r.pieces[first]={x:palace.x/boardSize.width,y:palace.y/boardSize.height};
  const parked={...r.pieces[first]};
  finishMovement(r,{id:palace.node}); assert.ok(handoffVoyage(r));
  assert.equal(r.game.activePlayer,second);
  assert.equal(r.game.players[first].voyageDone,false);
  assert.deepEqual(r.game.players[first].voyageHand,[path(3)]);
  assert.deepEqual(r.game.palaceArrivals,[{player:first,palaceId:palace.id}]);
  assert.equal(r.voyageInPlay[second],path(2));
  assert.equal(r.game.players[first].lastThemeDraw,null);
  assert.ok(passVoyage(r)); assert.ok(handoffVoyage(r));
  assert.equal(r.game.voyageStage,'select');
  assert.equal(r.game.activePlayer,first);
  assert.ok(commitVoyage(r,path(3),first)); assert.ok(commitVoyage(r,path(4),second));
  assert.deepEqual(r.game.voyageResolution,[first,second]);
  assert.equal(canMoveShip(r),false);
  assert.equal(chooseStormOrder(r,'before'),false);
  const storm=nextStormSite(r.storm);
  assert.ok(passVoyage(r)); assert.ok(handoffVoyage(r));
  assert.deepEqual(r.storm,storm);
  assert.deepEqual(r.pieces[first],parked);
  assert.equal(r.game.players[first].encounterPalace,palace.id);
  assert.equal(r.game.players[first].voyageThemePending,true);
  assert.ok(!r.game.players[first].lastThemeDraw);
  const saved=structuredClone(r); initializeTurnGame(saved);
  assert.deepEqual(saved.game.palaceArrivals,[{player:first,palaceId:palace.id}]);
  assert.ok(passVoyage(saved)); assert.ok(handoffVoyage(saved));
  assert.equal(saved.game.roundPhase,'encounter');
  assert.equal(saved.game.activePlayer,first);
  assert.equal(saved.game.arrivalDrawsPending,true);
  assert.deepEqual(saved.game.palaceArrivals,[{player:first,palaceId:palace.id}]);
});

test('multiplayer arrivals wait for excess theme discards before hospitality', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const g=r.game, [first,second]=g.playerOrder;
  r.decks.theme={draw:[...catalog.theme],discard:[]};
  Object.assign(g,{roundPhase:'encounter',phase:'end',activePlayer:first,arrivalDrawsPending:true});
  for (const color of [first,second]) Object.assign(g.players[color],{voyageDone:true,encounterPalace:palaces[0].id,voyageThemePending:true,voyageSeas:['sea']});
  g.players[first].themeHand=catalog.theme.slice(0,7);
  assert.ok(drawArrivalThemes(r,first)); assert.ok(drawArrivalThemes(r,second));
  assert.equal(g.arrivalDrawsPending,true); assert.equal(g.phase,'end');
  while (g.players[first].themeHand.length>7) assert.ok(discardArrivalTheme(r,0,first));
  assert.equal(g.arrivalDrawsPending,undefined); assert.equal(g.phase,'hospitality');
});

test('a palace arrival finishes independently while the next player sails', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const [first,second]=r.game.playerOrder;
  const path=n=>catalog.voyage.find(p=>p.endsWith(`-winter-${String(n).padStart(2,'0')}.webp`));
  for (const [color,n] of [[first,1],[second,2]]) { r.game.players[color].voyageStarted=true; r.game.players[color].voyageHand=[path(n),path(n+2)]; }
  assert.ok(commitVoyage(r,path(1),first)); assert.ok(commitVoyage(r,path(2),second));
  r.game.players[first].voyageHand=[path(1)];
  r.pieces[first]={x:palaces[0].x/boardSize.width,y:palaces[0].y/boardSize.height}; finishMovement(r,{id:palaces[0].node});
  assert.ok(handoffVoyageNow(r));
  assert.equal(r.game.players[first].voyageFinishPending,undefined); assert.equal(r.game.players[first].voyageDone,true); assert.equal(r.game.activePlayer,second);
  assert.equal(drawArrivalThemes(r,first),false);
  assert.ok(passVoyage(r)); assert.ok(handoffVoyageNow(r));
  assert.equal(r.game.voyageStage,'select'); assert.equal(r.game.activePlayer,second);
  assert.ok(commitVoyage(r,path(4),second));
  assert.equal(drawArrivalThemes(r,first),false); assert.equal(r.game.activePlayer,second);
  assert.equal(r.game.players[first].voyageThemePending,true);
});

test('voyage draws and discards wait for the arrival phase', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const [first,second]=r.game.playerOrder, g=r.game;
  r.decks.theme={draw:['one','two'],discard:[]};
  Object.assign(g,{phase:'voyage',roundPhase:'voyage',voyageStage:'select',activePlayer:second});
  Object.assign(g.players[first],{voyageDone:true,encounterPalace:palaces[0].id,voyageSeas:['sea'],themeHand:catalog.theme.slice(0,7),voyageThemePending:true,voyageFinishPending:true});
  assert.equal(drawArrivalThemes(r,first),false);
  assert.ok(finishVoyage(r,first)); assert.equal(drawArrivalThemes(r,first),false);
  g.roundPhase='encounter'; g.phase='hospitality'; g.encounterStep='arrival';
  assert.ok(drawArrivalThemes(r,first));
  assert.ok(g.players[first].themeHand.length>7); assert.equal(g.activePlayer,second);
  while (g.players[first].themeHand.length>7) assert.ok(discardArrivalTheme(r,0,first));
  assert.equal(g.players[first].themeDiscardPending,undefined);
});

test('solo players draw after every voyage finishes', () => {
  const r=room({started:true,solo:true,seats:[{color:'blue'},{color:'red'}]});
  beginGame(r);
  const [first,second]=r.game.playerOrder;
  const path=n=>catalog.voyage.find(path=>path.endsWith(`-winter-${String(n).padStart(2,'0')}.webp`));
  for (const [color,priority] of [[first,2],[second,1]]) {
    r.game.players[color].voyageStarted=true; r.game.players[color].voyageHand=[path(priority)];
    r.game.players[color].voyageSeas=['lykion-pelagos'];
  }
  assert.ok(commitVoyage(r,path(2),first)); assert.ok(commitVoyage(r,path(1),second));
  finishMovement(r,{id:palaces[0].node}); assert.ok(handoffVoyage(r));
  assert.equal(r.game.players[second].voyageThemePending,true);
  assert.ok(!r.game.players[second].lastThemeDraw);
  assert.equal(drawArrivalThemes(r,second),false);
  assert.equal(r.game.players[first].voyageThemePending,true);
  assert.equal(r.game.activePlayer,first); assert.equal(r.game.roundPhase,'voyage');
  finishMovement(r,{id:palaces[1].node}); assert.ok(handoffVoyage(r));
  assert.deepEqual(r.game.soloArrivalQueue,[second,first]); assert.equal(r.game.activePlayer,second);
  assert.equal(r.game.encounterStep,'arrival'); assert.ok(drawArrivalThemes(r));
  assert.equal(r.game.activePlayer,first); assert.ok(drawArrivalThemes(r));
  assert.equal(r.game.soloArrivalQueue,undefined); assert.equal(r.game.activePlayer,second);
  assert.equal(r.game.encounterStep,'hosting'); assert.ok(r.game.players[first].lastThemeDraw.drawn);
});

test('solo arrival waits for excess cards to be discarded before the next player draws', () => {
  const r=room({started:true,solo:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const g=r.game; g.roundPhase='encounter'; g.phase='hospitality'; g.encounterStep='arrival';
  g.playerOrder=['blue','red']; g.activePlayer='blue'; g.soloArrivalQueue=['blue','red'];
  g.players.blue.encounterPalace=palaces[0].id; g.players.blue.voyageThemePending=true;
  g.players.blue.voyageSeas=['sea']; g.players.blue.themeHand=catalog.theme.slice(0,7);
  g.players.red.voyageThemePending=true; r.decks.theme={draw:['one'],discard:[]};
  assert.ok(drawArrivalThemes(r)); assert.equal(g.activePlayer,'blue'); assert.equal(g.players.blue.themeHand.length,8);
  assert.ok(discardArrivalTheme(r,0)); assert.equal(g.activePlayer,'red');
  assert.equal(g.players.red.voyageThemePending,true);
});

test('palace arrivals record chronological order across palaces and reset on the next turn', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]});
  beginGame(r);
  const [first,second]=r.game.playerOrder;
  const path=n=>catalog.voyage.find(path=>path.endsWith(`-winter-${String(n).padStart(2,'0')}.webp`));
  for(const [color,priority] of [[first,2],[second,1]]) {
    r.game.players[color].voyageStarted=true;
    r.game.players[color].voyageHand=[path(priority)];
  }
  assert.ok(commitVoyage(r,path(2),first)); assert.ok(commitVoyage(r,path(1),second));
  assert.equal(r.game.activePlayer,second);
  finishMovement(r,{id:palaces[0].node});
  // A duplicate arrival cannot change the recorded first palace.
  arriveAtPalace(r,palaces[1]);
  assert.ok(handoffVoyage(r));
  assert.equal(r.game.activePlayer,first);
  finishMovement(r,{id:palaces[1].node}); assert.ok(handoffVoyage(r));
  const arrivals=[{player:second,palaceId:palaces[0].id},{player:first,palaceId:palaces[1].id}];
  assert.deepEqual(r.game.palaceArrivals,arrivals);
  const saved=structuredClone(r); initializeTurnGame(saved);
  assert.deepEqual(saved.game.palaceArrivals,arrivals);
  assert.equal(saved.game.players[second].encounterPalace,palaces[0].id);
  assert.equal(saved.game.activePlayer,second);
  assert.ok(drawArrivalThemes(saved,first)); assert.ok(drawArrivalThemes(saved,second));
  assert.equal(saved.game.players[first].voyageThemePending,false); assert.equal(saved.game.players[second].voyageThemePending,false);
  saved.game.phase='end'; assert.ok(nextTurn(saved)); assert.equal(saved.game.activePlayer,first); assert.equal(saved.game.handoff,null);
  assert.deepEqual(saved.game.palaceArrivals,arrivals);
  saved.game.phase='end'; assert.ok(nextTurn(saved));
  assert.equal(saved.game.turn,2);
  assert.deepEqual(saved.game.palaceArrivals,[]);
  assert.ok(Object.values(saved.game.players).every(player=>!player.encounterPalace));
});

test('storm arrivals record the palace and consume only the interrupted voyage card', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]});
  beginGame(r);
  const [first,second]=r.game.playerOrder;
  const path=n=>catalog.voyage.find(path=>path.endsWith(`-winter-${String(n).padStart(2,'0')}.webp`));
  for(const [color,priorities] of [[first,[3,6]],[second,[4,8]]]) {
    r.game.players[color].voyageStarted=true;
    r.game.players[color].voyageHand=priorities.map(path);
  }
  assert.ok(commitVoyage(r,path(3),first)); assert.ok(commitVoyage(r,path(4),second));
  const palace=palaces[0];
  r.pieces[first]={x:palace.x/boardSize.width,y:palace.y/boardSize.height};
  r.game.stormEncounter={stage:'arrival',palaceId:palace.id,pendingVoyage:true};
  assert.equal(handoffVoyage(r),false);
  const arrival=finishStormArrival(r); assert.equal(arrival.id,palace.id);
  consumeInterruptedVoyage(r); arriveAtPalace(r,arrival);
  assert.ok(handoffVoyage(r));
  assert.equal(r.game.activePlayer,second);
  assert.deepEqual(r.game.palaceArrivals,[{player:first,palaceId:palace.id}]);
  assert.deepEqual(r.game.players[first].voyageHand,[path(6)]);
  assert.equal(r.game.players[first].voyageDone,false);
  assert.equal(r.game.players[first].encounterPalace,palace.id);
});

test('saved encounter handoffs resume directly at the next player', () => {
  const r=room(); initializeTurnGame(r);
  const next='red';
  r.game.players[next]=structuredClone(r.game.players.blue);
  r.game.players[next].encounterPalace=palaces[0].id;
  r.game.playerOrder=['blue',next];
  r.game.roundPhase='encounter';
  r.game.handoff={player:next,phase:'encounter'};
  r.game.phase='handoff';
  initializeTurnGame(r);
  assert.equal(r.game.activePlayer,next);
  assert.equal(r.game.handoff,null);
  assert.equal(r.game.phase,'hospitality');
  assert.equal(r.game.palaceId,palaces[0].id);
});

test('finishing a Helen look ends the encounter after the oracle', () => {
  for (const palaceId of ['enkomi','lapethos']) {
    const r=springRoom(); arrive(r,'Hostage'); r.game.encounter.hostageStage='complete'; r.game.palaceId=palaceId;
    r.game.helens=[{id:'look',identity:'illusion',palaceId:'paphos'}];
    assert.ok(finishHospitality(r));
    if (palaceId==='enkomi') assert.ok(finishEncounterAndContinue(r,'oracle'));
    assert.ok(lookAtHelen(r,'look'));
    assert.ok(finishHelenLook(r));
    assert.equal(r.game.helenLook,null);
    assert.equal(r.game.phase,'end');
  }
});

test('swap and continue completes the Helen comparison in one action', () => {
  const r=springRoom(); arrive(r,'Hostage'); r.game.encounter.hostageStage='complete';
  r.game.helens=[{id:'p',identity:'helen',palaceId:'lapethos'},{id:'s',identity:'illusion',owner:'blue',palaceId:null}];
  assert.ok(finishHospitality(r));
  assert.ok(finishHelen(r,true));
  assert.equal(r.game.helens[0].owner,'blue');
  assert.equal(r.game.helens[1].palaceId,'lapethos');
  assert.equal(r.game.phase,'end');
  assert.equal(finishHelen(r,true),false);
});

test('hero abilities apply to hospitality and alliances', () => {
  const r=springRoom(); arrive(r,'Great Harvest'); r.game.players.green=r.game.players.blue; r.game.activePlayer='green';
  assert.ok(drawHospitalityGifts(r)); assert.equal(r.game.encounter.drawn,6);
  const q=springRoom(); adminSetPhase(q,'hospitality'); q.game.alliances={other:['blue']};
  assert.ok(choosePalaceAction(q,'diplomacy')); let dice=[1,6]; assert.ok(rollDiplomacy(q,[],()=>dice.shift()));
  assert.ok(finishDiplomacy(q)); assert.equal(q.game.encounter.drawn,2); assert.equal(q.game.encounter.portPending,true);
  assert.equal(finishDiplomacy(q),false); assert.ok(departPort(q)); assert.ok(finishDiplomacy(q));
  const p=springRoom(); arrive(p); p.game.players.yellow=p.game.players.blue; p.game.activePlayer='yellow';
  assert.equal(choosePalaceAction(p,'sack'),false); assert.ok(drawHospitalityGifts(p)); assert.ok(departPort(p));
  assert.equal(choosePalaceAction(p,'sack'),false);
});

test('a storm-finished player waits to draw while others sail', () => {
  const r=room({started:true,seats:[{color:'red'},{color:'blue'}]}); beginGame(r);
  const g=r.game; g.roundPhase='voyage'; g.phase='voyage'; g.activePlayer='blue';
  g.players.red.encounterPalace=palaces[0].id; g.players.red.voyageDone=true;
  g.players.red.voyageThemePending=true; g.players.red.voyageSeas=['lykion-pelagos'];
  g.players.blue.voyageDone=false;
  assert.equal(drawArrivalThemes(r,'blue'),false);
  assert.equal(drawArrivalThemes(r,'red'),false);
  assert.equal(g.activePlayer,'blue'); assert.equal(g.phase,'voyage');
  g.roundPhase='encounter'; assert.ok(drawArrivalThemes(r,'red'));
  assert.equal(g.players.red.lastThemeDraw.requested,2);
  assert.equal(drawArrivalThemes(r,'red'),false);
});

for (const solo of [false,true]) test(`ships at sea draw after all voyages finish in ${solo ? 'solo' : 'multiplayer'} mode`, () => {
  const r=room({seats:[{color:'red'},{color:'blue'}],solo});
  r.decks.theme={draw:['1','2','3','4','5','6'],discard:[]};
  beginGame(r); const g=r.game;
  g.playerOrder=['red','blue']; g.activePlayer='red'; g.voyageStage='resolve'; g.voyageResolution=['red','blue'];
  g.players.red.voyageSeas=['sea']; g.players.blue.voyageSeas=[]; g.phase='end';
  assert.ok(handoffVoyage(r)); assert.equal(g.players.red.themeHand.length,0); assert.equal(g.players.blue.themeHand.length,0);
  assert.equal(drawArrivalThemes(r,'red'),false); g.phase='end'; assert.ok(handoffVoyage(r));
  assert.equal(g.roundPhase,'encounter'); assert.ok(drawArrivalThemes(r,'red')); assert.ok(drawArrivalThemes(r,'blue'));
  assert.equal(g.players.red.themeHand.length,3); assert.equal(g.players.blue.themeHand.length,1);
});

test('a sea arrival advances after required theme discards', () => {
  const r=room({seats:[{color:'blue'},{color:'red'}],solo:true}); beginGame(r);
  const g=r.game; g.playerOrder=['blue','red']; g.activePlayer='blue'; g.roundPhase='encounter'; g.phase='end';
  g.players.blue.voyageDone=true; g.players.blue.voyageThemePending=true; g.players.blue.voyageSeas=[];
  g.players.blue.themeHand=catalog.theme.slice(0,7);
  assert.ok(drawArrivalThemes(r)); assert.equal(g.players.blue.themeHand.length,8); assert.equal(g.activePlayer,'blue');
  assert.ok(discardArrivalTheme(r,0)); assert.equal(g.players.blue.themeHand.length,7); assert.equal(g.activePlayer,'red');
});

test('shipwreck discards the hand and skips the player for the rest of the round', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'},{color:'green'}]});
  r.decks.theme={draw:[...catalog.theme],discard:[]}; beginGame(r);
  const [wrecked, next, last]=r.game.playerOrder, g=r.game;
  const path=n=>catalog.voyage.find(p=>p.endsWith(`-winter-${String(n).padStart(2,'0')}.webp`));
  for (const [color, cards] of [[wrecked,[1,4]],[next,[2,5]],[last,[3,6]]]) g.players[color].voyageHand=cards.map(path);
  for (const [color,n] of [[wrecked,1],[next,2],[last,3]]) assert.ok(commitVoyage(r,path(n),color));
  assert.equal(g.activePlayer,wrecked);
  g.players[wrecked].encounterPalace=palaces[0].id; g.palaceArrivals=[{player:wrecked,palaceId:palaces[0].id}];
  g.stormEncounter={stage:'shipwreck',sea:'lykion-pelagos',tokens:[],pendingVoyage:true};
  assert.ok(finishShipwreck(r)); assert.deepEqual(g.players[wrecked].voyageHand,[]);
  assert.equal(r.decks['voyage-winter'].discard.filter(card=>card===path(1)).length,1);
  assert.equal(r.decks['voyage-winter'].discard.filter(card=>card===path(4)).length,1);
  assert.equal(g.players[wrecked].encounterPalace,null); assert.deepEqual(g.palaceArrivals,[]);
  assert.ok(handoffVoyage(r)); assert.equal(g.activePlayer,next);
  assert.ok(passVoyage(r)); assert.ok(handoffVoyage(r)); assert.equal(g.activePlayer,last);
  assert.ok(passVoyage(r)); assert.ok(handoffVoyage(r)); assert.equal(g.voyageStage,'select');
  assert.equal(commitVoyage(r,path(4),wrecked),false);
  assert.ok(commitVoyage(r,path(5),next)); assert.ok(commitVoyage(r,path(6),last));
  assert.ok(passVoyage(r)); assert.ok(handoffVoyage(r)); assert.ok(passVoyage(r)); assert.ok(handoffVoyage(r));
  assert.equal(g.roundPhase,'encounter'); assert.equal(g.activePlayer,next);
  assert.ok(drawArrivalThemes(r,last)); assert.ok(drawArrivalThemes(r,next));
  assert.equal(g.activePlayer,last); assert.ok(nextTurn(r));
  assert.equal(g.turn,2); assert.equal(g.players[wrecked].shipwrecked,false); assert.equal(g.players[wrecked].voyageHand.length,4);
});

test('Talthybius gains one diplomacy, stacking with the Chief Herald and surviving adjusted rolls', () => {
  const setup=slot=>{
    const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos';
    r.game.players.blue.cargo=[{id:'herald',kind:'expert',front:'/experts/chief-herald.webp',slot}];
    assert.ok(choosePalaceAction(r,'diplomacy')); return r;
  };
  const aboard=setup('gift-2');
  assert.ok(rollDiplomacy(aboard,[],((dice)=>()=>dice.shift())([1,5])));
  assert.deepEqual(aboard.game.diplomacy.roll.modifiers,[{label:'Talthybius',value:1},{label:'Chief Herald',value:1}]);
  assert.equal(aboard.game.diplomacy.roll.total,6); assert.equal(aboard.game.diplomacy.success,true);
  assert.deepEqual(aboard.game.alliances.lapethos,['blue']);
  assert.ok(adjustPalaceDie(aboard,0)); assert.equal(aboard.game.diplomacy.roll.total,5); assert.equal(aboard.game.diplomacy.success,true);
  assert.ok(rerollPalaceDice(aboard,((dice)=>()=>dice.shift())([1,1]))); assert.equal(aboard.game.diplomacy.roll.total,2); assert.equal(aboard.game.diplomacy.success,false);
  const staged=setup(null); assert.ok(rollDiplomacy(staged,[],((dice)=>()=>dice.shift())([1,6])));
  assert.deepEqual(staged.game.diplomacy.roll.modifiers,[{label:'Talthybius',value:1}]); assert.equal(staged.game.diplomacy.success,true);
  const other=room({seats:[{color:'blue'},{color:'red'}],solo:false});
  Object.assign(other.game,{activePlayer:'red',phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos'});
  assert.ok(choosePalaceAction(other,'diplomacy')); assert.ok(rollDiplomacy(other,[],()=>1));
  assert.deepEqual(other.game.diplomacy.roll.modifiers,[]);
});

test('redeeming compared phantoms removes one and records five fame per token', async () => {
  const {redeemPhantom} = await import('../src/turn-game.ts');
  const r=springRoom(); arrive(r,'Hostage'); r.game.encounter.hostageStage='complete';
  r.game.helens=[{id:'palace',identity:'illusion',palaceId:'lapethos'},{id:'ship',identity:'illusion',owner:'blue'},{id:'other',identity:'illusion',palaceId:'paphos'}];
  assert.equal(redeemPhantom(r,'ship'),false); assert.ok(finishHospitality(r));
  assert.equal(redeemPhantom(r,'other'),false); assert.equal(redeemPhantom(r,'missing'),false);
  assert.ok(redeemPhantom(r,'ship')); assert.equal(r.game.players.blue.redeemedPhantomFame,5);
  assert.deepEqual(r.game.helens.map(t=>t.id),['ship','other'],'with two phantoms the palace one is redeemed');
  assert.equal(redeemPhantom(r,'ship'),false); assert.equal(r.game.players.blue.redeemedPhantomFame,5,'only one phantom per Helen phase');
  assert.ok(finishHelen(r));
  assert.equal(redeemPhantom(r,'other'),false);
});

test('after redeeming a phantom the remaining Helen can move to either location', async () => {
  const {redeemPhantom} = await import('../src/turn-game.ts');
  for (const phantomAt of ['ship','palace']) {
    const r=springRoom(); arrive(r,'Hostage'); r.game.encounter.hostageStage='complete';
    r.game.helens=[{id:'palace',identity:phantomAt==='palace' ? 'illusion' : 'princess-1',palaceId:'lapethos'},{id:'ship',identity:phantomAt==='ship' ? 'illusion' : 'princess-1',owner:'blue'}];
    assert.ok(finishHospitality(r)); assert.ok(redeemPhantom(r,phantomAt));
    assert.equal(publicRoom(r).game.helenOptions.canCompare,false); assert.equal(publicRoom(r).game.helenOptions.canSwap,true);
    const survivor=r.game.helens[0], originallyAboard=!!survivor.owner;
    assert.ok(swapHelens(r)); assert.equal(!!survivor.owner,!originallyAboard);
    if (survivor.owner) assert.equal(survivor.faceUp,false);
    assert.ok(swapHelens(r)); assert.equal(!!survivor.owner,originallyAboard);
    assert.ok(finishHelen(r)); assert.equal(swapHelens(r),false);
  }
});

test('bulk upkeep moves palace gifts without exceeding storage or changing ship cargo', async () => {
  const {moveAllUpkeepGifts}=await import('../src/turn-game.ts');
  const {r,palace,ids}=upkeepRoom();
  assert.ok(addPalaceGift(r,palace.id));
  const extra=Object.keys(r.boardGifts).find(id=>!ids.includes(id));
  const shipGift={...r.boardGifts[extra],id:'aboard',slot:'gift-1'}; r.game.players.blue.cargo.push(shipGift);
  assert.equal(moveAllUpkeepGifts(r,'wrong','stored'),false);
  assert.equal(moveAllUpkeepGifts(r,palace.id,'stored','red'),false);
  assert.ok(moveAllUpkeepGifts(r,palace.id,'stored'));
  assert.equal(Object.values(r.boardGifts).filter(g=>g.palaceArea==='stored').length,palace.rank);
  assert.equal(Object.values(r.boardGifts).filter(g=>g.palaceArea==='circulating').length,1);
  assert.equal(moveAllUpkeepGifts(r,palace.id,'stored'),false);
  assert.ok(moveAllUpkeepGifts(r,palace.id,'circulating'));
  assert.ok(Object.values(r.boardGifts).every(g=>g.palaceArea==='circulating'));
  assert.equal(r.game.players.blue.cargo.at(-1),shipGift);
  assert.ok(finishUpkeep(r)); assert.equal(moveAllUpkeepGifts(r,palace.id,'stored'),false);
});

test('light gifts cannot be stored and saved or flipped light gifts circulate', async () => {
  const {moveAllUpkeepGifts}=await import('../src/turn-game.ts');
  const {r,palace}=upkeepRoom();
  const x=palace.x/1829, y=palace.y/1225;
  r.boardGifts={light:{id:'light',front:'/test-light',back:'/test-light',x,y,faceUp:true,weights:{front:'light',back:'light'},palaceArea:'circulating'}, mixed:{id:'mixed',front:'/test-mixed',back:'/test-mixed',x,y,faceUp:false,weights:{front:'light',back:'heavy'},palaceArea:'circulating'}, legacy:{id:'legacy',front:'/test-legacy',back:'/test-legacy',x,y,faceUp:true,weights:{front:'light',back:'light'},palaceArea:'stored'}};
  r.game.upkeep.palaces[0].giftIds=['light','mixed','legacy'];
  assert.equal(moveUpkeepGift(r,'light','stored'),false);
  initializeTurnGame(r); assert.equal(r.boardGifts.legacy.palaceArea,'circulating');
  assert.ok(moveAllUpkeepGifts(r,palace.id,'stored')); assert.equal(r.boardGifts.mixed.palaceArea,'stored');
  assert.equal(r.boardGifts.light.palaceArea,'circulating'); assert.equal(r.boardGifts.legacy.palaceArea,'circulating');
  assert.ok(flipUpkeepGift(r,'mixed')); assert.equal(r.boardGifts.mixed.palaceArea,'circulating');
  assert.equal(moveUpkeepGift(r,'mixed','stored'),false);
});

test('palace stores soldiers and gifts in separate rank-sized capacities', async () => {
  const {moveAllUpkeepGifts}=await import('../src/turn-game.ts');
  const {palaceStoredCounts}=await import('../src/palace-gifts.ts');
  const {r,palace}=upkeepRoom(), soldier=gifts.find(g=>g.names.back==='Sea People'), x=palace.x/1829, y=palace.y/1225;
  r.boardGifts={};
  for (let i=0;i<palace.rank+1;i++) {
    r.boardGifts[`gift-${i}`]={id:`gift-${i}`,front:`/test-${i}`,back:'/test',x,y,faceUp:true,weights:{front:'heavy'},palaceArea:'circulating'};
    r.boardGifts[`soldier-${i}`]={...soldier,id:`soldier-${i}`,x,y,faceUp:false,palaceArea:'circulating'};
  }
  assert.ok(moveAllUpkeepGifts(r,palace.id,'stored'));
  assert.deepEqual(palaceStoredCounts(Object.values(r.boardGifts)),{gifts:palace.rank,soldiers:palace.rank});
  assert.equal(moveUpkeepGift(r,`gift-${palace.rank}`,'stored'),false);
  assert.equal(moveUpkeepGift(r,`soldier-${palace.rank}`,'stored'),false);
  assert.ok(moveUpkeepGift(r,'soldier-0','circulating'));
  assert.ok(moveUpkeepGift(r,`soldier-${palace.rank}`,'stored'));
  assert.deepEqual(palaceStoredCounts(Object.values(r.boardGifts)),{gifts:palace.rank,soldiers:palace.rank});
  assert.ok(moveAllUpkeepGifts(r,palace.id,'circulating'));
  assert.deepEqual(palaceStoredCounts(Object.values(r.boardGifts)),{gifts:0,soldiers:0});
});

test('flipping a stored gift respects the destination category capacity', async () => {
  const {r,palace}=upkeepRoom(), soldier=gifts.find(g=>g.names.back==='Sea People' && g.weights.front!=='light'), x=palace.x/1829,y=palace.y/1225;
  r.boardGifts={};
  for(let i=0;i<palace.rank;i++) r.boardGifts[`soldier-${i}`]={...soldier,id:`soldier-${i}`,x,y,faceUp:false,palaceArea:'stored'};
  r.boardGifts.flipped={...soldier,id:'flipped',x,y,faceUp:true,palaceArea:'stored'};
  r.game.upkeep.palaces[0].giftIds=['flipped'];
  assert.ok(flipUpkeepGift(r,'flipped')); assert.equal(r.boardGifts.flipped.palaceArea,'circulating');
  assert.equal(moveUpkeepGift(r,'flipped','stored'),false);
});

test('successful sack uses only the Helens on the ship and at the sacked palace', () => {
  for (const [aboard,atPalace] of [[true,true],[false,true],[true,false],[false,false]]) {
    const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceChoice='sack'; r.game.palaceId='lapethos';
    r.game.sack={roll:{dice:[1,6],difference:5,modifiers:[],total:5},success:true};
    r.game.helens=[{id:'other',identity:'princess-2',palaceId:'paphos'},...(aboard?[{id:'ship',identity:'helen',owner:'blue'}]:[]),...(atPalace?[{id:'palace',identity:'princess-1',palaceId:'lapethos'}]:[])];
    assert.ok(drawSackGifts(r)); assert.ok(departPort(r));
    assert.ok(finishSack(r)); assert.equal(r.game.encounterStep,'helen');
    assert.equal(r.game.helens.find(t=>t.id==='other').palaceId,'paphos');
    if (aboard && atPalace) {
      assert.equal(publicRoom(r).game.helenOptions.canCompare,true);
      assert.ok(swapHelens(r)); assert.equal(r.game.helens.find(t=>t.id==='palace').owner,'blue');
    } else if (atPalace) {
      const taken=r.game.helens.find(t=>t.id==='palace'); assert.equal(taken.owner,'blue'); assert.equal(taken.faceUp,false);
      assert.equal(publicRoom(r).game.helens.find(t=>t.id==='palace').identity,undefined);
      assert.equal(r.game.helenSourcePalaceId,'lapethos');
    } else {
      assert.equal(r.game.helenMode,'none'); assert.equal(r.game.helenLook,null);
      if (aboard) assert.equal(r.game.helens.find(t=>t.id==='ship').owner,'blue');
    }
  }
});

test('Warrior Poet rolls a differential plus ship damage before drawing gifts', async () => {
  const {rollWarriorPoet}=await import('../src/turn-game.ts');
  for (const count of [0,2]) {
    const r=springRoom(); arrive(r,'Warrior Poet');
    r.game.players.blue.cargo.push(...Array.from({length:count},(_,i)=>({id:`damage-${i}`,kind:'damage',slot:`gift-${i+3}`})));
    r.game.players.blue.cargo.push({id:'staged-damage',kind:'damage',slot:null});
    assert.equal(resolveVariable(r,99),false); assert.equal(drawHospitalityGifts(r),false);
    assert.ok(rollWarriorPoet(r,((dice)=>()=>dice.shift())([2,5])));
    assert.deepEqual(r.game.encounter.warriorPoetRoll,{dice:[2,5],difference:3,modifiers:[{label:'Ship damage',value:count}],total:3+count});
    assert.equal(r.game.encounter.requested,3+count); assert.equal(r.game.encounter.drawPending,true); assert.equal(r.game.encounter.needsValue,false);
    assert.equal(rollWarriorPoet(r),false); assert.equal(resolveVariable(r,99),false);
    initializeTurnGame(r); assert.equal(r.game.encounter.warriorPoetRoll.total,3+count);
    assert.ok(drawHospitalityGifts(r)); assert.equal(r.game.encounter.drawn,3+count); assert.equal(rollWarriorPoet(r),false);
  }
  const other=springRoom(); arrive(other,'Contest'); assert.equal(rollWarriorPoet(other),false);
});

test('aboard Sea Peoples add to sacks without being spent', () => {
  const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos';
  const soldier=gifts.find(g=>g.names.back==='Sea People');
  r.game.players.blue.cargo=[{...soldier,id:'aboard',faceUp:false,slot:'gift-4'},{...soldier,id:'staged',faceUp:false,slot:null}];
  assert.ok(choosePalaceAction(r,'sack')); assert.ok(rollSack(r,()=>1));
  assert.equal(r.game.sack.roll.total,1); assert.equal(r.game.sack.target,4); assert.equal(r.game.sack.damageIds.length,3);
  assert.ok(r.game.players.blue.cargo.some(g=>g.id==='aboard'));
});

test('successful sack awards three gifts per rank before the player can continue', () => {
  const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos'; r.game.encounter=null;
  assert.ok(choosePalaceAction(r,'sack')); assert.ok(rollSack(r,((dice)=>()=>dice.shift())([1,6])));
  assert.equal(finishSack(r),false);
  assert.ok(drawSackGifts(r)); assert.equal(r.game.encounter.requested,6); assert.equal(r.game.encounter.drawn,6);
  assert.equal(r.game.encounter.drawnGiftIds.length,6); assert.equal(r.game.players.blue.cargo.length,6);
  assert.equal(drawSackGifts(r),false); assert.equal(finishSack(r),false);
  assert.equal(rerollPalaceDice(r,()=>1),false);
  initializeTurnGame(r); assert.equal(drawSackGifts(r),false); assert.equal(r.game.encounter.portPending,true);
  assert.ok(departPort(r)); assert.ok(finishSack(r)); assert.equal(r.game.encounterStep,'helen');
  const loss=room(); loss.game.phase='hospitality'; loss.game.encounterStep='hosting'; loss.game.palaceId='lapethos'; loss.game.encounter=null;
  assert.ok(choosePalaceAction(loss,'sack')); assert.ok(rollSack(loss,()=>1)); assert.equal(drawSackGifts(loss),false);
});

test('successful sacks remove alliances and rerolls restore them when the sack fails', () => {
  const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos'; r.game.alliances={lapethos:['red']};
  assert.ok(choosePalaceAction(r,'sack')); assert.ok(rollSack(r,((dice)=>()=>dice.shift())([1,6])));
  assert.equal(r.game.alliances.lapethos,undefined); assert.deepEqual(r.game.sackedPalaces.lapethos,['blue']);
  assert.ok(rerollPalaceDice(r,()=>1)); assert.deepEqual(r.game.alliances.lapethos,['red']); assert.equal(r.game.sackedPalaces.lapethos,undefined);
  assert.ok(rerollPalaceDice(r,((dice)=>()=>dice.shift())([1,6]))); assert.equal(r.game.alliances.lapethos,undefined);
});

test('old sacked alliances are removed and cannot generate trade gifts', () => {
  const r=room(), sacked=palaces[0], ally=palaces[1];
  r.game.alliances={[sacked.id]:['blue'],[ally.id]:['blue']}; r.game.sackedPalaces={[sacked.id]:['red']};
  initializeTurnGame(r); assert.equal(r.game.alliances[sacked.id],undefined);
  r.game.alliances[sacked.id]=['blue']; r.game.phase='end'; const supply=r.decks.gifts.draw.length;
  assert.ok(nextTurn(r)); assert.deepEqual(r.game.upkeep.palaces.map(p=>p.palaceId),[ally.id]);
  assert.equal(r.decks.gifts.draw.length,supply-ally.rank);
  r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId=sacked.id; r.game.encounter=null; r.game.palaceChoice=null; r.game.diplomacy=null;
  assert.equal(choosePalaceAction(r,'diplomacy'),false);
});

test('Master Shipwork makes every voyage card priority zero until lost', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const [first,second]=r.game.playerOrder;
  const path=n=>catalog.voyage.find(p=>p.endsWith(`-winter-${String(n).padStart(2,'0')}.webp`));
  for (const color of [first,second]) { r.game.players[color].voyageStarted=true; r.game.players[color].voyagePlay=3; }
  r.game.players[first].voyageHand=[path(9),path(8)]; r.game.players[second].voyageHand=[path(3),path(2)];
  r.game.players[first].masterShipwork='/cards/theme/045-master-shipwork.webp';
  assert.ok(commitVoyage(r,path(9),first)); assert.ok(commitVoyage(r,path(3),second));
  assert.deepEqual(r.game.voyageResolution,[first,second]);
  assert.equal(voyageCardPriority(path(9),r.game.players[first]),0);
  r.game.voyageStage='select'; r.game.voyageCommitted={};
  assert.ok(commitVoyage(r,path(8),first)); assert.ok(commitVoyage(r,path(2),second));
  assert.deepEqual(r.game.voyageResolution,[first,second]);
  delete r.game.players[first].masterShipwork;
  assert.equal(voyageCardPriority(path(8),r.game.players[first]),8);
  assert.equal(voyageCardPriority(path(2),r.game.players[second]),2);
});

test('Night Attack requires exceeding palace rank and ignores defenders after hospitality', async () => {
  const {playThemeCard}=await import('../src/theme-cards.ts');
  const palace=palaces.find(p=>p.id==='lapethos'), soldier=gifts.find(g=>g.names.back==='Sea People');
  const setup=()=>{ const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId=palace.id; r.boardGifts={guard:{...soldier,faceUp:false,x:palace.x/boardSize.width,y:palace.y/boardSize.height}}; return r; };
  const normal=setup(); assert.ok(choosePalaceAction(normal,'sack')); assert.ok(rollSack(normal,((v)=>()=>v.shift())([1,5]))); assert.equal(normal.game.sack.target,4); assert.equal(normal.game.sack.roll.total,3); assert.equal(normal.game.sack.damageIds.length,1);
  const tie=setup(); assert.ok(choosePalaceAction(tie,'sack')); assert.ok(rollSack(tie,((v)=>()=>v.shift())([1,6]))); assert.equal(tie.game.sack.success,false); assert.equal(tie.game.sack.damageIds.length,0);
  for (const color of ['blue','yellow']) {
    const r=setup(), card='/cards/theme/013-night-attack.webp';
    if (color==='yellow') { r.game.players.yellow=r.game.players.blue; r.game.activePlayer='yellow'; }
    r.game.palaceChoice='hospitality'; r.game.encounter={needsValue:false,drawPending:false,portPending:true};
    r.game.players[color].themeHand=[card]; r.decks.theme={draw:[],discard:[]}; r.decks.gifts={draw:[],discard:[]};
    r.game.players[color].cargo=[{...gifts[0],id:'staged',slot:null}];
    assert.ok(playThemeCard(r,color,card)); assert.deepEqual(r.decks.theme.discard,[card]);
    assert.equal(r.game.encounter.portPending,false); assert.deepEqual(r.game.players[color].cargo,[]);
    assert.ok(rollSack(r,((v)=>()=>v.shift())([1,3]))); assert.equal(r.game.sack.target,2); assert.equal(r.game.sack.success,false); assert.ok(adjustPalaceDie(r,1)); assert.equal(r.game.sack.roll.total,3); assert.equal(r.game.sack.success,true);
  }
});

test('Rats wait to be loaded like damage and then cannot be unloaded, displaced, or paid', async () => {
  const { paymentReferences } = await import('../src/gift-payments.ts');
  const r=room(); arrive(r); const rats=gifts.find(g=>g.names.front==='Rats');
  r.decks.gifts.draw=[rats]; r.decks.gifts.discard=[]; r.game.encounter.requested=1;
  assert.ok(drawHospitalityGifts(r));
  const cargo=r.game.players.blue.cargo, rat=cargo.find(g=>g.front===rats.front);
  assert.ok(!rat.slot); assert.equal(departPort(r),false,'unloaded Rats block departure');
  assert.equal(moveCargo(r,rat.id,'gift-1'),false,'Rats do not fit the light space');
  assert.ok(moveCargo(r,rat.id,'gift-4'),'Rats fit black heavy slots');
  assert.ok(moveCargo(r,rat.id,'gift-2'),'Rats fit red medium slots');
  assert.equal(moveCargo(r,rat.id,null),false);
  assert.equal(paymentReferences(cargo,rat.id),null);
  const other={...rats,id:'other',front:'/other',names:{front:'Other'},slot:null}; cargo.push(other);
  assert.equal(moveCargo(r,other.id,rat.slot),false);
  transferCargo(r,'dump'); assert.ok(rat.slot);
});

test('damage can be staged individually or unloaded with other cargo', () => {
  const r=room(), cargo=r.game.players.blue.cargo;
  const damage={id:'damage',kind:'damage',slot:null,faceUp:true,weights:{front:'heavy',back:'heavy'}};
  const gift={...gifts.find(g=>g.weights.front==='heavy' && g.names.front!=='Rats'),id:'ordinary',slot:null,faceUp:true};
  cargo.splice(0,cargo.length,damage,gift);
  assert.ok(moveCargo(r,damage.id,'gift-4'));
  assert.ok(moveCargo(r,damage.id,null));
  assert.ok(moveCargo(r,damage.id,'gift-4'));
  assert.equal(moveCargo(r,gift.id,'gift-4'),false);
  assert.ok(moveCargo(r,damage.id,'gift-5'));
  assert.ok(moveCargo(r,gift.id,'gift-4'));
  assert.ok(moveCargo(r,damage.id,'gift-4',false));
  assert.equal(damage.slot,'gift-4'); assert.equal(gift.slot,'gift-5');
  assert.ok(transferCargo(r,'dump'));
  assert.equal(damage.slot,null); assert.equal(gift.slot,null);
  assert.equal(transferCargo(r,'dump'),false);
});

test('staged damage must be loaded before leaving a loading area', () => {
  const r=room(); arrive(r);
  const damage={id:'damage',kind:'damage',slot:'gift-4',faceUp:true,weights:{front:'heavy',back:'heavy'}};
  r.game.players.blue.cargo.push(damage);
  r.game.encounter.portPending=true;
  assert.ok(moveCargo(r,damage.id,null));
  assert.equal(departPort(r),false);
  assert.ok(moveCargo(r,damage.id,'gift-4'));
  assert.ok(departPort(r));
});

test('Loading the Cat discards Rats on the ship', async () => {
  const { canPlaceCargo, shipSlots } = await import('../src/ship-slots.ts');
  for (const load of ['move','flip','take']) {
    const r=room(); arrive(r); const rats=gifts.find(g=>g.names.front==='Rats'), cat=gifts.find(g=>g.names.front==='Cat');
    r.decks.gifts.draw=[cat,rats]; r.decks.gifts.discard=[]; r.game.encounter.requested=2;
    assert.ok(drawHospitalityGifts(r));
    const cargo=r.game.players.blue.cargo, rat=cargo.find(g=>g.front===rats.front), pet=cargo.find(g=>g.front===cat.front);
    assert.ok(cargo.includes(rat)); pet.faceUp=load!=='flip'; if (load==='flip') pet.weights={front:'light',back:'light'};
    if (load==='take') assert.ok(transferCargo(r,'take'));
    else {
      assert.ok(moveCargo(r,pet.id,shipSlots.find(slot=>canPlaceCargo(cargo,pet,slot.id)).id));
      if (load==='flip') { assert.ok(cargo.includes(rat), 'Baboons do not catch Rats'); assert.ok(flipCargo(r,pet.id)); }
    }
    assert.ok(pet.slot && pet.faceUp, load); assert.ok(!cargo.some(g=>g.front===rats.front), load);
    assert.ok(r.decks.gifts.discard.some(g=>g.front===rats.front), load);
  }
});

test('Rats can displace ordinary cargo and must be loaded before departing', () => {
  const r=room(); arrive(r); const rats=gifts.find(g=>g.names.front==='Rats');
  const cargo=r.game.players.blue.cargo;
  for (const slot of ['gift-2','gift-3','gift-4','gift-5','gift-6','gift-7','gift-8']) cargo.push({id:slot,weights:{front:slot==='gift-2'||slot==='gift-8' ? 'medium' : 'heavy',back:'heavy'},faceUp:true,slot});
  r.decks.gifts.draw=[rats]; r.decks.gifts.discard=[]; r.game.encounter.requested=1;
  assert.ok(drawHospitalityGifts(r)); const rat=cargo.find(g=>g.front===rats.front);
  assert.ok(!rat.slot); assert.equal(departPort(r),false);
  assert.ok(moveCargo(r,rat.id,'gift-5')); assert.equal(cargo.find(g=>g.id==='gift-5').slot,null);
  cargo.splice(cargo.findIndex(g=>g.id==='gift-5'),1);
  assert.ok(departPort(r));
});

test('Rats that cannot fit do not block departure and return to the gift pool', () => {
  const r=room(); arrive(r); const rats=gifts.find(g=>g.names.front==='Rats');
  const cargo=r.game.players.blue.cargo;
  for (const slot of ['gift-2','gift-3','gift-4','gift-5','gift-6','gift-7','gift-8']) {
    cargo.push({id:slot,kind:'damage',weights:{front:'medium',back:'medium'},faceUp:true,slot});
  }
  r.decks.gifts.draw=[rats]; r.decks.gifts.discard=[]; r.game.encounter.requested=1;
  assert.ok(drawHospitalityGifts(r));
  assert.ok(cargo.some(g=>g.front===rats.front && !g.slot));
  assert.ok(departPort(r));
  assert.ok(!cargo.some(g=>g.front===rats.front));
  assert.equal(r.decks.gifts.discard.filter(g=>g.front===rats.front).length,1);
});

test('load all loads Rats first, displacing ordinary cargo when needed', () => {
  const r=room(); arrive(r);
  const rats=gifts.find(g=>g.names.front==='Rats');
  const medium=gifts.find(g=>g.weights.front==='medium' && g.names.front!=='Rats' && !g.stacking?.front);
  const cargo=r.game.players.blue.cargo;
  for (const slot of ['gift-2','gift-3','gift-4','gift-5','gift-6','gift-7']) {
    cargo.push({id:slot,kind:'damage',weights:{front:'medium'},faceUp:true,slot});
  }
  cargo.push({...medium,id:'medium',faceUp:true,slot:'gift-8'},{...rats,id:'rats',faceUp:true,slot:null});
  assert.ok(transferCargo(r,'take'));
  assert.equal(cargo.find(g=>g.id==='rats').slot,'gift-8');
  assert.equal(cargo.find(g=>g.id==='medium').slot,null);
});

test('Supply Shortage offers an optional alliance at one lower rank', () => {
  const setup=()=> {
    const r=room({seats:[{color:'blue'},{color:'red'}],solo:false});
    Object.assign(r.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos',activePlayer:'red'});
    r.decks.hospitality.draw=[card('Supply Shortage')];
    assert.ok(choosePalaceAction(r,'hospitality'));
    assert.equal(choosePalaceAction(r,'diplomacy'),false);
    assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r));
    return r;
  };
  const loading=room({seats:[{color:'blue'},{color:'red'}],solo:false});
  Object.assign(loading.game,{phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos',activePlayer:'red'});
  loading.decks.hospitality.draw=[card('Supply Shortage')];
  assert.ok(choosePalaceAction(loading,'hospitality')); assert.ok(drawHospitalityGifts(loading));
  assert.equal(loading.game.encounter.portPending,true);
  loading.game.sackedPalaces={lapethos:['blue']};
  assert.equal(choosePalaceAction(loading,'diplomacy'),false);
  assert.equal(loading.game.encounter.portPending,true);
  loading.game.sackedPalaces={};
  assert.ok(choosePalaceAction(loading,'diplomacy'));
  assert.equal(loading.game.encounter.portPending,false);
  assert.equal(loading.game.diplomacy.supplyShortage,true);
  const declined=setup(); assert.ok(finishHospitality(declined)); assert.equal(declined.game.encounterStep,'helen');
  const r=setup(), palace=palaces.find(p=>p.id==='lapethos');
  assert.ok(choosePalaceAction(r,'diplomacy'));
  assert.equal(choosePalaceAction(r,null),false);
  const rank=palace.rank-1, target=rank*2, dice=[1,1+target];
  assert.ok(rollDiplomacy(r,[],()=>dice.shift()));
  assert.equal(r.game.diplomacy.rank,rank); assert.equal(r.game.diplomacy.success,false);
  assert.ok(adjustPalaceDie(r,1)); assert.equal(r.game.diplomacy.success,true);
  assert.deepEqual(r.game.alliances.lapethos,['red']);
  assert.ok(finishDiplomacy(r)); assert.equal(r.game.encounterStep,'helen');
  const sacked=setup(); sacked.game.sackedPalaces={lapethos:['blue']};
  assert.equal(choosePalaceAction(sacked,'diplomacy'),false);
  assert.ok(finishHospitality(sacked));
});

test('Escape cards let the named hero optionally remove a Helen from a palace or ship', () => {
  for (const [number,hero] of [[1,'green'],[2,'yellow'],[3,'red'],[4,'blue']]) {
    for (const location of ['palace','ship','skip']) {
      const r=room();
      r.game.players[hero]=structuredClone(r.game.players.blue);
      Object.assign(r.game,{phase:'helen-year',helenWilling:false,helenYearCard:`/cards/helen-year/015-escape-${number}.webp`});
      const token=r.game.helens[0];
      if (location==='ship') { token.owner='blue'; delete token.palaceId; }
      const total=r.game.helens.length;
      assert.ok(finishHelenYear(r)); assert.equal(r.game.helenLook.player,hero);
      assert.equal(finishHelenYear(r),false);
      assert.equal(lookAtHelen(r,token.id),null);
      assert.equal(selectEscapeHelen(r,'missing'),false);
      if (location!=='skip') assert.ok(selectEscapeHelen(r,token.id));
      const restored=structuredClone(r);
      assert.ok(finishHelenLook(restored));
      assert.equal(restored.game.helens.length,total-(location==='skip' ? 0 : 1));
      assert.notEqual(restored.game.phase,'helen-year');
    }
  }
});

test('Escape has no effect when Helen is willing, the hero is absent, or no Helen is available', () => {
  for (const scenario of ['willing','absent','empty']) {
    const r=room();
    Object.assign(r.game,{phase:'helen-year',helenWilling:scenario==='willing',helenYearCard:'/cards/helen-year/018-escape-4.webp'});
    if (scenario==='absent') r.game.helenYearCard='/cards/helen-year/015-escape-1.webp';
    if (scenario==='empty') r.game.helens=[];
    assert.ok(finishHelenYear(r)); assert.ok(!r.game.helenLook); assert.notEqual(r.game.phase,'helen-year');
  }
});

test('Helen Year willingness persists until the opposite card is drawn', () => {
  const r=room();
  const unwilling='/cards/helen-year/010-unwilling.webp', season='/cards/helen-year/001-summer.webp', willing='/cards/helen-year/005-willing.webp';
  r.decks['helen-year']={draw:[willing,season,unwilling],discard:[]};
  r.game.phase='end'; assert.ok(nextTurn(r));
  assert.equal(r.game.helenWilling,false);
  assert.equal(publicRoom(r).game.helenWilling,false);
  assert.equal(publicRoom(r).game.helenYearSeasonCard,undefined);
  assert.ok(finishHelenYear(r)); r.game.phase='end'; assert.ok(nextTurn(r));
  assert.equal(r.game.helenWilling,false);
  assert.equal(publicRoom(r).game.helenYearSeasonCard,season);
  assert.ok(finishHelenYear(r)); r.game.phase='end'; assert.ok(nextTurn(r));
  assert.equal(r.game.helenWilling,true);
  assert.equal(r.game.helenYearCard,willing);
  assert.equal(publicRoom(r).game.helenYearSeasonCard,season);
  delete r.game.helenYearSeasonCard;
  assert.equal(publicRoom(r).game.helenYearSeasonCard,season);
});

test('Helen Year reveals one public card per turn before upkeep and recycles discards', () => {
  const r=room();
  r.decks['helen-year']={draw:['/cards/helen-year/001-summer.webp','/cards/helen-year/002-autumn.webp'],discard:[]};
  r.game.phase='end';
  assert.ok(nextTurn(r));
  const first=r.game.helenYearCard;
  assert.equal(r.game.phase,'helen-year');
  assert.equal(publicRoom(r).game.helenYearCard,first);
  assert.ok(finishHelenYear(r));
  assert.equal(r.game.phase,'voyage');
  r.game.phase='end';
  assert.ok(nextTurn(r));
  assert.notEqual(r.game.helenYearCard,first);
  assert.equal(publicRoom(r).game.helenYearSeasonCard,r.game.helenYearCard);
  assert.deepEqual(r.decks['helen-year'].discard,[first]);
  assert.ok(finishHelenYear(r));
  r.game.phase='end';
  assert.ok(nextTurn(r));
  assert.ok(r.game.helenYearCard);
  assert.equal(r.decks['helen-year'].draw.length+r.decks['helen-year'].discard.length,1);
});

test('Useful Contact offers one choice after gifts', () => {
  const r=room(); arrive(r,'Useful Contact');
  assert.equal(chooseUsefulContact(r,'themes'),false);
  assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r));
  r.game.players.blue.themeHand=[]; r.decks.theme.draw=['first','second'];
  assert.equal(finishHospitality(r),false);
  assert.ok(chooseUsefulContact(r,'themes'));
  assert.deepEqual(new Set(r.game.players.blue.themeHand),new Set(['first','second']));
  assert.equal(chooseUsefulContact(r,'helens'),false);
  assert.ok(finishHospitality(r));
});

test('Useful Contact examines up to two distinct palace Helens', () => {
  const r=room(); arrive(r,'Useful Contact'); assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r));
  r.game.helens=[{id:'a',identity:'helen',palaceId:'paphos'},{id:'b',identity:'princess-1',palaceId:'tyre'},{id:'c',identity:'princess-2',owner:'red'}];
  assert.ok(chooseUsefulContact(r,'helens')); assert.equal(r.game.helenLook.remaining,2);
  assert.equal(lookAtHelen(r,'c'),null); assert.equal(lookAtHelen(r,'a').identity,'helen');
  assert.equal(lookAtHelen(r,'b').identity,'princess-1'); assert.equal(lookAtHelen(r,'a'),null);
  assert.ok(finishHelenLook(r)); assert.equal(r.game.encounterStep,'helen');
});

test("Kothar's Gift chooses from discards or draws when neither is available", () => {
  const k=catalog.theme.find(p=>p.endsWith('-kothar.webp')), n=catalog.theme.find(p=>p.endsWith('-kinyras.webp'));
  for (const choice of [k,n,'draw']) {
    const r=room(); arrive(r,"Kothar's Gift"); assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r));
    r.game.players.blue.themeHand=[]; r.decks.theme.discard=choice==='draw' ? [] : [k,n]; r.decks.theme.draw=['fallback'];
    assert.equal(finishHospitality(r),false); assert.equal(chooseKotharsGift(r,'invalid'),false);
    assert.ok(chooseKotharsGift(r,choice)); assert.deepEqual(r.game.players.blue.themeHand,[choice==='draw' ? 'fallback' : choice]);
    assert.equal(chooseKotharsGift(r,choice),false); assert.ok(finishHospitality(r));
  }
});

test('Asaminthos optionally exchanges Divine Patroness for an alliance and hero gifts', () => {
  const patroness=catalog.theme.find(p=>p.endsWith('-divine-patroness.webp'));
  const r=room(); arrive(r,'Asaminthos'); r.game.players.blue.themeHand=[patroness];
  assert.equal(useAsaminthos(r),false); assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r));
  assert.ok(useAsaminthos(r)); assert.ok(r.game.alliances[r.game.palaceId].includes('blue'));
  assert.deepEqual(r.game.players.blue.themeHand,[]); assert.ok(r.decks.theme.discard.includes(patroness));
  assert.equal(r.game.encounter.drawnGiftIds.length,1); assert.equal(useAsaminthos(r),false);
  assert.ok(departPort(r)); assert.ok(finishHospitality(r));
  const skipped=room(); arrive(skipped,'Asaminthos'); assert.ok(drawHospitalityGifts(skipped)); assert.ok(departPort(skipped)); assert.ok(finishHospitality(skipped));
});

test("Kothar's Gift enforces the Theme hand limit after taking a discard", () => {
  const r=room(); arrive(r,"Kothar's Gift"); assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r));
  const k=catalog.theme.find(p=>p.endsWith('-kothar.webp'));
  r.game.players.blue.themeHand=Array(7).fill('existing'); r.decks.theme.discard=[k];
  assert.ok(chooseKotharsGift(r,k)); assert.equal(r.game.players.blue.themeDiscardPending,true);
  assert.equal(finishHospitality(r),false); assert.ok(discardExcessTheme(r,0)); assert.ok(finishHospitality(r));
});

test('Pirate Ally is retained through hospitality and excluded from the Theme hand limit', () => {
  const r=room(); arrive(r,'Pirate Ally'); const path=card('Pirate Ally');
  assert.deepEqual(r.game.players.blue.pirateAllies,[path]); assert.ok(r.decks.hospitality.held.includes(path));
  assert.ok(!r.decks.hospitality.discard.includes(path)); syncExpertHospitality(r);
  assert.ok(r.decks.hospitality.held.includes(path));
  assert.ok(drawHospitalityGifts(r)); assert.ok(departPort(r)); assert.ok(finishHospitality(r));
  assert.deepEqual(r.game.players.blue.pirateAllies,[path]);
});

test('Elite Merchant draws twelve, retains light sides, exchanges by total Fame and returns the rest', () => {
  const r=springRoom(); arrive(r,'Elite Merchant'); const e=r.game.encounter;
  const light=gifts.find(g=>g.names.front==='Lyre'), backLight=gifts.find(g=>g.weights.back==='light' && g.weights.front!=='light'), heavy=gifts.find(g=>g.weights.front!=='light' && g.weights.back!=='light');
  r.decks.gifts.draw=[...Array(10).fill(heavy),backLight,light].map(g=>({...g})); r.decks.gifts.discard=[];
  const own=gifts.find(g=>g.names.front==='Gold Rhyton');
  r.game.players.blue.cargo=[{...own,id:'owned-1',faceUp:true,slot:'gift-1'},{...own,id:'owned-2',faceUp:true,slot:'gift-1'}];
  assert.equal(e.drawPending,true); assert.equal(finishHospitality(r),false); assert.ok(drawHospitalityGifts(r));
  assert.equal(e.drawn,12); assert.equal(e.eliteMerchant.offers.length,2); assert.equal(r.decks.gifts.discard.length,10);
  const offers=e.eliteMerchant.offers; assert.ok(offers.every(g=>g.weights[g.faceUp?'front':'back']==='light'));
  assert.equal(exchangeEliteMerchant(r,[offers[0].id,offers[1].id],['owned-1']),false);
  assert.equal(exchangeEliteMerchant(r,[offers[0].id,offers[0].id],['owned-1','owned-2']),false);
  assert.ok(exchangeEliteMerchant(r,[offers[0].id,offers[1].id],['owned-1','owned-2']));
  assert.equal(e.eliteMerchant.offers.length,0); assert.equal(r.game.players.blue.cargo.length,2);
  assert.ok(r.game.players.blue.cargo.every(g=>g.slot==='gift-1')); assert.ok(finishEliteMerchant(r)); assert.ok(finishHospitality(r));
});

test('Elite Merchant can decline and returns unselected light gifts without recycling them during the draw', () => {
  const r=springRoom(); arrive(r,'Elite Merchant'); const light=gifts.find(g=>g.names.front==='Lyre');
  r.decks.gifts.draw=[{...light}]; r.decks.gifts.discard=[];
  assert.ok(drawHospitalityGifts(r)); assert.equal(r.game.encounter.drawn,1); assert.equal(r.game.encounter.eliteMerchant.offers.length,1);
  assert.ok(finishEliteMerchant(r)); assert.equal(r.decks.gifts.discard.length,1); assert.equal(finishEliteMerchant(r),false); assert.ok(finishHospitality(r));
});

test('Elite Merchant handles stacked gift value and rejects damage and expert payments', async () => {
  const {paymentSelection}=await import('../src/gift-payments.ts');
  const r=springRoom(); arrive(r,'Elite Merchant');
  const offer=gifts.find(g=>g.names.front==='Lyre'), cloth=gifts.find(g=>g.names.back==='Simple Cloth');
  r.decks.gifts.draw=[{...offer}]; r.decks.gifts.discard=[]; assert.ok(drawHospitalityGifts(r));
  const parts=[1,2].map(i=>({...cloth,id:`cloth-${i}`,faceUp:false}));
  r.game.players.blue.cargo=[{...parts[0],id:'stack',slot:'gift-2',components:parts},{id:'expert',kind:'expert',slot:'gift-3'},{id:'damage',kind:'damage',slot:'gift-4'}];
  const offerId=r.game.encounter.eliteMerchant.offers[0].id;
  assert.equal(exchangeEliteMerchant(r,[offerId],['expert']),false);
  assert.equal(exchangeEliteMerchant(r,[offerId],['damage']),false);
  assert.equal(exchangeEliteMerchant(r,[offerId],[paymentSelection([['stack','cloth-1']])]),false);
  assert.ok(exchangeEliteMerchant(r,[offerId],['stack']));
  assert.equal(r.game.players.blue.cargo.some(g=>g.id==='stack'),false);
});

test('trade-only games begin with allies and continue trade without voyages', () => {
  const r=room({seats:[{color:'blue'},{color:'red'}],solo:false});
  r.gameConfiguration={trade:true,voyage:false,encounter:false,helen:false,themes:false,trial:false};
  r.disableHelens=true;
  assert.ok(beginGame(r));
  assert.equal(r.game.phase,'upkeep');
  assert.equal(Object.keys(r.game.alliances).length,2);
  assert.ok(finishUpkeep(r)); assert.ok(finishUpkeep(r));
  assert.equal(r.game.turn,2); assert.equal(r.game.phase,'upkeep');
});

test('oracle purchase is followed by automatic repair during the same visit', () => {
  const r=room(), palace=palaces.find(p=>p.id==='enkomi');
  r.pieces.blue={x:palace.x/boardSize.width,y:palace.y/boardSize.height};
  Object.assign(r.game,{phase:'hospitality',roundPhase:'encounter',encounterStep:'hosting',palaceId:palace.id,palaceChoice:'hospitality'});
  r.decks.hospitality.draw=[card('Chief Herald')]; assert.ok(drawHospitality(r));
  const gift=gifts.find(g=>g.fame.back===3 && g.themeFame.back===3 && g.names.front!=='Rats');
  r.decks.gifts.draw=Array.from({length:5},()=>({...gift})); r.decks.gifts.discard=[];
  assert.ok(drawHospitalityGifts(r)); const staged=r.game.players.blue.cargo.filter(g=>!g.slot && g.kind!=='expert').map(g=>g.id);
  assert.ok(staged.length>=2); assert.ok(departPort(r)); assert.ok(finishHospitality(r));
  if (r.game.helenLook) completeLook(r); else if(r.game.encounterStep==='helen') assert.ok(finishHelen(r));
  assert.equal(r.game.encounterStep,'oracle');
  r.game.players.blue.cargo.push({id:'damage',kind:'damage',slot:'gift-4'});
  assert.ok(chooseOracle(r,'theme',[staged[0]]));
  assert.ok(r.game.players.blue.cargo.some(g=>g.id===staged[1] && !g.slot));
  assert.equal(r.game.phase,'end');
  assert.ok(drawRepairDelay(r)); assert.ok(repairShip(r,'damage')); assert.equal(r.game.repairComplete,true); assert.ok(!r.game.players.blue.cargo.some(g=>g.id==='damage'));
  assert.ok(nextTurn(r)); assert.equal(r.game.encounterStep,'helen');
  if (r.game.helenLook) completeLook(r); else assert.ok(finishHelen(r));
  r.game.players.blue.voyageThemePending=false; assert.ok(nextTurn(r)); assert.ok(!r.game.players.blue.cargo.some(g=>!g.slot));
});

test('oracle theme purchase waits for excess discard before continuing to Helen', () => {
  const r=room(), palace=palaces.find(p=>p.id==='enkomi');
  r.pieces.blue={x:palace.x/boardSize.width,y:palace.y/boardSize.height};
  Object.assign(r.game,{phase:'hospitality',roundPhase:'encounter',encounterStep:'oracle',palaceId:palace.id,helenPending:true});
  const gift=gifts.find(g=>g.themeFame.front===3 && g.names.front!=='Rats');
  r.game.players.blue.cargo=[{...gift,id:'payment',slot:'gift-2',faceUp:true}];
  r.game.players.blue.themeHand=Array(7).fill('card');
  r.decks.theme={draw:['reward'],discard:[]};
  assert.ok(chooseOracle(r,'theme',['payment']));
  assert.equal(r.game.phase,'end'); assert.equal(r.game.players.blue.themeDiscardPending,true);
  assert.ok(discardArrivalTheme(r,7));
  assert.equal(r.game.encounterStep,'helen'); assert.equal(r.game.players.blue.themeHand.length,7);
});

test('finishing the oracle hands off immediately when no repair is available', () => {
  const r=room({seats:[{color:'blue'},{color:'red'}],solo:false});
  Object.assign(r.game,{phase:'hospitality',roundPhase:'encounter',encounterStep:'oracle',activePlayer:'blue',playerOrder:['blue','red']});
  assert.ok(finishEncounterAndContinue(r,'oracle'));
  assert.equal(r.game.activePlayer,'red');
});

test('a consumed voyage card advances after storm arrival and on reconnect', () => {
  for (const reconnect of [false,true]) {
    const r=room({started:true,solo:true,seats:[{color:'yellow'},{color:'red'}]});
    const g=r.game, card=catalog.voyage.find(path=>path.endsWith('-summer-07.webp'));
    Object.assign(g,{phase:'voyage',roundPhase:'voyage',voyageStage:'resolve',activePlayer:'red',playerOrder:['yellow','red'],voyageResolution:['red'],voyageCommitted:{red:card}});
    Object.assign(g.players.yellow,{voyageDone:true,shipwrecked:true});
    Object.assign(g.players.red,{voyageStarted:true,voyageDone:false,voyageHand:catalog.voyage.filter(path=>path.includes('-summer-')).slice(7,10).filter(path=>path!==card)});
    const remaining=[...g.players.red.voyageHand]; delete r.voyageInPlay.red; delete r.voyages.red;
    if (reconnect) initializeTurnGame(r);
    else {
      g.stormEncounter={stage:'arrival',sea:'issikon-pelagos',tokens:[],palaceId:'lapethos'};
      assert.ok(completeStormArrival(r));
    }
    assert.equal(g.voyageStage,'select'); assert.equal(g.activePlayer,'red');
    assert.deepEqual(g.players.red.voyageHand,remaining);
    assert.ok(commitVoyage(r,remaining[0],'red'));
  }
});

test('inter-voyage card holders continue before the next week can be queued', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const [first,second]=r.game.playerOrder;
  for (const color of [first,second]) assert.equal(r.voyageInPlay[color],firstDisplayedVoyage(r.game.players[color].voyageHand));
  const paths=catalog.voyage.filter(p=>p.includes('-winter-')).slice(0,4);
  for (const [i,color] of [first,second].entries()) {
    r.game.players[color].voyageStarted=true; r.game.players[color].voyageHand=paths.slice(i*2,i*2+2);
    r.game.players[color].themeHand=['/cards/theme/020-shifting-wind.webp'];
  }
  assert.ok(commitVoyage(r,paths[0],first)); assert.ok(commitVoyage(r,paths[2],second));
  for (let i=0;i<2;i++) { passVoyage(r); assert.ok(handoffVoyageNow(r)); }
  assert.equal(r.game.voyageStage,'inter-voyage');
  assert.deepEqual(r.game.interVoyageQueue,[first,second]);
  assert.equal(commitVoyage(r,paths[1],first),false); assert.equal(playVoyage(r,paths[1],first),false); assert.equal(canMoveShip(r),false);
  assert.ok(finishInterVoyage(r)); assert.equal(r.game.activePlayer,second);
  assert.equal(commitVoyage(r,paths[3],second),false);
  assert.ok(finishInterVoyage(r)); assert.equal(r.game.voyageStage,'select');
  assert.equal(r.voyageInPlay[first],paths[1]);
  assert.equal(r.voyageInPlay[second],paths[3]);
  assert.ok(commitVoyage(r,paths[1],first));
});

test('always continuing skips the player\'s later inter-voyage windows this voyage', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const [first,second]=r.game.playerOrder;
  const paths=catalog.voyage.filter(p=>p.includes('-winter-')).slice(0,6);
  for (const [i,color] of [first,second].entries()) {
    r.game.players[color].voyageStarted=true; r.game.players[color].voyageHand=paths.slice(i*3,i*3+3);
    r.game.players[color].themeHand=['/cards/theme/020-shifting-wind.webp'];
  }
  assert.ok(commitVoyage(r,paths[0],first)); assert.ok(commitVoyage(r,paths[3],second));
  for (let i=0;i<2;i++) { passVoyage(r); assert.ok(handoffVoyageNow(r)); }
  assert.deepEqual(r.game.interVoyageQueue,[first,second]);
  assert.ok(skipInterVoyage(r)); assert.equal(r.game.players[first].skipInterVoyage,true);
  assert.equal(r.game.activePlayer,second);
  assert.ok(finishInterVoyage(r)); assert.equal(r.game.voyageStage,'select');
  assert.ok(commitVoyage(r,paths[1],first)); assert.ok(commitVoyage(r,paths[4],second));
  for (let i=0;i<2;i++) { passVoyage(r); assert.ok(handoffVoyageNow(r)); }
  assert.deepEqual(r.game.interVoyageQueue,[second]);
});

test('inter-voyage skips an Intercept holder without targets but retains other cards', () => {
  for (const otherCard of [false,true]) {
    const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
    const [first,second]=r.game.playerOrder;
    const paths=catalog.voyage.filter(p=>p.includes('-winter-')).slice(0,4);
    for (const [i,color] of [first,second].entries()) {
      r.game.players[color].voyageStarted=true; r.game.players[color].voyageHand=paths.slice(i*2,i*2+2);
      r.game.players[color].themeHand=[];
    }
    r.game.players[first].themeHand=['/cards/theme/026-intercept.webp',...(otherCard ? ['/cards/theme/020-shifting-wind.webp'] : [])];
    assert.ok(commitVoyage(r,paths[0],first)); assert.ok(commitVoyage(r,paths[2],second));
    for (let i=0;i<2;i++) { assert.ok(passVoyage(r)); assert.ok(handoffVoyageNow(r)); }
    assert.equal(r.game.voyageStage,otherCard ? 'inter-voyage' : 'select');
    if (otherCard) assert.deepEqual(r.game.interVoyageQueue,[first]);
  }
});

test('inter-voyage offers Repairs at Sea only when the holder has damage', () => {
  for (const damaged of [false,true]) {
    const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
    const [first,second]=r.game.playerOrder, paths=catalog.voyage.filter(p=>p.includes('-winter-')).slice(0,4);
    for (const [i,color] of [first,second].entries()) {
      r.game.players[color].voyageStarted=true; r.game.players[color].voyageHand=paths.slice(i*2,i*2+2);
      r.game.players[color].themeHand=[];
    }
    r.game.players[first].themeHand=['/cards/theme/052-repairs-at-sea.webp'];
    if (damaged) r.game.players[first].cargo.push({id:'damage',kind:'damage',slot:'gift-3'});
    assert.ok(commitVoyage(r,paths[0],first)); assert.ok(commitVoyage(r,paths[2],second));
    for (let i=0;i<2;i++) { assert.ok(passVoyage(r)); assert.ok(handoffVoyageNow(r)); }
    assert.equal(r.game.voyageStage,damaged ? 'inter-voyage' : 'select');
    if (damaged) assert.deepEqual(r.game.interVoyageQueue,[first]);
  }
});

test('inter-voyage retains Intercept when a target is in reach', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const [first,second]=r.game.playerOrder, paths=catalog.voyage.filter(p=>p.includes('-winter-')).slice(0,4);
  for (const [i,color] of [first,second].entries()) {
    r.game.players[color].voyageStarted=true; r.game.players[color].voyageHand=paths.slice(i*2,i*2+2);
    r.game.players[color].themeHand=[];
  }
  r.game.players[first].themeHand=['/cards/theme/026-intercept.webp'];
  const node=gridNodes.find(n=>shipWater({x:n.x/boardSize.width,y:n.y/boardSize.height})?.sea==='pelagos-tyron' && !n.palace);
  r.pieces[second]={x:node.x/boardSize.width,y:node.y/boardSize.height};
  assert.ok(commitVoyage(r,paths[0],first)); assert.ok(commitVoyage(r,paths[2],second));
  for (let i=0;i<2;i++) { assert.ok(passVoyage(r)); assert.ok(handoffVoyageNow(r)); }
  assert.equal(r.game.voyageStage,'inter-voyage'); assert.deepEqual(r.game.interVoyageQueue,[first]);
});

test('a late handoff during the inter-voyage window keeps the queue holder active', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const [first,second]=r.game.playerOrder;
  Object.assign(r.game,{phase:'voyage',roundPhase:'voyage',voyageStage:'inter-voyage',activePlayer:second,interVoyageQueue:[second]});
  r.game.players[second].themeHand=['/cards/theme/020-shifting-wind.webp'];
  assert.equal(handoffVoyageNow(r),false);
  assert.equal(r.game.activePlayer,second); assert.equal(r.game.voyageStage,'inter-voyage');
  assert.ok(finishInterVoyage(r)); assert.equal(r.game.voyageStage,'select');
});

test('the inter-voyage window moves on when its holder is wrecked and another hero is left active', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'},{color:'green'}]}); beginGame(r);
  const [first,second,third]=r.game.playerOrder;
  Object.assign(r.game,{phase:'voyage',roundPhase:'voyage',voyageStage:'inter-voyage',preVoyage:true,activePlayer:second,interVoyageQueue:[first,third]});
  r.game.players[first].shipwrecked=true;
  assert.ok(settleInterVoyageWindow(r));
  assert.deepEqual(r.game.interVoyageQueue,[third]); assert.equal(r.game.activePlayer,third);
  assert.equal(settleInterVoyageWindow(r),false);
  r.game.players[third].shipwrecked=true;
  assert.ok(settleInterVoyageWindow(r));
  assert.equal(r.game.interVoyageQueue,undefined); assert.notEqual(r.game.voyageStage,'inter-voyage');
});

test('the inter-voyage window ends the voyage when its card wrecked the last ship still sailing', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const [first,second]=r.game.playerOrder;
  Object.assign(r.game,{phase:'voyage',roundPhase:'voyage',voyageStage:'inter-voyage',activePlayer:first,interVoyageQueue:[first]});
  for (const color of [first,second]) Object.assign(r.game.players[color],{voyageStarted:true,voyageDone:true,voyageHand:[]});
  r.game.players[second].shipwrecked=true;
  assert.ok(finishInterVoyage(r));
  assert.notEqual(r.game.roundPhase,'voyage');
});

test('inter-voyage rechecks Intercept targets before handing off to the next holder', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const [first,second]=r.game.playerOrder;
  Object.assign(r.game,{phase:'voyage',roundPhase:'voyage',voyageStage:'inter-voyage',activePlayer:first,interVoyageQueue:[first,second]});
  r.game.players[first].themeHand=['/cards/theme/020-shifting-wind.webp'];
  r.game.players[second].themeHand=['/cards/theme/026-intercept.webp'];
  assert.ok(finishInterVoyage(r));
  assert.equal(r.game.voyageStage,'select');
  assert.equal(r.game.interVoyageQueue,undefined);
});

test('exiting locks double fame, removes the ship and skips future rotations', () => {
  const r=room({seats:[{color:'blue'},{color:'red'}],solo:false});
  const g=r.game; Object.assign(g,{turn:10,season:'spring',phase:'voyage',roundPhase:'voyage',voyageStage:'resolve',activePlayer:'blue',voyageResolution:['blue','red']});
  const player=g.players.blue; player.redeemedPhantomFame=13; player.fameTokens=['blue','red']; player.voyageHand=[]; player.voyageThemePending=true;
  r.pieces.blue={x:0.1,y:0.2};
  finishMovement(r,{id:'0,3'});
  assert.equal(player.exitedBoard,true); assert.equal(playerFame(r,'blue'),2 * (25 + 13));
  player.redeemedPhantomFame=50; assert.equal(playerFame(r,'blue'),2 * (25 + 13));
  assert.equal(r.pieces.blue,undefined); assert.equal(player.voyageThemePending,false);
  assert.ok(!turnOrder(g).includes('blue')); assert.equal(playerHasTurn(g,'blue'),false);
  assert.ok(handoffVoyageNow(r)); assert.equal(g.activePlayer,'red');
});

test('the game completes immediately when the last hero exits', () => {
  const r=room({seats:[{color:'blue'},{color:'red'}],solo:false});
  const g=r.game; Object.assign(g,{turn:10,season:'spring',phase:'voyage',roundPhase:'voyage',voyageStage:'resolve',activePlayer:'blue',voyageResolution:['blue']});
  g.players.red.exitedBoard=true; g.players.red.voyageDone=true;
  finishMovement(r,{id:'0,4'}); assert.ok(handoffVoyageNow(r)); assert.equal(g.phase,'complete');
});

test('an aboard Cat replaces drawn Rats without recycling rejected tokens', () => {
  const cat=gifts.find(g=>g.names.front==='Cat'), rat=gifts.find(g=>g.names.front==='Rats'), replacement=gifts.find(g=>g.names.front==='Lyre');
  for (const mode of ['active','baboon','staging','exhausted']) {
    const r=springRoom(); arrive(r,'Contest'); const cargo=r.game.players.blue.cargo;
    cargo.push({...cat,id:'cat',faceUp:mode!=='baboon',slot:mode==='staging' ? null : 'gift-1'});
    r.decks.gifts.draw=mode==='exhausted' ? [{...rat},{...rat}] : [{...replacement},{...rat},{...rat}]; r.decks.gifts.discard=[];
    r.game.encounter.requested=1;
    assert.ok(drawHospitalityGifts(r));
    const drawn=cargo.filter(g=>g.id!=='cat' && g.kind!=='expert');
    if (mode==='active') { assert.equal(drawn.length,1); assert.equal(drawn[0].front,replacement.front); assert.equal(r.decks.gifts.discard.length,2); }
    if (mode==='exhausted') { assert.equal(drawn.length,0); assert.equal(r.decks.gifts.discard.length,2); }
    if (mode==='baboon' || mode==='staging') { assert.equal(drawn.length,1); assert.equal(drawn[0].front,rat.front); }
  }
});

test('seasonal hospitality, diplomacy and sack bonuses apply only in their season', () => {
  for (const season of ['summer','autumn','winter','spring']) {
    const r=room(); r.game.season=season; arrive(r,'Great Harvest');
    assert.ok(drawHospitalityGifts(r));
    assert.equal(r.game.encounter.drawn,r.game.encounter.requested+(season==='summer' ? 1 : 0));
    for (const action of ['diplomacy','sack']) {
      const q=room(); Object.assign(q.game,{season,phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos',encounter:null});
      assert.ok(choosePalaceAction(q,action));
      assert.ok(action==='diplomacy' ? rollDiplomacy(q,[],()=>1) : rollSack(q,()=>1));
      const roll=q.game[action].roll, bonus=roll.modifiers.find(m=>m.label==='Seasonal bonus');
      assert.equal(bonus?.value ?? 0, (action==='diplomacy' && season==='autumn') || (action==='sack' && season==='winter') ? 1 : 0);
      assert.equal(roll.total,roll.difference+roll.modifiers.reduce((sum,m)=>sum+m.value,0));
    }
  }
});

test('summer grants a separate gift for the merchants', () => {
  for (const name of ['Elite Merchant','Harbor Market']) {
    const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos';
    r.decks.hospitality.draw=[card(name)]; assert.ok(choosePalaceAction(r,'hospitality'));
    assert.ok(r.game.encounter.drawPending); assert.ok(drawHospitalityGifts(r));
    assert.equal(r.game.encounter.drawnGiftIds.length,1); assert.equal(r.game.encounter.portPending,true);
  }
});

test('summer grants no gift for the hostile Waylaid and Hostage', () => {
  for (const name of ['Waylaid','Hostage']) {
    const r=room(); r.game.phase='hospitality'; r.game.encounterStep='hosting'; r.game.palaceId='lapethos';
    r.decks.hospitality.draw=[card(name)]; assert.ok(choosePalaceAction(r,'hospitality'));
    assert.equal(drawHospitalityGifts(r),false); assert.ok(!r.game.encounter.portPending);
    if (name==='Waylaid') assert.ok(rollWaylaid(r,()=>1)); else { assert.ok(!r.game.encounter.drawPending); assert.ok(chooseHostage(r,'damage',()=>1)); }
  }
});

test('summer Ambush starts the sack without hospitality gifts', () => {
  for (const color of ['blue','green']) {
    const r=room(); r.game.players[color] ??= structuredClone(r.game.players.blue);
    Object.assign(r.game,{activePlayer:color,season:'summer',phase:'hospitality',encounterStep:'hosting',palaceId:'lapethos'});
    r.decks.hospitality.draw=[card('Ambush')];
    const giftsBefore=r.decks.gifts.draw.length, cargoBefore=r.game.players[color].cargo.length;
    assert.ok(choosePalaceAction(r,'hospitality'));
    assert.equal(r.game.encounter.drawPending,false);
    assert.equal(drawHospitalityGifts(r),false);
    assert.ok(finishHospitality(r));
    assert.equal(r.game.sack.ambush,true);
    assert.equal(r.decks.gifts.draw.length,giftsBefore);
    assert.equal(r.game.players[color].cargo.length,cargoBefore);
  }
});

test('light damage destroys the gifts already on the light space', () => {
  const light=gifts.find(g=>g.weights.front==='light' && g.names.front!=='Rats');
  const healer=experts.find(expert=>expert.name==='Expert Healer');
  const setup=()=>{ const t=room(); t.game.players.blue.cargo=[
    {...light,id:'l1',faceUp:true,slot:'gift-1'},{...light,id:'l2',faceUp:true,slot:'gift-1'},
    {...healer,id:'healer',slot:'gift-1'},{...light,id:'staged',faceUp:true,slot:null},
    {id:'dmg',kind:'damage',weights:{front:'light',back:'light'},faceUp:true,slot:null}]; t.decks.gifts.discard=[]; return t; };
  const moved=setup(); assert.ok(moveCargo(moved,'dmg','gift-1'));
  assert.deepEqual(moved.game.players.blue.cargo.map(g=>g.id),['healer','staged','dmg']);
  assert.equal(moved.decks.gifts.discard.length,2);
  const taken=setup(); assert.ok(transferCargo(taken,'take'));
  assert.deepEqual(taken.game.players.blue.cargo.filter(g=>g.slot==='gift-1').map(g=>g.id).sort(),['dmg','healer','staged']);
  const heavy=setup(); heavy.game.players.blue.cargo.find(g=>g.id==='dmg').weights={front:'heavy',back:'heavy'};
  assert.ok(moveCargo(heavy,'dmg','gift-4')); assert.equal(heavy.game.players.blue.cargo.length,5);
});

test('simple voyage automatically resolves cards in priority order with inter-voyage between rounds', () => {
  for (const solo of [false,true]) {
    const r=room({started:true,solo,seats:[{color:'blue'},{color:'red'}]});
    r.gameConfiguration={trade:false,voyage:true,encounter:true,helen:false,themes:true,trial:false,simpleVoyage:true};
    r.disableTrade=true; r.disableHelens=true;
    assert.ok(beginGame(r));
    const order=r.game.playerOrder;
    assert.equal(r.game.voyageStage,'resolve');
    assert.equal(Object.keys(r.game.voyageCommitted).length,2);
    for (const color of order) {
      assert.equal(r.game.players[color].voyageHand.length,4);
      assert.ok(r.game.players[color].voyageHand.includes(r.game.voyageCommitted[color]));
      r.game.players[color].themeHand=['/cards/theme/020-shifting-wind.webp'];
    }
    const priorities=r.game.voyageResolution.map(color=>voyageCardPriority(r.game.voyageCommitted[color],r.game.players[color]));
    assert.deepEqual(priorities,[...priorities].sort((a,b)=>a-b));
    for (let i=0;i<2;i++) { assert.ok(passVoyage(r)); assert.ok(handoffVoyageNow(r)); }
    assert.equal(r.game.voyageStage,'inter-voyage');
    assert.ok(finishInterVoyage(r)); assert.ok(finishInterVoyage(r));
    assert.equal(r.game.voyageStage,'resolve');
    assert.equal(r.game.voyageResolution.length,2);
    for (const color of order) assert.equal(r.game.players[color].voyageHand.length,3);
  }
});

test('simple voyage continues after a player finishes before the others', () => {
  for (const solo of [false,true]) {
    const r=room({started:true,solo,seats:[{color:'blue'},{color:'red'}]});
    r.gameConfiguration={trade:false,voyage:true,encounter:true,helen:false,themes:false,trial:false,simpleVoyage:true};
    r.disableTrade=true; r.disableHelens=true;
    assert.ok(beginGame(r));
    r.game.doldrums=true;
    const [first,last]=r.game.voyageResolution;
    for (const color of [first,last]) r.game.players[color].themeHand=[];
    r.game.players[last].voyageHand=[r.game.voyageCommitted[last]];
    assert.ok(passVoyage(r)); assert.ok(handoffVoyageNow(r));
    assert.equal(r.game.activePlayer,last);
    assert.ok(passVoyage(r)); assert.ok(handoffVoyageNow(r));
    assert.equal(r.game.voyageFinish,undefined); assert.equal(r.game.players[last].voyageFinishPending,undefined); assert.equal(r.game.players[last].voyageDone,true);
    assert.equal(r.game.phase,'voyage');
    assert.equal(r.game.voyageStage,'resolve');
    assert.deepEqual(r.game.voyageResolution,[first]);
    assert.ok(r.game.players[first].voyageHand.includes(r.game.voyageCommitted[first]));
    assert.ok(canMoveShip(r));
  }
});

test('Delay cards make a player sit out the opening weeks, not the last ones', () => {
  const r=room({started:true,solo:false,seats:[{color:'blue'},{color:'red'}]});
  r.gameConfiguration={trade:false,voyage:true,encounter:true,helen:false,themes:false,trial:false,simpleVoyage:true};
  r.disableTrade=true; r.disableHelens=true;
  r.game.players.red.nextVoyageDelays=1;
  assert.ok(beginGame(r));
  r.game.doldrums=true;
  assert.equal(r.game.players.red.voyageHand.length,3);
  assert.equal(r.game.players.red.voyageDelays,1);
  assert.deepEqual(r.game.voyageResolution,['blue']);
  assert.equal(r.game.voyageCommitted.red,undefined);
  r.game.players.blue.themeHand=[]; r.game.players.red.themeHand=[];
  assert.ok(passVoyage(r)); assert.ok(handoffVoyageNow(r));
  assert.equal(r.game.players.red.voyageDelays,0);
  assert.ok(r.game.voyageResolution.includes('red'));
});

test('an opening week with every player delayed passes on its own', () => {
  const r=room({started:true,solo:true,seats:[{color:'blue'},{color:'red'}]});
  r.gameConfiguration={trade:false,voyage:true,encounter:true,helen:false,themes:false,trial:false};
  r.disableTrade=true; r.disableHelens=true;
  r.game.players.blue.nextVoyageDelays=1; r.game.players.red.nextVoyageDelays=1;
  assert.ok(beginGame(r));
  // Everyone is delayed, so the empty opening week passes for both.
  for (const color of ['blue','red']) assert.equal(r.game.players[color].voyageDelays,0);
  assert.equal(r.game.phase,'voyage');
});

test('reconnecting recovers a simple voyage stuck between automatic rounds', () => {
  const r=room({started:true,solo:true,seats:[{color:'blue'},{color:'red'}]});
  r.gameConfiguration={trade:false,voyage:true,encounter:true,helen:false,themes:false,trial:false,simpleVoyage:true};
  r.disableTrade=true; r.disableHelens=true; assert.ok(beginGame(r));
  const [remaining,finished]=r.game.voyageResolution;
  r.game.players[finished].voyageDone=true;
  Object.assign(r.game,{phase:'end',voyageStage:'select',voyageCommitted:{},voyageResolution:[]});
  initializeTurnGame(r);
  assert.equal(r.game.phase,'voyage');
  assert.equal(r.game.voyageStage,'resolve');
  assert.deepEqual(r.game.voyageResolution,[remaining]);
  assert.ok(canMoveShip(r));
});

test('the window before week 1 also takes the cards once limited to the weeks between', async () => {
  const {playThemeCard,playStartingMasterShipwork,playDivinePatroness}=await import('../src/theme-cards.ts');
  const r=room({seats:[{color:'yellow'},{color:'blue'}],solo:false}); assert.ok(beginGame(r));
  const shifting='/cards/theme/020-shifting-wind.webp', patroness='/cards/theme/036-divine-patroness.webp';
  r.game.players.yellow.themeHand.push(shifting); r.game.players.blue.themeHand.push(patroness);
  assert.ok(playStartingMasterShipwork(r)); assert.ok(finishStartingCargo(r));
  assert.equal(r.game.voyageStage,'inter-voyage'); assert.equal(r.game.preVoyage,true); assert.equal(r.game.voyagePlay,1);
  assert.deepEqual(r.game.interVoyageQueue,['yellow','blue']);
  assert.ok(playThemeCard(r,'yellow',shifting)); assert.equal(r.game.shiftingWind,true);
  assert.ok(finishInterVoyage(r)); assert.equal(r.game.activePlayer,'blue'); assert.equal(r.game.preVoyage,true);
  assert.ok(playDivinePatroness(r,'blue',patroness,1)); assert.equal(r.game.stormGroup.themeMovement,true);
  assert.equal(finishInterVoyage(r),false);
});

test('the weeks between also take the cards once limited to before week 1', async () => {
  const {playThemeCard}=await import('../src/theme-cards.ts');
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  const [first,second]=r.game.playerOrder, paths=catalog.voyage.filter(p=>p.includes('-winter-')).slice(0,4);
  const doldrums='/cards/theme/019-doldrums.webp', fairWind='/cards/theme/022-fair-wind-and-smooth-seas.webp', dioskouroi='/cards/theme/024-dioskouroi.webp', hidden='/cards/theme/030-hidden.webp';
  for (const [i,color] of [first,second].entries()) { r.game.players[color].voyageStarted=true; r.game.players[color].voyageHand=paths.slice(i*2,i*2+2); }
  r.game.players[first].themeHand=[doldrums,fairWind]; r.game.players[second].themeHand=[dioskouroi,hidden];
  assert.ok(commitVoyage(r,paths[0],first)); assert.ok(commitVoyage(r,paths[2],second));
  for (let i=0;i<2;i++) { passVoyage(r); assert.ok(handoffVoyageNow(r)); }
  assert.equal(r.game.voyageStage,'inter-voyage'); assert.equal(r.game.preVoyage,undefined); assert.deepEqual(r.game.interVoyageQueue,[first,second]);
  assert.equal(playThemeCard(r,second,dioskouroi),false);
  assert.ok(playThemeCard(r,first,doldrums)); assert.equal(r.game.doldrums,true);
  assert.ok(playThemeCard(r,first,fairWind)); assert.deepEqual(r.game.fairWindQueue,[first]);
  assert.ok(finishInterVoyage(r)); assert.equal(r.game.activePlayer,second);
  assert.ok(playThemeCard(r,second,dioskouroi)); assert.equal(r.game.players[second].voyageBonus,2);
  assert.ok(playThemeCard(r,second,hidden,palaces[0].id)); assert.deepEqual(r.game.hiddenPalaces[palaces[0].id],[second]);
  // Fair Wind sails its player's remaining card before the next priority round.
  assert.ok(finishInterVoyage(r)); assert.equal(r.game.voyageStage,'fair-wind'); assert.equal(r.game.activePlayer,first);
  assert.equal(commitVoyage(r,paths[1],first),false);
  assert.ok(playVoyage(r,paths[1],first)); assert.ok(passVoyage(r)); assert.ok(handoffVoyageNow(r));
  assert.equal(r.game.players[first].voyageDone,true); assert.equal(r.game.voyageStage,'select'); assert.equal(r.game.activePlayer,second);
  assert.equal(r.game.fairWindQueue,undefined);
});

test('Fair Wind between weeks needs a voyage still to sail', async () => {
  const {playThemeCard}=await import('../src/theme-cards.ts');
  const fairWind='/cards/theme/022-fair-wind-and-smooth-seas.webp';
  const game=change=>({phase:'voyage',voyageStage:'inter-voyage',activePlayer:'blue',players:{blue:{themeHand:[fairWind],voyageHand:['a'],...change}}});
  const play=change=>playThemeCard({decks:{theme:{draw:[],discard:[]}},game:game(change)},'blue',fairWind);
  assert.equal(play({}),true);
  assert.equal(play({voyageDone:true}),false);
  assert.equal(play({voyageHand:[]}),false);
  assert.equal(play({fairWind:true}),false);
});

test('inter-voyage is skipped when no held card could be played', () => {
  const hands=[['/cards/theme/039-storm-reverses.webp'],['/cards/theme/025-leviathan.webp'],['/cards/theme/036-divine-patroness.webp']];
  for (const [index,hand] of hands.entries()) {
    const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
    const [first,second]=r.game.playerOrder, paths=catalog.voyage.filter(p=>p.includes('-winter-')).slice(0,4);
    for (const [i,color] of [first,second].entries()) {
      r.game.players[color].voyageStarted=true; r.game.players[color].voyageHand=paths.slice(i*2,i*2+2);
      r.game.players[color].themeHand=[];
    }
    r.game.players[first].themeHand=hand;
    // Divine Patroness has nothing to move in the Doldrums; the others lack a response or a dark-water target.
    if (index===2) r.game.doldrums=true;
    assert.ok(commitVoyage(r,paths[0],first)); assert.ok(commitVoyage(r,paths[2],second));
    for (let i=0;i<2;i++) { assert.ok(passVoyage(r)); assert.ok(handoffVoyageNow(r)); }
    assert.equal(r.game.voyageStage,'select',hand[0]);
  }
});

test('asynchronous encounters let each hero resolve independently and advance once all finish', () => {
  const r=room({started:true,seats:[{color:'blue'},{color:'red'}]}); beginGame(r);
  r.gameConfiguration={trade:true,voyage:true,encounter:true,helen:true,themes:true,trial:false,asyncEncounters:true};
  const g=r.game, [first,second]=g.playerOrder, turn=g.turn;
  r.decks.theme={draw:[...catalog.theme],discard:[]};
  Object.assign(g,{roundPhase:'encounter',phase:'end',activePlayer:first,arrivalDrawsPending:true});
  [first,second].forEach((color,i)=>Object.assign(g.players[color],{voyageDone:true,encounterPalace:palaces[i].id,voyageThemePending:true,voyageSeas:['sea'],themeHand:[]}));
  assert.ok(drawArrivalThemes(r,first)); assert.ok(drawArrivalThemes(r,second));
  assert.deepEqual(g.asyncEncounters.players,[first,second]);
  assert.equal(g.activePlayer,first); assert.equal(g.palaceId,palaces[0].id); assert.equal(g.phase,'hospitality');
  // The second hero sees and acts on their own encounter.
  const seen=asyncEncounterView(g,second);
  assert.equal(seen.activePlayer,second); assert.equal(seen.palaceId,palaces[1].id); assert.equal(seen.phase,'hospitality');
  assert.ok(enterAsyncEncounter(g,second));
  assert.equal(g.palaceId,palaces[1].id);
  g.phase='end';
  assert.ok(nextTurn(r));
  assert.deepEqual(g.asyncEncounters.done,[second]);
  assert.equal(g.activePlayer,first); assert.equal(g.palaceId,palaces[0].id); assert.equal(g.phase,'hospitality');
  assert.equal(asyncEncounterView(g,second).phase,'encounter-wait');
  settleAsyncEncounters(g); assert.equal(g.activePlayer,first);
  // The turn advances only once the last hero finishes.
  assert.equal(g.turn,turn);
  g.phase='end';
  assert.ok(nextTurn(r));
  assert.equal(g.asyncEncounters,undefined); assert.equal(g.turn,turn+1);
});

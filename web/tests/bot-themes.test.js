import test from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../cards.json' with {type:'json'};
import gifts from '../gifts.json' with {type:'json'};
import { themeActions, themeDiscards, themeCardValue } from '../src/bot-themes.ts';
import { initializeTurnGame, choosePalaceAction } from '../src/turn-game.ts';
import { playDiceTheme, playThemeCard } from '../src/theme-cards.ts';
import { normalized } from '../src/board-sites.ts';
import { palaces, palaceById } from '../src/palaces.ts';

const card = name => catalog.theme.find(path => path.endsWith(`-${name}.webp`));
const fairWind = card('fair-wind-and-smooth-seas'), shifting = card('shifting-wind'), repairs = card('repairs-at-sea');
const dioskouroi = card('dioskouroi'), seaGod = card('sea-god'), zeus = card('will-of-zeus'), patroness = card('divine-patroness');
const begging = card('begging-off'), intercept = card('intercept'), desertion = card('desertion');

/** A room after initializeTurnGame with red, blue and green seats; extra sets game fields. */
function gameRoom(extra = {}) {
  const decks = Object.fromEntries(['winter','spring','summer','autumn'].map(season => [`voyage-${season}`, {draw: catalog.voyage.filter(p => p.includes(`-${season}-`)), discard: []}]));
  decks.gifts = {draw: gifts.map(g => ({...g})), discard: []}; decks.hospitality = {draw: [...catalog.hospitality], discard: []}; decks.theme = {draw: [...catalog.theme], discard: []};
  const room = {boardVersion: 2, themeCatalogVersion: 4, decks, voyages: {}, voyageInPlay: {}, storm: {x: 1204/1829, y: 302/1225}, log: [], pieces: {blue: {x: .5, y: .5}}};
  initializeTurnGame(room);
  const game = room.game;
  for (const color of ['red','green']) game.players[color] = structuredClone(game.players.blue);
  for (const color of ['blue','red','green']) game.players[color].themeHand = [];
  game.playerOrder = ['blue','red','green'];
  Object.assign(game, extra);
  return room;
}
const damage = (id = 'd1') => ({id, kind: 'damage', slot: 'bow-1'});

test('level 0 plays no cards and keeps the first seven', () => {
  const room = gameRoom({phase: 'voyage', voyageStage: 'inter-voyage', activePlayer: 'blue', preVoyage: true});
  room.game.players.blue.themeHand = [fairWind, shifting, desertion, repairs, dioskouroi, seaGod, zeus, patroness];
  assert.deepEqual(themeActions(room, 'blue', 0), []);
  assert.deepEqual(themeDiscards(room, 'blue', 0), [patroness]);
});

test('higher levels discard the cards they have least use for', () => {
  const room = gameRoom();
  room.game.players.blue.themeHand = [fairWind, shifting, repairs, dioskouroi, seaGod, zeus, patroness, desertion, begging];
  const level1 = themeDiscards(room, 'blue', 1);
  assert.equal(level1.length, 2);
  assert.ok(!level1.includes(fairWind) && !level1.includes(seaGod));
  // Level 2 uses Will of Zeus, so it keeps it and drops the cards it never plays.
  assert.deepEqual(new Set(themeDiscards(room, 'blue', 2)), new Set([shifting, desertion]));
  assert.ok(themeCardValue(zeus, 2) > themeCardValue(zeus, 1));
});

test('level 1 plays Fair Wind in its Voyage card window, and the rules accept it', () => {
  const room = gameRoom({phase: 'voyage', voyageStage: 'inter-voyage', activePlayer: 'blue', preVoyage: true});
  room.game.players.blue.themeHand = [shifting, fairWind];
  const [action] = themeActions(room, 'blue', 1);
  assert.deepEqual(action, {type: 'play-theme', path: fairWind});
  assert.ok(playThemeCard(room, 'blue', action.path));
  // Not in another hero's window.
  room.game.players.red.themeHand = [card('fair-wind-and-smooth-seas')];
  assert.deepEqual(themeActions(room, 'red', 1), []);
});

test('level 1 plays Repairs at Sea only with damage aboard', () => {
  const room = gameRoom({phase: 'voyage', voyageStage: 'inter-voyage', activePlayer: 'blue'});
  room.game.players.blue.themeHand = [repairs];
  assert.deepEqual(themeActions(room, 'blue', 1), []);
  room.game.players.blue.cargo.push(damage());
  assert.deepEqual(themeActions(room, 'blue', 1), [{type: 'play-theme', path: repairs}]);
});

test('level 1 answers its own storm: Sea God for a bad result, Dioskouroi otherwise', () => {
  const storm = total => ({stage: 'result', sea: 'lykion-pelagos', roll: {dice: [1, 1 + total], difference: total, modifiers: [], total}, tokens: Array(total).fill('damage'), damageIds: []});
  const room = gameRoom({phase: 'voyage', voyageStage: 'resolve', activePlayer: 'blue', stormEncounter: storm(1)});
  room.game.players.blue.themeHand = [seaGod, dioskouroi];
  assert.deepEqual(themeActions(room, 'blue', 1), [{type: 'play-theme', path: dioskouroi}]);
  room.game.stormEncounter = storm(4);
  assert.deepEqual(themeActions(room, 'blue', 1), [{type: 'play-theme', path: seaGod}]);
  room.game.stormEncounter = storm(0);
  assert.deepEqual(themeActions(room, 'blue', 1), []);
  // After Sea God the ship needs a palace; the bot offers some.
  room.game.stormEncounter = {...storm(0), stage: 'sea-god'};
  room.pieces.blue = {x: .5, y: .5};
  const choices = themeActions(room, 'blue', 1);
  assert.ok(choices.length > 0 && choices.every(action => action.type === 'choose-sea-god-palace'));
});

test('Sea God needs an open destination, even after a bad roll', () => {
  const encounter = {stage:'result',roll:{dice:[1,5],difference:4,modifiers:[],total:4},tokens:Array(4).fill('damage')};
  const room = gameRoom({phase:'voyage',voyageStage:'resolve',activePlayer:'blue',stormEncounter:encounter});
  room.game.players.blue.themeHand=[seaGod,dioskouroi];
  room.game.players.blue.lastPalace='enkomi';
  room.game.sackedPalaces=Object.fromEntries(palaces.filter(p=>!['thebes','byblos','enkomi'].includes(p.id)).map(p=>[p.id,['red']]));
  room.pieces.red=normalized(palaceById('byblos'));
  room.game.hiddenPalaces={enkomi:['green']};
  assert.deepEqual(themeActions(room,'blue',1),[{type:'play-theme',path:dioskouroi}]);
  assert.equal(playThemeCard(room,'blue',seaGod),false);
  assert.equal(encounter.stage,'result');
  assert.equal(encounter.tokens.length,4);
  assert.deepEqual(room.game.players.blue.themeHand,[seaGod,dioskouroi]);
  // The previous port is eligible when it becomes the only open destination.
  delete room.game.hiddenPalaces.enkomi;
  assert.deepEqual(themeActions(room,'blue',1),[{type:'play-theme',path:seaGod}]);
  assert.ok(playThemeCard(room,'blue',seaGod));
});

/** Blue rolled diplomacy at Lapethos with the given dice. */
function rolledDiplomacy(dice) {
  const room = gameRoom({phase: 'hospitality', encounterStep: 'hosting', palaceId: 'lapethos', encounter: null, activePlayer: 'blue'});
  assert.ok(choosePalaceAction(room, 'diplomacy'));
  const attempt = room.game.diplomacy, rank = 2, difference = Math.abs(dice[0] - dice[1]);
  Object.assign(attempt, {roll: {dice, difference, modifiers: [], total: difference}, rank, success: difference > rank * 2, hadAlliance: false, previousAlliance: null});
  return room;
}

test('level 2 turns its own failed alliance roll into a win; level 1 does not', () => {
  const room = rolledDiplomacy([3, 6]);
  room.game.players.blue.themeHand = [zeus];
  assert.deepEqual(themeActions(room, 'blue', 1), []);
  const [action] = themeActions(room, 'blue', 2);
  assert.equal(action.type, 'play-dice-theme');
  assert.ok(playDiceTheme(room, 'blue', action.path, action.target, action.index, action.delta));
  assert.equal(room.game.diplomacy.success, true);
});

test('level 2 spoils a rival alliance roll in the dice window', () => {
  const room = rolledDiplomacy([1, 6]);
  room.game.diceResponse = {players: ['red'], passed: []};
  room.game.players.red.themeHand = [patroness];
  const [action] = themeActions(room, 'red', 2);
  assert.equal(action?.target, 'blue');
  assert.ok(playDiceTheme(room, 'red', action.path, action.target, action.index, action.delta));
  assert.equal(room.game.diplomacy.success, false);
});

test('level 2 cancels with Will of Zeus only a card aimed at it', () => {
  const room = gameRoom({phase: 'voyage', voyageStage: 'inter-voyage', activePlayer: 'blue'});
  room.game.players.red.themeHand = [zeus];
  room.game.zeusResponse = {players: ['red'], passed: [], actor: 'blue', action: {type: 'play-intercept', path: intercept, target: 'red'}, card: intercept, ignoreStorm: false};
  assert.deepEqual(themeActions(room, 'red', 1), []);
  assert.deepEqual(themeActions(room, 'red', 2), [{type: 'cancel-with-zeus'}]);
  room.game.zeusResponse.action.target = 'green';
  assert.deepEqual(themeActions(room, 'red', 2), []);
});

test('level 2 begs off a rival alliance attempt', () => {
  const room = gameRoom({phase: 'hospitality', activePlayer: 'blue'});
  room.game.players.red.themeHand = [begging];
  room.game.beggingResponse = {players: ['red'], passed: [], action: {type: 'roll-diplomacy', giftIds: []}, actor: 'blue', ignoreStorm: false};
  assert.deepEqual(themeActions(room, 'red', 1), []);
  assert.deepEqual(themeActions(room, 'red', 2), [{type: 'play-theme', path: begging}]);
});

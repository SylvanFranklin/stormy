import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SimGame, agentTurns } from '../sim.ts';
import { settleInterVoyageWindow } from '../src/turn-game.ts';
import palaces from '../src/palaces.json' with {type: 'json'};
import { boardSize } from '../src/board-sites.ts';

// Rules that let a hero repeat an action without end, or leave the game with no legal action.

test('a hero wrecked in the Fair Wind stage hands the stage on, and the game ends', () => {
  // Saved from a fuzz game: red sails with Fair Wind, a storm wrecks red, and no seat had an action.
  const room = JSON.parse(readFileSync(new URL('./helpers/fair-wind-wrecked-room.json', import.meta.url), 'utf8'));
  assert.equal(room.game.voyageStage, 'fair-wind');
  assert.ok(room.game.players[room.game.fairWindQueue[0]].shipwrecked);
  const sim = SimGame.fromRoom(room, 39);
  assert.equal(settleInterVoyageWindow(sim.room), true);
  assert.notEqual(sim.room.game.voyageStage, 'fair-wind');
  assert.ok(sim.room.lobby.seats.some((_, seat) => sim.legalActions(seat).length));
  assert.equal(sim.run(), 'complete');
});

test('a Fair Wind hero whose voyage already ended hands the stage on, and the game ends', () => {
  // Saved from training: red heads the Fair Wind queue, already arrived (voyage done, no cards), and no seat had an action.
  const room = JSON.parse(readFileSync(new URL('./helpers/fair-wind-done-room.json', import.meta.url), 'utf8'));
  const head = room.game.players[room.game.fairWindQueue[0]];
  assert.ok(head.voyageDone && !head.voyageHand.length && !head.shipwrecked);
  const sim = SimGame.fromRoom(room, 155);
  assert.equal(settleInterVoyageWindow(sim.room), true);
  assert.notEqual(sim.room.game.voyageStage, 'fair-wind');
  assert.equal(sim.run(), 'complete');
});

test('choosing the palace action already chosen is refused; changing it is allowed', () => {
  let checked = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const sim = new SimGame({seed, hostBot: {difficulty: 2}, bots: [{difficulty: 2}, {difficulty: 2}, {difficulty: 2}]});
    for (let step = 0; step < 20000 && !sim.complete && !checked; step++) {
      const game = sim.room.game;
      if (game?.phase === 'hospitality' && game.encounterStep === 'hosting' && ['diplomacy', 'sack'].includes(game.palaceChoice) && !game.diplomacy?.roll && !game.diplomacy?.alliancePayments?.length && !game.sack?.roll && !game.encounter) {
        const seat = sim.room.lobby.seats.findIndex(s => s.color === game.activePlayer);
        const legal = sim.legalActions(seat).filter(a => a.type === 'choose-palace-action');
        assert.ok(!legal.some(a => a.choice === game.palaceChoice), 'the chosen action is not listed again');
        assert.equal(sim.act(seat, {type: 'choose-palace-action', choice: game.palaceChoice}), false);
        const other = game.palaceChoice === 'diplomacy' ? 'sack' : 'diplomacy';
        if (legal.some(a => a.choice === other)) assert.equal(sim.act(seat, {type: 'choose-palace-action', choice: other}), true);
        checked++;
      }
      if (!sim.step()) break;
    }
    if (checked) break;
  }
  assert.ok(checked, 'a game reached a palace action');
});

test('an alliance card the others declined to cancel does not open Will of Zeus again after an undo', () => {
  const card = '/cards/theme/003-famine-relief.webp', zeus = '/cards/theme/031-will-of-zeus.webp';
  const p = palaces.find(item => item.id === 'nerabos');
  const players = {blue: {themeHand: [card], voyageHand: [], cargo: []}, red: {themeHand: [zeus], voyageHand: [], cargo: []}};
  const room = {boardVersion: 2, themeCatalogVersion: 6, log: [], pieces: {blue: {x: p.x / boardSize.width, y: p.y / boardSize.height}}, storm: {x: 0.5, y: 0.5}, boardGifts: {},
    decks: {theme: {draw: [], discard: []}, gifts: {draw: [], discard: []}},
    lobby: {started: true, seats: ['blue', 'red'].map(color => ({color, name: color, token: color}))},
    game: {turn: 1, season: 'summer', roundPhase: 'encounter', phase: 'hospitality', encounterStep: 'hosting', palaceChoice: 'diplomacy', palaceId: 'nerabos', diplomacy: {roll: null}, activePlayer: 'blue', playerOrder: ['blue', 'red'], helens: [], alliances: {}, players}};
  const sim = SimGame.fromRoom(room, 1);
  assert.equal(sim.act(0, {type: 'play-theme', path: card}), true);
  assert.deepEqual(sim.room.game.zeusResponse?.players, ['red']);
  assert.equal(sim.act(1, {type: 'pass-zeus-response'}), true);
  assert.deepEqual(sim.errors, []);
  assert.equal(sim.room.game.zeusResponse, undefined);
  assert.deepEqual(sim.room.game.diplomacy.allianceCards, [card]);
  assert.equal(sim.act(0, {type: 'undo-alliance-payment', path: card}), true);
  assert.deepEqual(sim.room.game.players.blue.themeHand, [card]);
  assert.equal(sim.act(0, {type: 'play-theme', path: card}), true);
  assert.equal(sim.room.game.zeusResponse, undefined, 'red is not asked again');
  assert.deepEqual(sim.room.game.diplomacy.allianceCards, [card]);
});

test('a paid alliance card the others declined to cancel does not open Will of Zeus again after an undo', () => {
  // Saved from training (smoke3): pay-alliance-card, pass, undo, pay again: every payment asked Will of Zeus again, until the cap.
  const card = '/cards/theme/003-famine-relief.webp', zeus = '/cards/theme/031-will-of-zeus.webp';
  const p = palaces.find(item => item.id === 'nerabos');
  const players = {blue: {themeHand: [card], voyageHand: [], cargo: []}, red: {themeHand: [zeus], voyageHand: [], cargo: []}};
  const room = {boardVersion: 2, themeCatalogVersion: 6, log: [], pieces: {blue: {x: p.x / boardSize.width, y: p.y / boardSize.height}}, storm: {x: 0.5, y: 0.5}, boardGifts: {},
    decks: {theme: {draw: [], discard: []}, gifts: {draw: [], discard: []}},
    lobby: {started: true, seats: ['blue', 'red'].map(color => ({color, name: color, token: color}))},
    game: {turn: 1, season: 'summer', roundPhase: 'encounter', phase: 'hospitality', encounterStep: 'hosting', palaceChoice: 'diplomacy', palaceId: 'nerabos', diplomacy: {roll: null}, activePlayer: 'blue', playerOrder: ['blue', 'red'], helens: [], alliances: {}, players}};
  const sim = SimGame.fromRoom(room, 1);
  assert.equal(sim.act(0, {type: 'pay-alliance-card', path: card, giftIds: []}), true);
  assert.deepEqual(sim.room.game.zeusResponse?.players, ['red']);
  assert.equal(sim.act(1, {type: 'pass-zeus-response'}), true);
  assert.deepEqual(sim.room.game.diplomacy.allianceCards, [card]);
  assert.equal(sim.act(0, {type: 'undo-alliance-payment', path: card}), true);
  assert.equal(sim.act(0, {type: 'pay-alliance-card', path: card, giftIds: []}), true);
  assert.equal(sim.room.game.zeusResponse, undefined, 'red is not asked again');
  assert.deepEqual(sim.room.game.diplomacy.allianceCards, [card]);
});

test('a hero who already answered the storm response cannot play Divine Patroness, so no Will of Zeus window opens for nothing', () => {
  // Saved from training (night1): yellow (active) had passed the storm response; each Divine Patroness opened a Will of Zeus window
  // for green, and after green passed the answered response window ignored the card. The cycle held the game to the cap.
  const room = JSON.parse(readFileSync(new URL('./helpers/patroness-answered-storm-room.json', import.meta.url), 'utf8'));
  assert.deepEqual(room.game.stormResponse.passed, ['yellow']);
  const sim = SimGame.fromRoom(room, 1); sim.autoCargo = true;
  const seat = color => sim.room.lobby.seats.findIndex(s => s.color === color);
  const card = room.game.players.yellow.themeHand.find(path => path.includes('divine-patroness'));
  assert.ok(!sim.legalActions(seat('yellow')).some(a => a.type === 'play-divine-patroness'));
  assert.equal(sim.act(seat('yellow'), {type: 'play-divine-patroness', path: card, value: 1}), false);
  assert.equal(sim.room.game.zeusResponse, undefined);
  assert.ok(sim.room.game.players.yellow.themeHand.includes(card));
  assert.equal(sim.act(seat('green'), {type: 'pass-storm-response'}), true);
  assert.equal(sim.room.game.stormResponse, undefined);
  assert.equal(sim.run(), 'complete');
});

test('a hero who sits the voyage out (Delay) cannot choose or turn a Voyage card, and the others commit', () => {
  // Saved from training (night1): green and yellow sat out with a Delay; green (Master Navigator) turned its card again and again
  // (40000 steps), and red never committed. Commit was already refused; choosing and turning were not.
  const room = JSON.parse(readFileSync(new URL('./helpers/delayed-voyage-select-room.json', import.meta.url), 'utf8'));
  assert.equal(room.game.voyageStage, 'select');
  assert.equal(room.game.players.green.voyageDelays, 1);
  const sim = SimGame.fromRoom(room, 1); sim.autoCargo = true;
  const seat = color => sim.room.lobby.seats.findIndex(s => s.color === color);
  for (const color of ['green', 'yellow']) assert.ok(!sim.legalActions(seat(color)).some(a => a.type.endsWith('-voyage')), color);
  const rotation = sim.room.game.players.green.voyageRotation, hand = sim.room.game.players.green.voyageHand;
  assert.equal(sim.act(seat('green'), {type: 'rotate-voyage', rotation: rotation === 0 ? 90 : 0}), false);
  assert.equal(sim.act(seat('green'), {type: 'play-voyage', path: hand.find(path => path !== sim.room.voyageInPlay.green)}), false);
  assert.ok(sim.legalActions(seat('red')).some(a => a.type === 'commit-voyage'));
  assert.equal(sim.run(), 'complete');
});

test('agent drivers try a seat whose list only rearranges after the other deciding seats', () => {
  const lists = {0: [{type: 'rotate-voyage', rotation: 0}, {type: 'rotate-voyage', rotation: 90}], 1: [], 2: [{type: 'commit-voyage', path: 'a'}, {type: 'play-voyage', path: 'a'}], 3: [{type: 'play-voyage', path: 'b'}]};
  const asked = [];
  const order = [...agentTurns([0, 1, 2, 3], seat => { asked.push(seat); return lists[seat]; })].map(turn => turn.seat);
  assert.deepEqual(order, [2, 0, 3]);
  // Lazy: the first seat that can do more than rearrange is found without asking for the lists after it.
  asked.length = 0;
  const first = agentTurns([0, 2, 3], seat => { asked.push(seat); return lists[seat]; }).next().value;
  assert.equal(first.seat, 2);
  assert.deepEqual(asked, [0, 2]);
  // Only rearranging seats: they still act, in order.
  assert.deepEqual([...agentTurns([3, 0], seat => lists[seat])].map(turn => turn.seat), [3, 0]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { SimGame, limitForBots, agentLegalActions, agentMemoryOf, positionKey } from '../sim.ts';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { seededRandom } from '../src/random.ts';

const bots = difficulty => ({seed: 7, hostBot: {difficulty}, bots: [{difficulty}, {difficulty}, {difficulty}]});
const state = sim => { const {history: _history, ...room} = sim.room; return JSON.stringify(room); };

test('a headless game with bots in every seat plays to the end', () => {
  for (const difficulty of [0, 4]) {
    const sim = new SimGame(bots(difficulty));
    assert.equal(sim.run(), 'complete', `difficulty ${difficulty}: ${sim.recent.slice(-5).join(', ')}`);
    assert.equal(sim.room.game.phase, 'complete');
    assert.ok(sim.room.lobby.seats.every(seat => seat.bot));
  }
});

test('the same seed plays the same game, and another seed plays another', () => {
  const play = seed => { const sim = new SimGame({...bots(2), seed}); sim.run(); return state(sim); };
  assert.equal(play(3), play(3));
  assert.notEqual(play(3), play(4));
});

test('an agent is not offered the Voyage card it has already selected (a no-op that starved the other seats)', () => {
  // Saved from training: three seats had only "select the selected card"; a worker repeated it and the fourth never acted.
  // The three sit this voyage out (Delay), so the rules now refuse the choice too (tests/rule-loops.test.js).
  const room = JSON.parse(readFileSync(new URL('./helpers/voyage-select-noop-room.json', import.meta.url), 'utf8'));
  const sim = SimGame.fromRoom(room, 1);
  for (const seat of [0, 1, 2]) {
    assert.ok(!sim.legalActions(seat).some(action => action.type === 'play-voyage'));
    assert.deepEqual(sim.agentActions(seat), []);
  }
  assert.ok(sim.agentActions(3).some(action => action.type === 'commit-voyage'));
});

test('an action the rules reject changes nothing', () => {
  const sim = new SimGame(bots(0));
  while (sim.room.lobby.heroSelection) sim.step();
  const before = state(sim);
  assert.equal(sim.act(0, {type: 'roll-sack', giftIds: []}), false);
  assert.equal(sim.act(1, {type: 'no-such-action'}), false);
  assert.equal(state(sim), before);
});

test('legal actions include the bot\'s move, each one is accepted, and listing them changes nothing', () => {
  const sim = new SimGame({...bots(4), seed: 5}), twin = new SimGame({...bots(4), seed: 5});
  for (let step = 0; step < 150 && !sim.complete; step++) {
    sim.settle(); twin.settle();
    const before = state(sim), lists = new Map(sim.deciding().map(seat => [seat, sim.legalActions(seat)]));
    assert.equal(state(sim), before, 'listing legal actions left the room as it was');
    if (step % 30 === 0) for (const [seat, legal] of lists) for (const action of legal.slice(0, 12)) {
      assert.ok(SimGame.fromRoom(sim.room).act(seat, action), `${JSON.stringify(action)} is accepted`);
    }
    const move = sim.step(); twin.step();
    if (move.kind === 'action') assert.ok(lists.get(move.seat)?.some(action => JSON.stringify(action) === JSON.stringify(move.action)), `${JSON.stringify(move.action)} was listed`);
  }
  // The game played with legal-action lists is the same game as the one without.
  assert.equal(state(sim), state(twin));
});

test('a seat\'s view shows its own hands and only the sizes of the others', () => {
  const sim = new SimGame(bots(0));
  for (let step = 0; step < 60; step++) sim.step();
  const color = sim.room.lobby.seats[1].color, view = sim.observe(1);
  for (const [other, player] of Object.entries(view.game.players)) {
    if (other === color) assert.deepEqual(player.themeHand, sim.room.game.players[color].themeHand);
    else { assert.deepEqual(player.themeHand, []); assert.deepEqual(player.voyageHand, []); assert.equal(player.themeHandCount, sim.room.game.players[other].themeHand.length); }
  }
});

test('the fast legal-action list matches trying every candidate on a full copy', () => {
  for (const [seed, autoCargo] of [[9, false], [9, true], [10, false], [11, true]]) {
    const sim = new SimGame({...bots(4), seed, autoCargo});
    for (let step = 0; step < 200 && !sim.complete; step++) {
      sim.settle();
      for (const seat of sim.deciding()) {
        const fast = sim.legalActions(seat).map(action => JSON.stringify(action));
        const exact = sim.legalActions(seat, {exact: true}).map(action => JSON.stringify(action)).filter(action => !autoCargo || !/"type":"(move-cargo|flip-cargo|stack-gifts|split-gift|transfer-cargo|auto-merge-gifts)"/.test(action));
        assert.deepEqual(fast, exact);
      }
      sim.step();
    }
  }
});

test('the fast legal-action list matches the full list in random play, through trial combat, diplomacy, sack and Theme cards', () => {
  const cargoMove = /"type":"(move-cargo|flip-cargo|stack-gifts|split-gift|transfer-cargo|auto-merge-gifts)"/;
  const offered = new Set();
  // Seed 8 plays a whole trial combat with every cargo move listed; seed 9 reaches trial spoils with autoCargo.
  for (const [seed, autoCargo, steps] of [[8, false, 900], [9, true, 720]]) {
    const sim = new SimGame({...bots(4), seed, autoCargo, advancedTrialCombat: true}), random = seededRandom(seed * 13 + 1), pick = list => list[Math.floor(random() * list.length)];
    for (let step = 0; step < steps && !sim.complete; step++) {
      const open = sim.choices();
      if (!open.length) break;
      for (const {seat, legal} of open) {
        for (const action of legal) offered.add(action.type === 'choose-palace-action' ? `${action.type} ${action.choice}` : action.type);
        const fast = legal.map(action => JSON.stringify(action));
        // choices() applies the agents' loop guard, so the full list gets it too (agentActions exact): the same rules on
        // the same memory. (legalActions without the guard is compared in the test above.)
        const exact = sim.agentActions(seat, {exact: true}).map(action => JSON.stringify(action));
        assert.deepEqual(fast, exact, `seed ${seed} step ${step} seat ${seat}`);
      }
      // A random agent: one action type, then one action of that type.
      const {seat, legal} = pick(open), byType = {};
      for (const action of legal) (byType[action.type] ??= []).push(action);
      assert.ok(sim.act(seat, pick(byType[pick(Object.keys(byType))])));
    }
  }
  for (const type of ['trial-meeting-choice', 'trial-challenge-response', 'trial-play', 'trial-pass', 'trial-done', 'trial-continue', 'trial-take-spoil', 'trial-finish-spoils',
    'choose-palace-action diplomacy', 'roll-diplomacy', 'pay-alliance-card', 'choose-palace-action sack', 'roll-sack', 'play-theme', 'play-dice-theme', 'choose-oracle'])
    assert.ok(offered.has(type), `${type} was offered`);
});

test('an agent with autoCargo sees no cargo moves and still finishes the game', () => {
  const sim = new SimGame({...bots(0), seed: 4, autoCargo: true}), random = seededRandom(4), pick = list => list[Math.floor(random() * list.length)];
  for (let step = 0; step < 3000; step++) {
    const open = sim.choices({skipForced: true});
    if (!open.length) break;
    for (const {legal} of open) assert.ok(legal.every(action => !['move-cargo', 'flip-cargo', 'stack-gifts', 'split-gift', 'transfer-cargo'].includes(action.type)));
    // A random agent: one action type, then one action of that type.
    const {seat, legal} = pick(open), types = [...new Set(legal.map(action => action.type))], type = pick(types);
    sim.act(seat, pick(legal.filter(action => action.type === type)));
  }
  assert.ok(sim.complete);
});

test('an agent swaps Helens at most once per Helen step', () => {
  const legal = [{type: 'swap-helens'}, {type: 'finish-helen'}, {type: 'finish-helen', swap: true}, {type: 'redeem-phantom', tokenId: 'x'}];
  const room = swapped => ({game: {encounterStep: 'helen', helenResult: swapped ? 'The Helens were swapped.' : 'You may compare the two Helens and choose whether to swap.'}});
  assert.deepEqual(limitForBots(room(false), legal), legal);
  assert.deepEqual(limitForBots(room(true), legal).map(action => action.type), ['finish-helen', 'redeem-phantom']);
});

// The agents' loop guard (sim.ts guardForAgent): a trained policy repeated pay / undo, palace choices, Theme cards and
// upkeep gift moves without end. Every agent game must now be finite.
const position = sim => { const {history: _h, log: _l, lobby: _lobby, ...room} = sim.room; return createHash('sha1').update(JSON.stringify(room)).digest('base64'); };
/**
 * Play a game in which every seat is an agent that picks with choose(legal, random). Returns the agent decisions (lists
 * with more than one action) and checks on the way: undo only as the way out, and no seat repeats a (position, action) pair.
 */
function agentGame(seed, autoCargo, choose, limit = 20000) {
  const sim = new SimGame({seed, bots: [{}, {}, {}], autoCargo}), random = seededRandom(seed * 7 + 3), pairs = new Set();
  let decisions = 0;
  for (let step = 0; step < limit; step++) {
    const open = sim.choices({skipForced: true});
    if (!open.length) break;
    for (const {legal} of open) if (legal.some(action => action.type === 'undo-alliance-payment'))
      assert.ok(!legal.some(action => /^(roll|finish)-/.test(action.type)), `seed ${seed}: undo offered beside ${legal.map(action => action.type)}`);
    const {seat, legal} = open[Math.floor(random() * open.length)], action = legal[choose(legal, random)];
    if (legal.length > 1) {
      decisions++;
      const pair = `${seat} ${position(sim)} ${JSON.stringify(action)}`;
      assert.ok(!pairs.has(pair), `seed ${seed}: seat ${seat} repeats ${JSON.stringify(action)}`);
      pairs.add(pair);
    }
    assert.ok(sim.act(seat, action), `seed ${seed}: ${JSON.stringify(action)} is accepted`);
  }
  return {sim, decisions, memory: agentMemoryOf(sim.room)};
}
const randomPick = (legal, random) => { const types = [...new Set(legal.map(action => action.type))], type = types[Math.floor(random() * types.length)], of = legal.flatMap((action, i) => action.type === type ? [i] : []); return of[Math.floor(random() * of.length)]; };

test('random agents never repeat a position and action, finish every game, and stay under a decision bound', () => {
  // Measured (scratch runs, 40 seeds): autoCargo about 400 decisions per game (max 459); without it about 1400 (max 1561).
  for (const [seed, autoCargo, bound] of [[1, true, 1000], [2, true, 1000], [3, true, 1000], [3, false, 3000], [4, false, 3000]]) {
    const {sim, decisions} = agentGame(seed, autoCargo, randomPick);
    assert.ok(sim.complete, `seed ${seed} autoCargo ${autoCargo}: ${sim.recent.slice(-6).join(', ')}`);
    assert.ok(decisions < bound, `seed ${seed}: ${decisions} decisions`);
  }
});

test('an adversarial agent that prefers undo, payments, palace choices, Theme cards and upkeep moves still finishes', () => {
  const prefer = ['undo-alliance-payment', 'pay-alliance-card', 'choose-palace-action', 'play-theme', 'move-all-upkeep-gifts', 'move-upkeep-gift', 'flip-upkeep-gift', 'trade-upkeep-gift', 'propose-upkeep-trade', 'cancel-upkeep-trade', 'look-at-helen'];
  const onward = /^(finish|pass|next|skip|continue|depart|draw|roll|accept|begin|commit|discard)-/;
  // Its first preferred type; else anything that does not move the game on; else a random action.
  const stall = (legal, random) => {
    for (const type of prefer) { const i = legal.findIndex(action => action.type === type); if (i >= 0) return i; }
    const slow = legal.flatMap((action, i) => onward.test(action.type) ? [] : [i]);
    return slow.length ? slow[Math.floor(random() * slow.length)] : Math.floor(random() * legal.length);
  };
  // Measured (40 seeds): about 430 decisions per game, max 669; the step limit cut lists in most games.
  let capped = 0;
  for (const seed of [12, 5, 8]) {
    const {sim, decisions, memory} = agentGame(seed, true, stall);
    assert.ok(sim.complete, `seed ${seed}: ${sim.recent.slice(-6).join(', ')}`);
    assert.ok(decisions < 1500, `seed ${seed}: ${decisions} decisions`);
    capped += memory.capped;
  }
  assert.ok(capped > 0, 'the step limit was used');
});

test('agentLegalActions keeps the loop guard between calls on the same room: a palace choice is not taken back', () => {
  // The moves are sent as a server sends them ({auto: true}: SimGame.act does not record them for the guard).
  const sim = new SimGame({...bots(4), seed: 6, autoCargo: true});
  // Bots play until a seat may choose diplomacy or sack at a palace.
  let seat = -1;
  for (let step = 0; step < 4000 && seat < 0 && !sim.complete; step++) {
    sim.settle();
    for (const index of sim.deciding()) {
      const types = sim.legalActions(index).filter(action => action.type === 'choose-palace-action').map(action => action.choice);
      if (types.includes('diplomacy') && types.includes('sack')) { seat = index; break; }
    }
    if (seat < 0) sim.step();
  }
  assert.ok(seat >= 0, 'a palace choice came up');
  const choice = name => ({type: 'choose-palace-action', choice: name}), has = (list, name) => list.some(action => action.type === 'choose-palace-action' && action.choice === name);
  assert.ok(has(agentLegalActions(sim.room, seat), 'diplomacy'));
  assert.ok(sim.act(seat, choice('diplomacy'), {auto: true}));
  // Choosing diplomacy again changes nothing: it leads to the position the seat is in.
  assert.ok(!has(agentLegalActions(sim.room, seat), 'diplomacy'));
  assert.ok(sim.act(seat, choice('sack'), {auto: true}));
  const legal = agentLegalActions(sim.room, seat);
  assert.ok(!has(legal, 'diplomacy') && !has(legal, 'sack'), 'no way back to diplomacy, and sack again changes nothing');
  assert.ok(legal.some(action => action.type === 'roll-sack'), 'the seat can still go on');
  // Players keep the rules: the unguarded list still has the way back.
  assert.ok(has(sim.legalActions(seat), 'diplomacy'));
});

test('the loop guard ignores the order of a hand and of the cargo list (an undo puts the card back at the end of the hand)', () => {
  const sim = new SimGame({...bots(0), seed: 3});
  for (let step = 0; step < 400; step++) sim.step();
  const color = Object.keys(sim.room.game.players).find(c => sim.room.game.players[c].themeHand.length > 1 && sim.room.game.players[c].cargo.length > 1);
  assert.ok(color, 'a hero with two cards and two gifts');
  const other = structuredClone(sim.room), player = other.game.players[color];
  player.themeHand.reverse(); player.cargo.reverse();
  assert.equal(positionKey(other), positionKey(sim.room));
  const moved = structuredClone(sim.room);
  moved.game.players[color].themeHand.pop();
  assert.notEqual(positionKey(moved), positionKey(sim.room));
});

test('theme play counts follow accepted plays and ignore hand-limit discards', () => {
  const sim = new SimGame(bots(0));
  let plays = 0, discards = 0;
  while (!sim.complete && sim.steps < 5000) {
    const step = sim.step();
    if (step.kind === 'idle') break;
    if (step.action?.type === 'play-starting-master-shipwork' || step.action?.type === 'play-theme') {
      plays++;
      assert.ok(sim.themesPlayed[step.seat] > 0);
    }
    if (step.action?.type.startsWith('discard-excess-theme')) discards++;
  }
  assert.ok(plays && discards);
  assert.equal(sim.themesPlayed.reduce((sum, count) => sum + count, 0), plays);
});

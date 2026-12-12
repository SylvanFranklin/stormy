// Planning at play time (rl/search.ts): fairness of the determinized worlds, no change to the real room, time budget.
// Run: node --import tsx --test tests/rl-search.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { SimGame, agentMemoryOf } from '../sim.ts';
import { botPreset } from '../src/bot-config.ts';
import { policyFromJson, randomPolicyJson } from '../rl/policy.ts';
import { encodeState } from '../rl/encode.ts';
import { seededRandom } from '../src/random.ts';
import { determinize, searchChoose } from '../rl/search.ts';

const policy = policyFromJson(randomPolicyJson({hidden: 64, emb: 32, layers: 2}, 3));
const memoryOf = seat => seat.botMemory?.helen?.tokens || {};

/** A mid-game room where a seat has a choice, other hands hold cards and Helens are on the board. */
function midGame(seed = 11) {
  const config = {...botPreset(4), helenMemory: 2};
  const sim = new SimGame({seed, hostBot: config, bots: [config, config, config], autoCargo: true});
  for (let i = 0; i < 20000 && !sim.complete; i++) {
    const game = sim.room.game;
    if (game && game.turn >= 3 && game.phase === 'voyage') {
      for (const seat of sim.deciding()) {
        const others = sim.room.lobby.seats.filter((_, i) => i !== seat).map(s => game.players[s.color]);
        if (others.every(p => p.themeHand.length) && others.some(p => p.voyageHand.length) && game.helens.length >= 3) {
          const room = structuredClone(sim.room), legal = sim.agentActions(seat);
          if (legal.length > 1) return {room, seat, legal};
        }
      }
    }
    sim.step();
  }
  throw new Error('no mid-game decision found');
}

/** The same room with other hidden facts: other hands, draw orders, unseen Helen identities, the shuffle seed. */
function otherHiddenFacts(room, seat) {
  const b = structuredClone(room), game = b.game, seats = b.lobby.seats, me = seats[seat], changed = new Set();
  const other = seats.find((_, i) => i !== seat), player = game.players[other.color];
  // A Theme card from another hand trades places with one in the draw pile; the pile turns over.
  const theme = b.decks.theme;
  if (theme.draw.length) { [player.themeHand[0], theme.draw[0]] = [theme.draw[0], player.themeHand[0]]; changed.add('theme hand'); }
  theme.draw.reverse();
  // A Voyage card of another hand (not the one in play) trades places with one of its season's pile.
  for (const s of seats) {
    if (s === me) continue;
    const hand = game.players[s.color].voyageHand, inPlay = b.voyageInPlay?.[s.color];
    const i = hand.findIndex(card => card !== inPlay);
    if (i < 0) continue;
    const season = /-(winter|spring|summer|autumn)-/.exec(hand[i])[1], deck = b.decks['voyage-' + season];
    if (deck?.draw.length) { [hand[i], deck.draw[0]] = [deck.draw[0], hand[i]]; changed.add('voyage hand'); break; }
  }
  // Or two other heroes trade a Voyage card of one season.
  if (!changed.has('voyage hand')) {
    const cards = seats.filter(s => s !== me).flatMap(s => game.players[s.color].voyageHand.map((card, i) => ({s, i, card})).filter(x => x.card !== b.voyageInPlay?.[s.color]));
    const season = card => /-(winter|spring|summer|autumn)-/.exec(card)[1];
    const x = cards.find(x => cards.some(y => y.s !== x.s && season(y.card) === season(x.card))), y = x && cards.find(y => y.s !== x.s && season(y.card) === season(x.card));
    if (x && y) { const hx = game.players[x.s.color].voyageHand, hy = game.players[y.s.color].voyageHand; [hx[x.i], hy[y.i]] = [hy[y.i], hx[x.i]]; changed.add('voyage hand'); }
  }
  for (const key of Object.keys(b.decks)) if (key !== 'theme' && key !== 'helen-year') b.decks[key].draw.reverse();
  // Two Helens the seat has not seen trade identities (the seats that saw them saw the other identity).
  const known = memoryOf(me), unknown = game.helens.filter(t => !(t.owner && t.faceUp) && !known[t.id]);
  const pair = unknown.find(t => t.identity === 'helen') ? [unknown.find(t => t.identity === 'helen'), unknown.find(t => t.identity !== 'helen')] : unknown.slice(0, 2);
  if (pair[0] && pair[1]) {
    [pair[0].identity, pair[1].identity] = [pair[1].identity, pair[0].identity];
    for (const s of seats) if (s !== me) for (const t of pair) if (memoryOf(s)[t.id]) memoryOf(s)[t.id].identity = t.identity;
    if (pair[0].identity !== pair[1].identity) changed.add('helen');
  }
  b.shuffleState = {seed: 'f'.repeat(64), counter: 3};
  b.changed = [...changed];
  return b;
}

const hiddenFree = room => { const {history: _h, changed: _c, ...rest} = room; return JSON.stringify(rest); };

test('the test rooms differ only in what the seat cannot see', () => {
  const {room, seat} = midGame();
  const b = otherHiddenFacts(room, seat);
  assert.notEqual(hiddenFree(room), hiddenFree(b), 'the hidden facts changed');
  assert.deepEqual(Array.from(encodeState(room, seat)), Array.from(encodeState(b, seat)), 'the seat sees the same');
});

test('determinize: equal worlds from rooms that differ only in hidden facts', () => {
  const kinds = new Set();
  for (const game of [11, 12, 13, 14]) {
    const {room, seat} = midGame(game);
    const b = otherHiddenFacts(room, seat);
    b.changed.forEach(kind => kinds.add(kind));
    assert.deepEqual(Array.from(encodeState(room, seat)), Array.from(encodeState(b, seat)));
    for (const seed of [1, 2, 3]) {
      const x = determinize(room, seat, seededRandom(seed)), y = determinize(b, seat, seededRandom(seed));
      assert.equal(hiddenFree(x), hiddenFree(y), 'game ' + game + ' world ' + seed);
    }
  }
  assert.deepEqual([...kinds].sort(), ['helen', 'theme hand', 'voyage hand'], 'the test changed every kind of hidden fact');
  const {room, seat} = midGame();
  // Different seeds give different worlds, with the same counts.
  const x = determinize(room, seat, seededRandom(1)), y = determinize(room, seat, seededRandom(2));
  assert.notEqual(hiddenFree(x), hiddenFree(y));
  for (const s of room.lobby.seats) {
    assert.equal(x.game.players[s.color].themeHand.length, room.game.players[s.color].themeHand.length);
    assert.equal(x.game.players[s.color].voyageHand.length, room.game.players[s.color].voyageHand.length);
  }
  assert.deepEqual(x.game.players[room.lobby.seats[seat].color], room.game.players[room.lobby.seats[seat].color], 'own hero unchanged');
  assert.equal(x.decks.theme.draw.length, room.decks.theme.draw.length);
  assert.equal(x.game.helens.filter(t => t.identity === 'helen').length, 1, 'one real Helen');
});

test('search: same distribution for rooms that differ only in hidden facts', () => {
  const {room, seat, legal} = midGame();
  const b = otherHiddenFacts(room, seat);
  const options = {sims: 8, skipProb: 1.01, maxCandidates: 3};
  for (const seed of [5, 6]) {
    const x = searchChoose(policy, room, seat, legal, {...options, random: seededRandom(seed)});
    const y = searchChoose(policy, b, seat, legal, {...options, random: seededRandom(seed)});
    assert.ok(x.searched && x.simulations > 0);
    assert.deepEqual(x.candidates, y.candidates);
    assert.equal(x.index, y.index);
  }
});

test('search: the real room and its loop guard memory stay as they were', () => {
  const config = {...botPreset(4), helenMemory: 2};
  const sim = new SimGame({seed: 4, hostBot: config, bots: [config, config, config], autoCargo: true});
  let checked = 0;
  for (let i = 0; i < 4000 && !sim.complete && checked < 5; i++) {
    const seat = sim.deciding()[0];
    const legal = seat === undefined ? [] : sim.agentActions(seat);
    if (legal.length > 1 && sim.room.game) {
      const before = hiddenFree(sim.room), memory = agentMemoryOf(sim.room), seen = memory.seats.map(s => s?.seen.size ?? 0);
      const result = searchChoose(policy, sim.room, seat, legal, {sims: 4, skipProb: 1.01, random: seededRandom(i), memoryRoom: sim.room});
      assert.ok(result.index >= 0 && result.index < legal.length);
      assert.equal(hiddenFree(sim.room), before);
      assert.deepEqual(agentMemoryOf(sim.room).seats.map(s => s?.seen.size ?? 0), seen);
      checked++;
      sim.act(seat, legal[result.index]);
    } else sim.step();
  }
  assert.equal(checked, 5);
});

test('search: time budget, skip and off', () => {
  const {room, seat, legal} = midGame();
  const timed = searchChoose(policy, room, seat, legal, {ms: 60, skipProb: 1.01, random: seededRandom(1)});
  assert.ok(timed.searched && timed.ms < 400, 'took ' + timed.ms);
  assert.equal(searchChoose(policy, room, seat, legal, {ms: 0, random: seededRandom(1)}).skipped, 'off');
  assert.equal(searchChoose(policy, room, seat, legal, {ms: 50, skipProb: 0, random: seededRandom(1)}).skipped, 'confident');
  assert.equal(searchChoose(policy, room, seat, legal.slice(0, 1), {ms: 50}).skipped, 'single');
});

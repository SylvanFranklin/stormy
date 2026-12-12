import test from 'node:test';
import assert from 'node:assert/strict';
import { SimGame } from '../sim.ts';
import { ACTION_DIM, ACTION_TYPES, STATE_DIM, encodeAction, encodeState } from '../rl/encode.ts';

const bots = () => ({hostBot: {difficulty: 4, helenMemory: 2}, bots: [{difficulty: 4}, {difficulty: 4}, {difficulty: 4}], autoCargo: true});

/** Play seeded random legal choices; call visit at each decision. */
function play(seed, visit, limit = 3000) {
  const sim = new SimGame({seed, ...bots()});
  for (let n = 0; n < limit && !sim.complete; n++) {
    const choices = sim.choices({skipForced: true});
    if (!choices.length) break;
    const {seat, legal} = choices[0];
    visit?.(sim, seat, legal);
    sim.act(seat, legal[Math.floor(sim.random() * legal.length)]);
  }
  return sim;
}

test('dimensions and vocabulary are fixed', () => {
  // Changing these breaks trained checkpoints: update them on purpose only.
  assert.equal(STATE_DIM, 1715);
  assert.equal(ACTION_DIM, 289);
  assert.equal(new Set(ACTION_TYPES).size, ACTION_TYPES.length);
  assert.equal(ACTION_TYPES.at(-1), 'other');
});

test('values are finite and in range; every legal action type is in the vocabulary', () => {
  const unknown = new Set();
  let checked = 0;
  play(11, (sim, seat, legal) => {
    const state = encodeState(sim.room, seat);
    assert.equal(state.length, STATE_DIM);
    for (const v of state) assert.ok(Number.isFinite(v) && Math.abs(v) <= 5, 'state value ' + v);
    for (const action of legal) {
      if (!ACTION_TYPES.includes(action.type)) unknown.add(action.type);
      const row = encodeAction(sim.room, seat, action);
      assert.equal(row.length, ACTION_DIM);
      for (const v of row) assert.ok(Number.isFinite(v) && Math.abs(v) <= 5, action.type + ' value ' + v);
    }
    checked++;
  });
  assert.ok(checked > 100);
  assert.deepEqual([...unknown], []);
});

// Equal cards and equal damage tokens are the same choice, so these may repeat.
const interchangeable = new Set(['repair-ship', 'select-sea-repair', 'repair-with-rope', 'play-theme', 'discard-excess-themes', 'discard-excess-theme', 'trial-play', 'play-voyage', 'commit-voyage']);
test('distinct legal actions encode differently', () => {
  let same = 0, total = 0;
  const examples = [];
  for (const seed of [12, 15]) play(seed, (sim, seat, legal) => {
    const rows = new Map();
    for (const action of legal) {
      if (interchangeable.has(action.type)) continue;
      const key = encodeAction(sim.room, seat, action).join(',');
      total++;
      if (rows.has(key)) { same++; if (examples.length < 3) examples.push([rows.get(key), action]); } else rows.set(key, action);
    }
  }, 500);
  assert.ok(same / total < 0.02, same + ' of ' + total + ' actions share an encoding: ' + JSON.stringify(examples));
});

test('another seat\'s hidden cards and unseen Helen identities do not change the encoding', () => {
  let compared = 0;
  play(13, (sim, seat) => {
    if (compared >= 40 || sim.room.lobby.heroSelection || !sim.room.game) return;
    const room = structuredClone(sim.room), before = encodeState(room, seat);
    const game = room.game, me = room.lobby.seats[seat].color;
    const themes = ['/cards/theme/018-will-of-zeus.webp', '/cards/theme/015-leviathan.webp'];
    for (const [color, player] of Object.entries(game.players)) {
      if (color === me || game.insideInformation?.actor === me) continue;
      player.themeHand = player.themeHand.map((_, i) => themes[i % 2]);
      player.voyageHand = player.voyageHand.map(() => '/cards/voyage/064-autumn-16.webp');
      player.priorityVoyage = undefined;
    }
    const known = room.lobby.seats[seat].botMemory?.helen?.tokens || {};
    for (const token of game.helens) if (!(token.owner && token.faceUp) && !known[token.id] && token.owner !== me) token.identity = token.identity === 'helen' ? 'illusion' : 'helen';
    if (room.trialCombat && game.trialMeeting) {
      const side = game.trialMeeting.players.indexOf(me);
      if (side >= 0) room.trialCombat.hands[1 - side] = room.trialCombat.hands[1 - side].map(() => '/cards/combat/001-cheap-shot.webp');
      room.trialCombat.deck = [...room.trialCombat.deck].reverse();
    }
    const after = encodeState(room, seat);
    const diff = before.findIndex((v, i) => v !== after[i]);
    assert.equal(diff, -1, 'state index ' + diff + ' changed in ' + game.phase);
    compared++;
  });
  assert.ok(compared >= 40);
});

test('encoding is fast', () => {
  const samples = [];
  play(14, (sim, seat, legal) => { if (samples.length < 200) samples.push({room: structuredClone(sim.room), seat, legal}); }, 600);
  const state = new Float32Array(STATE_DIM), row = new Float32Array(ACTION_DIM);
  for (const {room, seat, legal} of samples) { encodeState(room, seat, state); for (const a of legal) encodeAction(room, seat, a, row); }
  let t = performance.now(), n = 0;
  for (let r = 0; r < 20; r++) for (const {room, seat} of samples) { encodeState(room, seat, state); n++; }
  const stateUs = (performance.now() - t) * 1000 / n;
  t = performance.now(); n = 0;
  for (let r = 0; r < 20; r++) for (const {room, seat, legal} of samples) for (const a of legal) { encodeAction(room, seat, a, row); n++; }
  const actionUs = (performance.now() - t) * 1000 / n;
  console.log('encodeState ' + stateUs.toFixed(1) + ' us, encodeAction ' + actionUs.toFixed(2) + ' us');
  // Targets are 30 us and 3 us; the bounds leave room for a busy machine.
  assert.ok(stateUs < 100, 'encodeState ' + stateUs + ' us');
  assert.ok(actionUs < 10, 'encodeAction ' + actionUs + ' us');
});

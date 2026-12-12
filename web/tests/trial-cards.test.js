import { test } from 'node:test';
import assert from 'node:assert/strict';
import cards from '../cards.json' with { type: 'json' };
import { canPlayTrialCard, resolveTrialCards, previewTrialCard } from '../src/trial-cards.ts';
import { createTrial, actTrial } from '../src/trial-multiplayer.ts';

const face = damage => ({ damage, image: 'spear' });
const state = (weapon = [0, 0]) => ({ weapon, defense: [0, 0], hitPoints: [5, 5], results: [[face(3), face(2)], [face(4), face(1)]] });
const card = slug => cards.combat.find(path => path.includes(slug));

test('Hurl Spear is playable only while the spear is the attack die', () => {
  assert.equal(canPlayTrialCard(state([0, 1]), 0, card('hurl-spear')), true);
  assert.equal(canPlayTrialCard(state([0, 1]), 1, card('hurl-spear')), false);
  const game = createTrial(cards.combat); game.weapon[0] = 1;
  assert.equal(actTrial(game, 0, 'trial-play', ['A', 'B'], game.hands[0].find(path => path.includes('hurl-spear'))), false);
});

test('octopus draws are counted for the face-down indicator instead of a message', async () => {
  const random = Math.random;
  try {
    const game = createTrial(cards.combat);
    Math.random = () => 0.99; // last face: octopus on every die
    actTrial(game, 0, 'trial-pass', ['A', 'B']); actTrial(game, 1, 'trial-pass', ['A', 'B']);
    assert.deepEqual(game.drew, [2, 2]); assert.equal(game.hands[0].length, 5); assert.doesNotMatch(game.message, /drew/);
    // The draw stays recorded until the next roll; each combatant's Done hides it from their view.
    actTrial(game, 0, 'trial-done', ['A', 'B']); actTrial(game, 1, 'trial-done', ['A', 'B']); actTrial(game, 0, 'trial-pass', ['A', 'B']);
    assert.deepEqual(game.drew, [2, 2]);
  } finally { Math.random = random; }
});

test('each combatant presses Done after a roll before playing again', () => {
  const game = createTrial(cards.combat);
  assert.equal(actTrial(game, 0, 'trial-done', ['A', 'B']), false);
  actTrial(game, 0, 'trial-pass', ['A', 'B']); actTrial(game, 1, 'trial-pass', ['A', 'B']);
  if (game.outcome) return;
  assert.deepEqual(game.reviewed, [false, false]);
  assert.equal(actTrial(game, 1, 'trial-pass', ['A', 'B'], undefined, true), false);
  assert.equal(actTrial(game, 1, 'trial-done', ['A', 'B']), true);
  assert.ok(game.results[0]); // results stay for the side still reviewing
  assert.equal(actTrial(game, 1, 'trial-pass', ['A', 'B'], undefined, true), true);
  assert.equal(actTrial(game, 0, 'trial-pass', ['A', 'B'], undefined, true), false);
  assert.equal(actTrial(game, 0, 'trial-done', ['A', 'B']), true);
  assert.equal(actTrial(game, 0, 'trial-pass', ['A', 'B'], undefined, true), true);
});

test('Hurl Spear adds two to the spear and badges the thrown die', () => {
  const game = state();
  assert.deepEqual(resolveTrialCards(game, [card('hurl-spear'), null]), [[5, 2], [4, 1]]);
  assert.deepEqual(game.badges, [['Thrown', null], [null, null]]);
});

test('weapon bonuses require the correct die and knife and fist bonuses require the matching face', () => {
  for (const [slug, weapon, bonus] of [['vicious-thrust', 0, 1], ['savage-slash', 1, 2]]) {
    const game = state([weapon, 0]);
    assert.equal(canPlayTrialCard(game, 0, card(slug)), true);
    assert.equal(canPlayTrialCard(state([(weapon + 1) % 3, 0]), 0, card(slug)), false);
    assert.equal(resolveTrialCards(game, [card(slug), null])[0][0], 3 + bonus);
    assert.ok(game.badges[0][0]);
  }
  for (const [slug, image, bonus] of [['knife-in-ribs', 'knife', 3], ['crushing-blow', 'fist', 1]]) {
    const game = state([2, 0]); game.results[0][0].image = image;
    assert.equal(canPlayTrialCard(game, 0, card(slug)), true);
    assert.equal(canPlayTrialCard(state(), 0, card(slug)), false);
    const values = resolveTrialCards(game, [card(slug), null]);
    assert.equal(values[0][0], 3 + bonus); assert.ok(game.badges[0][0]);
    if (slug === 'crushing-blow') { assert.equal(values[1][1], 0); assert.ok(game.badges[1][1]); }
    game.results[0][0].image = 'octopus';
    assert.deepEqual(resolveTrialCards(game, [card(slug), null]), [[3, 2], [4, 1]]);
  }
});

test('defense, blinding, and exchanges modify and label final values', () => {
  for (const [slug, expected] of [['all-out-defense', [[3, 5], [4, 1]]], ['sweat-blinded', [[3, 2], [2, 1]]], ['greaves', [[3, 3], [4, 1]]], ['deflect', [[3, 1], [4, 2]]], ['first-strike', [[4, 2], [3, 1]]]]) {
    const game = state(); assert.deepEqual(resolveTrialCards(game, [card(slug), null]), expected);
    for (let side = 0; side < 2; side++) for (let kind = 0; kind < 2; kind++) if (expected[side][kind] !== game.results[side][kind].damage) assert.ok(game.badges[side][kind], slug);
  }
  const game = state(); game.results[0][0].damage = 1;
  assert.equal(canPlayTrialCard(Object.assign(state(), { defense: [1, 0] }), 0, card('all-out-defense')), false);
});

test('cheap shot applies before rolling and can end the duel without rolling', () => {
  const game = createTrial([]); game.hitPoints = [5, 0]; game.hands[0] = [card('cheap-shot')];
  assert.ok(actTrial(game, 0, 'trial-play', ['A', 'B'], game.hands[0][0]));
  assert.ok(actTrial(game, 1, 'trial-pass', ['A', 'B']));
  assert.equal(game.outcome, 'A wins the trial combat.'); assert.deepEqual(game.results, [null, null]);
});

test('rocks skip the specified dice and greaves prevents broken defense', () => {
  const random = Math.random;
  try {
    Math.random = () => 0.7; // broken face on six-sided dice
    for (const [slug, bonus] of [['huge-rock', 2], ['massive-boulder', 3]]) {
      const game = createTrial([]); game.hands[0] = [card(slug)];
      actTrial(game, 0, 'trial-play', ['A', 'B'], game.hands[0][0]); actTrial(game, 1, 'trial-pass', ['A', 'B']);
      assert.equal(game.results[0][1].image, 'skipped'); assert.equal(game.results[1][0].image, 'skipped');
      assert.equal(game.values[0][0], game.results[0][0].damage + bonus); assert.equal(game.badges[0][1], 'Skipped');
    }
    const game = createTrial([]); game.hands[0] = [card('greaves')];
    actTrial(game, 0, 'trial-play', ['A', 'B'], game.hands[0][0]); actTrial(game, 1, 'trial-pass', ['A', 'B']);
    assert.equal(game.results[0][1].image, 'broken shield'); assert.equal(game.defense[0], 0); assert.equal(game.defense[1], 1);
  } finally { Math.random = random; }
});

test('bulwark persists until its owner takes damage and old games need no field', () => {
  const game = state(); game.bulwark = [true, false];
  assert.equal(resolveTrialCards(game, [null, null])[1][0], 3); assert.equal(game.badges[1][0], 'Bulwark');
  const trial = createTrial([]); delete trial.bulwark; trial.hands[0] = [card('bulwark-of-the-achaeans')];
  const random = Math.random;
  try {
    Math.random = () => 0; actTrial(trial, 0, 'trial-play', ['A', 'B'], trial.hands[0][0]); actTrial(trial, 1, 'trial-pass', ['A', 'B']);
    assert.equal(trial.bulwark[0], true);
    trial.reviewed = [true, true]; trial.hands[1] = [card('cheap-shot')]; actTrial(trial, 0, 'trial-pass', ['A', 'B']); actTrial(trial, 1, 'trial-play', ['A', 'B'], trial.hands[1][0]);
    assert.equal(trial.bulwark[0], false);
  } finally { Math.random = random; }
});

const playRound = (game, left, right = null) => {
  game.reviewed = [true, true]; // both combatants pressed Done on the previous roll
  if (left) game.hands[0].push(card(left));
  if (right) game.hands[1].push(card(right));
  actTrial(game, 0, left ? 'trial-play' : 'trial-pass', ['A', 'B'], left && card(left));
  actTrial(game, 1, right ? 'trial-play' : 'trial-pass', ['A', 'B'], right && card(right));
};
const withRolls = (rolls, run) => {
  const random = Math.random; let index = 0;
  try { Math.random = () => rolls[index++] ?? 0; run(); } finally { Math.random = random; }
};

test('balance and aid change hit points before rolling and aid is capped', () => withRolls([], () => {
  const game = createTrial([]); game.hitPoints = [2, 5]; playRound(game, 'zeus-balance');
  assert.deepEqual(game.hitPoints, [4, 4]);
  game.hitPoints = [5, 5]; playRound(game, 'divine-aid'); assert.equal(game.hitPoints[0], 5);
  game.hitPoints = [2, 5]; playRound(game, 'divine-aid'); assert.equal(game.hitPoints[0], 3);
}));

test('time out restores dice and hit points and starts another round without rolling', () => {
  const game = createTrial([]); game.weapon = [2, 1]; game.defense = [1, 2]; game.hitPoints = [3, 5];
  withRolls([], () => playRound(game, 'time-out'));
  assert.deepEqual(game.weapon, [0, 0]); assert.deepEqual(game.defense, [0, 0]);
  assert.deepEqual(game.hitPoints, [4, 5]); assert.deepEqual(game.results, [null, null]); assert.equal(game.round, 2);
});

test('ending cards stop the duel without rolling and nightfall requires three lost dice each', () => {
  for (const slug of ['truce-broken', 'nightfall-draw', 'compare-lineage', 'divine-mist']) {
    const game = createTrial([]); game.hitPoints = [4, 2]; game.weapon = [2, 1]; game.defense = [1, 2];
    withRolls([], () => playRound(game, slug));
    assert.match(game.outcome, /A has more hit points/); assert.deepEqual(game.results, [null, null]);
  }
  const game = createTrial([]); assert.equal(canPlayTrialCard(game, 0, card('nightfall-draw')), false);
  game.weapon = [2, 1]; game.defense = [1, 2]; assert.equal(canPlayTrialCard(game, 0, card('nightfall-draw')), true);
  game.hitPoints = [3, 3]; withRolls([], () => playRound(game, 'truce-broken')); assert.match(game.outcome, /draw/);
});

test('new weapon and disarm change weapon state and disarm skips attack', () => withRolls([], () => {
  const game = createTrial([]); assert.equal(canPlayTrialCard(game, 0, card('new-weapon')), false);
  game.weapon = [2, 0]; assert.equal(canPlayTrialCard(game, 0, card('new-weapon')), true);
  playRound(game, 'new-weapon', 'disarm'); assert.equal(game.weapon[0], 1); assert.equal(game.values[0][0], 0); assert.equal(game.badges[0][0], 'Skipped');
  const other = createTrial([]); other.weapon[1] = 2; playRound(other, 'disarm'); assert.equal(other.weapon[1], 2);
}));

test('stunned chooses the lower defense roll', () => withRolls([0, 0, 0, 0.5, 0], () => {
  const game = createTrial([]); playRound(game, 'stunned');
  assert.equal(game.values[1][0], 2); assert.equal(game.values[1][1], 2); assert.equal(game.badges[1][1], 'Stunned');
}));

test('prayer skips attack and protects defense, then adds a labeled bonus next round', () => withRolls([0.7, 0, 0, 0, 0, 0, 0], () => {
  const game = createTrial([]); delete game.prayerBonus;
  playRound(game, 'boastful-prayer'); assert.equal(game.results[0][0].image, 'skipped'); assert.equal(game.defense[0], 0);
  playRound(game, null); assert.equal(game.values[0][0], 4); assert.equal(game.badges[0][0], 'Prayer'); assert.equal(game.prayerBonus[0], false);
}));

test('fury chooses the best attack and persists until its owner deals damage', () => withRolls([0, 0.2, 0.5, 0.5, 0, 0, 0, 0, 0.5, 0, 0, 0], () => {
  const game = createTrial([]); delete game.lionsFury; playRound(game, 'lion-s-fury');
  assert.equal(game.values[0][0], 5); assert.equal(game.badges[0][0], 'Fury'); assert.equal(game.lionsFury[0], false);
  const other = createTrial([]); other.lionsFury = [true, false]; other.hitPoints = [5, 5];
  withRolls([], () => playRound(other, null)); assert.equal(other.lionsFury[0], true);
}));

test('epic taunt keeps the attack reroll and labels it', () => withRolls([0, 0, 0.5, 0, 0], () => {
  const game = createTrial([]); playRound(game, 'epic-taunt');
  assert.equal(game.values[1][0], 2); assert.equal(game.badges[1][0], 'Taunted');
}));


test('card previews show die, hit point, and duel changes without changing the game', () => {
  const game = { weapon: [0, 2], defense: [0, 0], hitPoints: [5, 3], results: [null, null] };
  const snapshot = JSON.stringify(game);
  assert.equal(previewTrialCard(game, 0, '/c/020-hurl-spear.webp').dice[0][0], 'Thrown +2');
  assert.deepEqual(previewTrialCard(game, 0, '/c/027-zeus-balance.webp').hitPoints, [4, 4]);
  assert.equal(previewTrialCard(game, 1, '/c/017-crushing-blow.webp').dice[0][1], 'Ignored');
  assert.equal(previewTrialCard(game, 0, '/c/025-truce-broken.webp').note, 'The truce ended the duel');
  assert.equal(JSON.stringify(game), snapshot);
});

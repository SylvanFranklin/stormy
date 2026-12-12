import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableHeroes, currentPicker, pickHero, rollPickOrder, startHeroSelection } from '../src/hero-selection.ts';

// Each die is the next scripted value, as a zero-based face.
const scripted = (...faces) => () => faces.shift() - 1;

test('the highest differential picks first and a tie makes every seat roll again', () => {
  // First roll: 5, 2, 2, 0 (seats 1 and 2 tie). Second roll: 1, 4, 2, 5.
  const selection = rollPickOrder(4, scripted(6,1, 4,2, 3,1, 3,3, 2,1, 6,2, 1,3, 6,1));
  assert.deepEqual(selection.order, [3, 1, 2, 0]);
  // Only the deciding roll is kept.
  assert.deepEqual(selection.rounds.map(round => round.map(roll => roll.difference)), [[1, 4, 2, 5]]);
  assert.deepEqual(selection.picks, [null, null, null, null]);
});

test('re-rolls continue until no tie remains', () => {
  const selection = rollPickOrder(2, scripted(1,1, 2,2, 5,3, 4,2, 1,1, 1,6));
  assert.equal(selection.rounds.length, 1);
  assert.deepEqual(selection.rounds[0].map(roll => roll.dice), [[1, 1], [1, 6]]);
  assert.deepEqual(selection.order, [1, 0]);
});

test('random rolls always give a strict order of every seat', () => {
  for (let count = 1; count <= 4; count++) for (let i = 0; i < 50; i++) {
    const selection = rollPickOrder(count, max => Math.floor(Math.random() * max));
    assert.deepEqual([...selection.order].sort(), Array.from({length: count}, (_, seat) => seat));
    for (const roll of selection.rounds.flat()) assert.equal(roll.difference, Math.abs(roll.dice[0] - roll.dice[1]));
  }
});

test('players pick in order', () => {
  const selection = startHeroSelection(4, scripted(6,1, 5,1, 4,1, 3,1));
  assert.equal(pickHero(selection, 1, 'red'), false);
  assert.equal(pickHero(selection, 0, 'orange'), false);
  assert.equal(pickHero(selection, 0, 'red'), true);
  assert.equal(pickHero(selection, 1, 'red'), false);
  assert.equal(pickHero(selection, 1, 'yellow'), true);
  assert.equal(pickHero(selection, 2, 'purple'), true);
  assert.equal(pickHero(selection, 3, 'wine'), true);
  assert.deepEqual(selection.picks, ['red', 'yellow', 'purple', 'wine']);
  assert.equal(currentPicker(selection), undefined);
});

test('Paris is always in play', () => {
  const three = startHeroSelection(3, scripted(6,1, 5,1, 4,1));
  pickHero(three, 0, 'red');
  assert.deepEqual(availableHeroes(three), ['green', 'blue', 'yellow', 'purple', 'olive', 'wine']);
  pickHero(three, 1, 'blue');
  // The last seat still picks, but only Paris is open.
  assert.deepEqual(availableHeroes(three), ['yellow']);
  assert.equal(pickHero(three, 2, 'green'), false);
  assert.equal(pickHero(three, 2, 'yellow'), true);
  assert.deepEqual(three.picks, ['red', 'blue', 'yellow']);
  assert.deepEqual(startHeroSelection(1, scripted()).picks, ['yellow']);
});

test('two-player games use Paris and Menelaos', () => {
  const selection = startHeroSelection(2, scripted(1,1, 6,1));
  assert.deepEqual(availableHeroes(selection), ['yellow', 'green']);
  assert.equal(pickHero(selection, 1, 'red'), false);
  assert.equal(pickHero(selection, 1, 'green'), true);
  assert.deepEqual(availableHeroes(selection), ['yellow']);
  assert.equal(pickHero(selection, 0, 'yellow'), true);
  assert.deepEqual(selection.picks, ['yellow', 'green']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shuffleHeroes } from '../src/random.ts';

test('hero assignments vary by seed while preserving seats and Paris', () => {
  const hostHeroes = new Set();
  for (let seed = 0; seed < 32; seed++) {
    const seats = ['yellow', 'red', 'green', 'blue'].map((color, index) => ({color, name: `Player ${index}`, token: `token-${index}`}));
    shuffleHeroes({shuffleState: {seed: String(seed), counter: 0}}, seats);
    hostHeroes.add(seats[0].color);
    assert.deepEqual(new Set(seats.map(seat => seat.color)), new Set(['yellow', 'red', 'green', 'blue']));
    assert.deepEqual(seats.map(seat => seat.token), ['token-0', 'token-1', 'token-2', 'token-3']);
  }
  assert.deepEqual(hostHeroes, new Set(['yellow', 'red', 'green', 'blue']));
});

test('two-player games use Paris and Menelaos with either seat assignment', () => {
  const hostHeroes = new Set();
  for (let seed = 0; seed < 32; seed++) {
    const seats = [{color: 'yellow', name: 'Host', token: 'host'}, {color: 'red', name: 'Guest', token: 'guest'}];
    shuffleHeroes({shuffleState: {seed: String(seed), counter: 0}}, seats);
    assert.deepEqual(new Set(seats.map(seat => seat.color)), new Set(['yellow', 'green']));
    hostHeroes.add(seats[0].color);
  }
  assert.deepEqual(hostHeroes, new Set(['yellow', 'green']));
});

test('three-player games always include Paris and can omit any other hero', () => {
  const omitted = new Set();
  for (let seed = 0; seed < 128; seed++) {
    const seats = ['blue', 'red', 'green'].map((color, index) => ({color, name: `Player ${index}`, token: `token-${index}`}));
    shuffleHeroes({shuffleState: {seed: String(seed), counter: 0}}, seats);
    assert.equal(new Set(seats.map(seat => seat.color)).size, 3);
    omitted.add(['blue', 'red', 'green', 'yellow'].find(color => !seats.some(seat => seat.color === color)));
  }
  assert.deepEqual(omitted, new Set(['blue', 'red', 'green']));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shuffle } from '../src/random.ts';

test('seeded shuffles preserve items and resume from saved state', () => {
  const room = () => ({shuffleState: {seed: 'game seed', counter: 0}});
  const cards = Array.from({length: 30}, (_, i) => i);
  const first = room(), second = room();
  const order = shuffle(first, [...cards]);
  assert.notDeepEqual(order, cards);
  assert.deepEqual([...order].sort((a, b) => a - b), cards);
  assert.deepEqual(shuffle(second, [...cards]), order);
  const restored = JSON.parse(JSON.stringify(first));
  assert.deepEqual(shuffle(first, [...cards]), shuffle(restored, [...cards]));
  assert.notDeepEqual(shuffle({shuffleState: {seed: 'another seed', counter: 0}}, [...cards]), order);
});

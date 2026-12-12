import { test } from 'node:test';
import assert from 'node:assert/strict';
import { growMaze, mazeCols, mazeRows } from '../src/maze-cue.ts';

const seeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test('the cue maze is a spanning tree over the wrapping tile', () => {
  const total = mazeCols * mazeRows, edges = growMaze(7, seeded(3));
  assert.equal(edges.length, total - 1);
  const parent = Array.from({length: total}, (_, i) => i), find = x => parent[x] === x ? x : (parent[x] = find(parent[x]));
  for (const {a, b} of edges) { assert.notEqual(find(a), find(b), 'no cycles'); parent[find(a)] = find(b); }
});

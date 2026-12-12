import test from 'node:test';
import assert from 'node:assert/strict';
import grid from '../src/board-grid.json' with { type: 'json' };
import { seaRegions, seaNodeData, seaDataForNode } from '../src/sea-data.ts';
import { seaAt, seaIntersectsCircle } from '../src/sea-geometry.ts';

test('sea metadata covers the existing lattice and preserves uncertain classifications', () => {
  assert.equal(seaRegions.length, 5);
  const regions = new Set(seaRegions.map(region => region.id));
  assert.equal(Object.keys(seaNodeData).length, grid.nodes.length);
  for (const node of grid.nodes) {
    const data = seaDataForNode(node.id);
    assert.ok(data);
    assert.ok(data.sea === null || regions.has(data.sea));
    assert.ok([null, 'light', 'medium', 'dark'].includes(data.shade));
  }
  assert.equal(seaDataForNode('not-a-node'), null);
  assert.ok(Object.values(seaNodeData).some(data => data.shade === null));
});

test('the sea boundary northeast of Cyprus follows the printed diagonal', () => {
  const point = (x, y) => ({ x: x / 1829, y: y / 1225 });
  assert.equal(seaAt(point(1530, 200)), 'issikon-pelagos');
  assert.equal(seaAt(point(1550, 240)), 'pelagos-tyron');
  assert.equal(seaAt(point(1645, 115)), 'issikon-pelagos');
  assert.equal(seaAt(point(1645, 150)), 'pelagos-tyron');
  assert.equal(seaIntersectsCircle(point(1550, 240), 'issikon-pelagos'), false);
  assert.equal(seaIntersectsCircle(point(1550, 205), 'issikon-pelagos'), true);
});

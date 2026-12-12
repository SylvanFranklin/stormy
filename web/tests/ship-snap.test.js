import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardSize, snapSites, startSites, wreckSites } from '../src/board-sites.ts';
import { gridNodes } from '../src/voyage.ts';
import { nearestShipSite } from '../src/ship-snap.ts';

const normalized = ({x,y}) => ({x:x/boardSize.width,y:y/boardSize.height});
test('admin ship placement snaps to palace, sailing, shipwreck, and departure locations', () => {
  for (const site of [snapSites[0], gridNodes.find(node => !node.palace), ...Object.values(wreckSites), ...startSites]) {
    assert.deepEqual(nearestShipSite(normalized(site)), normalized(site));
  }
  const wreck = Object.values(wreckSites)[0];
  assert.deepEqual(nearestShipSite(normalized({x:wreck.x+3,y:wreck.y+3})), normalized(wreck));
});

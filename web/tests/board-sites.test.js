import { test } from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/board-sites.json' with { type: 'json' };
import { nearestSite, normalized, occupies, pixelDistance, snapSites, stormSites } from '../src/board-sites.ts';

test('the occupancy shortcut keeps the circular one-pixel tolerance', () => {
  for (const site of snapSites) for (const dx of [0,.6,.8,1,4]) for (const dy of [-1,-.8,-.4,0,.9,5]) {
    const pos=normalized({x:site.x+dx,y:site.y+dy});
    assert.equal(occupies(pos,site),pixelDistance(pos,site)<1);
  }
});

test('gift snap targets include palaces and oracles, with separate storm sites', () => {
  const key = site => `${site.x},${site.y}`;
  const palace = new Set(data.layers.palace.map(key));
  assert.ok(data.layers.oracle.every(site => palace.has(key(site))));
  assert.equal(new Set(snapSites.map(key)).size, palace.size);
  assert.equal(stormSites.length, data.layers.storm.length);
  assert.ok(stormSites.every(site => !new Set(snapSites.map(key)).has(key(site))));
  for (const site of snapSites) {
    const result = nearestSite({x: site.x / data.width, y: site.y / data.height});
    assert.deepEqual(result, {x: site.x / data.width, y: site.y / data.height});
  }
});

test('nearest site measures distances in board pixels rather than normalized coordinates', () => {
  const p = { x: 1400 / data.width, y: 175 / data.height };
  const result = nearestSite(p);
  assert.deepEqual(result, {x: 1453 / data.width, y: 125 / data.height});
});

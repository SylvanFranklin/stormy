import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateHospitalityPaths } from '../src/card-migration.ts';
import catalog from '../cards.json' with { type: 'json' };

test('saved hospitality decks and active encounter use current card paths', () => {
  const old = '/cards/hospitality/017-master-archer.webp';
  const current = '/cards/hospitality/004-master-archer.webp';
  const room = { decks: { hospitality: { draw: ['/cards/hospitality/003-chief-herald.webp'], discard: [old] } }, game: { encounter: { path: old } } };
  migrateHospitalityPaths(room);
  assert.equal(room.game.encounter.path, current);
  assert.equal(room.decks.hospitality.discard[0], current);
  assert.ok(room.decks.hospitality.draw.every(path => catalog.hospitality.includes(path)));
  const once = structuredClone(room);
  migrateHospitalityPaths(room);
  assert.deepEqual(room, once);
});

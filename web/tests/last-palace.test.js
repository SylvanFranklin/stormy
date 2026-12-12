import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridNodes, normalizedNode, reachableFor } from '../src/voyage.ts';
import { palaces } from '../src/palaces.ts';

test('a hero cannot sail back to the palace of their last arrival until they arrive at another', () => {
  // A sea circle from which some palace is reachable.
  for (const node of gridNodes) {
    const state = {pieces: {blue: normalizedNode(node)}, voyages: {blue: 'summer-10'}, game: {turn: 5, players: {blue: {}}}};
    const palace = palaces.find(p => reachableFor(state, 'blue').some(n => n.id === p.node));
    if (!palace) continue;
    state.game.players.blue.lastPalace = palace.id;
    assert.ok(!reachableFor(state, 'blue').some(n => n.id === palace.node));
    state.game.players.blue.lastPalace = 'elsewhere';
    assert.ok(reachableFor(state, 'blue').some(n => n.id === palace.node));
    return;
  }
  assert.fail('no palace reachable from any circle');
});

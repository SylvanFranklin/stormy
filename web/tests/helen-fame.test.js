import test from 'node:test';
import assert from 'node:assert/strict';
import { playerFame, publicFame, HELEN_FAME } from '../src/fame.ts';

const room = (players, helens = []) => ({ game: { players, helens, sackedPalaces: {} } });
const empty = { cargo: [] };

test('the real Helen aboard adds 150 fame; a phantom adds none', () => {
  const state = room({ red: empty, blue: empty }, [{ id: 'a', identity: 'helen', owner: 'red' }, { id: 'b', identity: 'illusion', owner: 'blue' }]);
  assert.equal(playerFame(state, 'red'), HELEN_FAME);
  assert.equal(playerFame(state, 'red', false), 0);
  assert.equal(playerFame(state, 'blue'), 0);
});

test('a view value hides or shows Helen fame', () => {
  const state = room({ red: { ...empty, helenFame: 0 } }, [{ id: 'a', identity: 'helen', owner: 'red' }]);
  assert.equal(playerFame(state, 'red'), 0);
});

test('leaving the board keeps doubled fame, Helen included', () => {
  const state = room({ red: { ...empty, exitFame: 40, exitHelenFame: 2 * HELEN_FAME } });
  assert.equal(publicFame(state, 'red'), 40);
  assert.equal(playerFame(state, 'red'), 340);
  assert.equal(playerFame(state, 'red', false), 40);
});

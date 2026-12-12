import test from 'node:test';
import assert from 'node:assert/strict';
import { beliefs, helenActions, helenMemory, helenTargets, observeHelens } from '../src/bot-helen.ts';

// A small room: tokens at three palaces and one aboard red. Identities are hidden from the bot
// unless it is shown them.
function room(overrides = {}) {
  return {
    game: {
      phase: 'voyage', activePlayer: 'red', turn: 3, players: { red: { cargo: [] }, blue: { cargo: [] } },
      helens: [
        { id: 'h-a', identity: 'illusion', palaceId: 'awarna' },
        { id: 'h-b', identity: 'helen', palaceId: 'byblos' },
        { id: 'h-c', identity: 'illusion', palaceId: 'kition' },
        { id: 'h-s', identity: 'illusion', owner: 'red' },
      ],
      ...overrides,
    },
  };
}
const seat = () => ({ color: 'red', name: 'Bot', token: 't', bot: true });

test('level 0 adds no actions, no targets and no memory', () => {
  const r = room({ phase: 'hospitality', encounterStep: 'helen', helenMode: 'compare', palaceId: 'byblos' }), s = seat();
  assert.deepEqual(helenActions(r, 'red', 0, s), []);
  assert.deepEqual(helenTargets(r, 'red', 0, s), []);
  observeHelens(r, s, 'red', { type: 'look-at-helen', tokenId: 'h-a' }, 0);
  assert.equal(s.botMemory, undefined);
});

test('a look remembers only the token the seat was shown, and later looks skip it', () => {
  const r = room({ helenLook: { source: 'oracle', tokenId: null, remaining: 1, viewed: [] } }), s = seat();
  assert.deepEqual(helenActions(r, 'red', 1, s).map(a => a.tokenId), ['h-a', 'h-b', 'h-c']);
  r.game.helenLook.tokenId = 'h-a';
  observeHelens(r, s, 'red', { type: 'look-at-helen', tokenId: 'h-a' }, 1);
  assert.deepEqual(helenMemory(s).tokens, { 'h-a': { identity: 'illusion', at: 'awarna' } });
  // A second look offer starts with the tokens it does not know.
  r.game.helenLook = { source: 'oracle', tokenId: null, remaining: 1, viewed: [] };
  assert.deepEqual(helenActions(r, 'red', 1, s).map(a => a.tokenId), ['h-b', 'h-c']);
  // Another seat's look teaches nothing.
  observeHelens(r, s, 'blue', { type: 'look-at-helen', tokenId: 'h-b' }, 2);
  assert.equal(helenMemory(s).tokens['h-b'], undefined);
});

test('at a compare the bot redeems a phantom, then swaps for the real Helen, and stops', () => {
  const r = room({ phase: 'hospitality', encounterStep: 'helen', helenMode: 'compare', palaceId: 'byblos' }), s = seat();
  assert.deepEqual(helenActions(r, 'red', 1, s), [{ type: 'redeem-phantom', tokenId: 'h-s' }, { type: 'swap-helens' }]);
  // The server removes the redeemed ship phantom; the swap takes the real Helen aboard.
  r.game.helens = r.game.helens.filter(t => t.id !== 'h-s'); r.game.helenRedeemed = true;
  assert.deepEqual(helenActions(r, 'red', 1, s), [{ type: 'swap-helens' }]);
  const real = r.game.helens.find(t => t.id === 'h-b'); real.owner = 'red'; real.palaceId = null;
  assert.deepEqual(helenActions(r, 'red', 1, s), []);
});

test('with the real Helen aboard the bot redeems the palace phantom and keeps her', () => {
  const r = room({ phase: 'hospitality', encounterStep: 'helen', helenMode: 'compare', palaceId: 'awarna' }), s = seat();
  r.game.helens.find(t => t.id === 'h-s').identity = 'helen'; r.game.helens.find(t => t.id === 'h-b').identity = 'illusion';
  assert.deepEqual(helenActions(r, 'red', 1, s), [{ type: 'redeem-phantom', tokenId: 'h-a' }]);
});

test('level 2 follows a token another seat moved; level 1 does not', () => {
  const r = room(), one = seat(), two = seat();
  for (const [s, level] of [[one, 1], [two, 2]]) {
    observeHelens(r, s, 'red', { type: 'next-turn' }, level);
    r.game.helenLook = { source: 'oracle', tokenId: 'h-b', remaining: 1 };
    observeHelens(r, s, 'red', { type: 'look-at-helen', tokenId: 'h-b' }, level);
    r.game.helenLook = null;
  }
  // Blue swaps: the real Helen goes aboard blue and blue's token is left at Byblos.
  const real = r.game.helens.find(t => t.id === 'h-b'); real.owner = 'blue'; real.palaceId = null;
  r.game.helens.push({ id: 'h-x', identity: 'illusion', palaceId: 'byblos' });
  observeHelens(r, one, 'blue', { type: 'swap-helens' }, 1);
  observeHelens(r, two, 'blue', { type: 'swap-helens' }, 2);
  assert.equal(beliefs(r.game, helenMemory(one), 1).get('h-x'), 'helen');
  assert.equal(beliefs(r.game, helenMemory(two), 2).get('h-x'), 'illusion');
  assert.equal(beliefs(r.game, helenMemory(two), 2).get('h-b'), 'helen');
  assert.equal(helenTargets(r, 'red', 1, one)[0], 'byblos');
});

test('level 2 learns from redeemed phantoms and deduces the real Helen', () => {
  const r = room(), s = seat();
  observeHelens(r, s, 'blue', { type: 'next-turn' }, 2);
  r.game.helens = r.game.helens.filter(t => t.id !== 'h-a');
  observeHelens(r, s, 'blue', { type: 'redeem-phantom', tokenId: 'h-a' }, 2);
  assert.equal(helenMemory(s).tokens['h-a'].identity, 'illusion');
  // Own compare showed the ship token; a look showed Kition. Byblos is the only unknown left.
  helenMemory(s).tokens['h-s'] = { identity: 'illusion', at: 'ship:red' };
  helenMemory(s).tokens['h-c'] = { identity: 'illusion', at: 'kition' };
  assert.equal(beliefs(r.game, helenMemory(s), 2).get('h-b'), 'helen');
  assert.deepEqual(helenTargets(r, 'red', 2, s), ['byblos', 'kition']);
  // A token that left another way may have been Helen, so the bot stops deducing.
  r.game.helens = r.game.helens.filter(t => t.id !== 'h-c');
  observeHelens(r, s, 'blue', { type: 'finish-helen-look' }, 2);
  assert.equal(helenMemory(s).lostUnknown, undefined);
  r.game.helens.push({ id: 'h-z', identity: 'helen', palaceId: 'thebes' });
  r.game.helens.find(t => t.id === 'h-b').identity = 'illusion';
  observeHelens(r, s, 'blue', { type: 'next-turn' }, 2);
  r.game.helens = r.game.helens.filter(t => t.id !== 'h-z');
  observeHelens(r, s, 'blue', { type: 'finish-helen-look' }, 2);
  assert.equal(helenMemory(s).lostUnknown, true);
  assert.equal(beliefs(r.game, helenMemory(s), 2).get('h-b'), undefined);
});

test('level 2 makes the escaping Helen leave the leading rival\'s ship; lower levels pick none', () => {
  const r = room({ phase: 'helen-year', helenWilling: false, helenLook: { source: 'escape', player: 'red', tokenId: null } });
  r.game.helens.push({ id: 'h-blue', identity: 'illusion', owner: 'blue' });
  assert.deepEqual(helenActions(r, 'red', 2, seat()), [{ type: 'select-escape-helen', tokenId: 'h-blue' }]);
  assert.deepEqual(helenActions(r, 'red', 1, seat()), []);
  r.game.helenLook.tokenId = 'h-blue';
  assert.deepEqual(helenActions(r, 'red', 2, seat()), []);
});

test('a free Fugitive Diviner look is taken only while a palace Helen is unknown', () => {
  const r = room({ phase: 'hospitality', encounterStep: 'oracle', palaceId: 'awarna' }), s = seat();
  assert.deepEqual(helenActions(r, 'red', 1, s), [{ type: 'use-fugitive-diviner' }]);
  for (const id of ['h-a', 'h-b', 'h-c']) helenMemory(s).tokens[id] = { identity: 'illusion', at: r.game.helens.find(t => t.id === id).palaceId };
  assert.deepEqual(helenActions(r, 'red', 1, s), []);
});

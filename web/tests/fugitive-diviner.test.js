import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useFugitiveDiviner, lookAtHelen, finishHelenLook, chooseOracle } from '../src/turn-game.ts';

function room() {
  return { game: { turn: 2, phase: 'hospitality', encounterStep: 'oracle', activePlayer: 'blue', players: { blue: { cargo: [{kind:'expert', name:'Fugitive Diviner', slot:'gift-1'}], themeHand: [] } }, helens: [{id:'a',identity:'helen',palaceId:'paphos'}, {id:'b',identity:'princess',palaceId:'tyre'}, {id:'c',identity:'helen',owner:'blue'}] }, decks: {theme:{draw:['card'],discard:[]}} };
}

test('Fugitive Diviner grants one optional free private palace Helen look per turn', () => {
  const r=room(), player=r.game.players.blue;
  assert.equal(useFugitiveDiviner(r),true);
  assert.equal(finishHelenLook(r),true); // Cancelling does not consume the ability.
  assert.equal(useFugitiveDiviner(r),true);
  assert.equal(lookAtHelen(r,'c'),null);
  assert.deepEqual(lookAtHelen(r,'a'),{tokenId:'a',identity:'helen'});
  assert.equal(lookAtHelen(r,'b'),null);
  assert.equal(finishHelenLook(r),true);
  assert.equal(r.game.encounterStep,'oracle');
  assert.equal(player.cargo.length,1);
  assert.equal(useFugitiveDiviner(r),false);
  assert.equal(chooseOracle(r,'theme',[]),false); // Paid oracle choices remain separate.
  r.game.turn++;
  assert.equal(useFugitiveDiviner(r),true);
});

test('Fugitive Diviner must be loaded, at the oracle, and have a palace Helen available', () => {
  const r=room();
  r.game.players.blue.cargo[0].slot=null; assert.equal(useFugitiveDiviner(r),false);
  r.game.players.blue.cargo[0].slot='gift-1'; r.game.encounterStep='hosting'; assert.equal(useFugitiveDiviner(r),false);
  r.game.encounterStep='oracle'; r.game.helens=[]; assert.equal(useFugitiveDiviner(r),false);
});

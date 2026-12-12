import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDrawnCards } from '../src/card-draws.ts';

const snapshot=(phase, voyageHand=[], themeHand=[], turn=1) => ({game:{phase,turn,activePlayer:'blue',players:{blue:{voyageHand,themeHand}}}});

test('initial state and unchanged or reordered hands do not count as draws', () => {
  const state=snapshot('voyage',['a','b'],['t']);
  assert.deepEqual(findDrawnCards({},state,'blue'),[]);
  assert.deepEqual(findDrawnCards(state,snapshot('voyage',['b','a'],['t']),'blue'),[]);
});

test('deck draws and phase deals identify cards added to the hand', () => {
  const previous=snapshot('voyage',['a'],['t']);
  assert.deepEqual(findDrawnCards(previous,snapshot('voyage',['a','b'],['t','u']),'blue'),[{kind:'voyage',card:'b'},{kind:'theme',card:'u'}]);
  assert.deepEqual(findDrawnCards(snapshot('end',['a'],['t']),snapshot('voyage',['a','b'],['t'],2),'blue'),[{kind:'voyage',card:'a'},{kind:'voyage',card:'b'}]);
});

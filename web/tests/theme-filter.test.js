import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterImplementedThemes, setExcludeImplementedThemes } from '../src/theme-filter.ts';
import {  } from '../src/hospitality-implementation.ts';

test('testing filter removes fully implemented cards and restores every copy', () => {
  const implemented='/cards/theme/001-bird-omen.webp';
  const partial='/cards/theme/001-unfinished-card.webp';
  const unfinished='/cards/theme/029-ithaca.webp';
  const room={decks:{theme:{draw:[implemented,partial,unfinished],discard:[partial]}},game:{players:{blue:{themeHand:[implemented,partial,unfinished]}}}};
  setExcludeImplementedThemes(room,true);
  assert.deepEqual(room.decks.theme.draw,[partial,unfinished]);
  assert.deepEqual(room.decks.theme.discard,[partial]);
  assert.deepEqual(room.game.players.blue.themeHand,[partial,unfinished]);
  assert.equal(room.excludedThemeCards.length,2);
  room.decks.theme.discard.push(partial);
  filterImplementedThemes(room);
  assert.equal(room.excludedThemeCards.length,2);
  setExcludeImplementedThemes(room,false);
  assert.equal(room.decks.theme.draw.filter(card=>card===implemented).length,2);
  assert.equal(room.decks.theme.draw.filter(card=>card===partial).length,1);
  assert.deepEqual(room.game.players.blue.themeHand,[partial,unfinished]);
  assert.deepEqual(room.excludedThemeCards,[]);
});

test('one switch excludes completed hospitality and expert tokens and restores them', () => {
  const complete='/cards/hospitality/008-ambush.webp', partial='/cards/hospitality/999-unfinished.webp';
  const healer={kind:'expert',name:'Expert Healer',front:'/experts/expert-healer.webp'};
  const archer={kind:'expert',name:'Unfinished Expert',front:'/experts/unfinished-expert.webp'};
  const room={decks:{theme:{draw:[],discard:[]},hospitality:{draw:[complete,partial],discard:[complete],held:[complete]},experts:{draw:[healer,archer],discard:[]}},game:{players:{}}};
  setExcludeImplementedThemes(room,true);
  assert.deepEqual(room.decks.hospitality.draw,[partial]);
  assert.deepEqual(room.decks.hospitality.held,[complete]);
  assert.deepEqual(room.decks.experts.draw,[archer]);
  room.decks.experts.discard.push(healer);
  filterImplementedThemes(room);
  assert.equal(room.excludedExpertTokens.length,2);
  setExcludeImplementedThemes(room,false);
  assert.equal(room.decks.hospitality.draw.filter(x=>x===complete).length,2);
  assert.equal(room.decks.experts.draw.filter(x=>x===healer).length,2);
});

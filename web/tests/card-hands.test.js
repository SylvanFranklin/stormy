import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminDrawHand, adminDrawHospitality, reorderHand } from '../src/turn-game.ts';
import hospitality from '../src/hospitality-data.json' with {type:'json'};

function room() {
  const hospitalityCard=Object.keys(hospitality)[0];
  return {pieces:{blue:{x:.5,y:.5}}, voyages:{}, voyageInPlay:{}, game:{activePlayer:'blue',season:'winter',phase:'upkeep',players:{blue:{themeHand:['a','b'],voyageHand:[]}}}, decks:{theme:{draw:['c'],discard:[]},'voyage-winter':{draw:['/cards/voyage/001-winter-01.webp'],discard:[]},hospitality:{draw:[hospitalityCard],discard:[]}}};
}

test('hands draw and reorder without mixing decks', () => {
  const state=room(), player=state.game.players.blue;
  assert.equal(adminDrawHand(state,'theme'),true);
  assert.equal(adminDrawHand(state,'voyage'),false);
  state.game.phase='voyage';
  assert.equal(adminDrawHand(state,'voyage'),true);
  assert.equal(reorderHand(state,'theme',2,0),true);
  assert.deepEqual(player.themeHand,['c','a','b']);
  assert.equal(reorderHand(state,'theme',0,5),false);
  assert.equal(adminDrawHand(state,'hospitality'),false);
});

test('hospitality shortcut starts a normal encounter at a palace', () => {
  const state=room();
  assert.equal(adminDrawHospitality(state),true);
  assert.equal(state.game.phase,'hospitality');
  assert.equal(state.game.palaceChoice,'hospitality');
  assert.equal(state.game.encounter.path,state.decks.hospitality.discard[0]);
  assert.ok(state.game.encounter.palace);
});

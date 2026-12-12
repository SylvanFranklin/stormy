import { test } from 'node:test';
import assert from 'node:assert/strict';
import { palaceWaitingVoyagers, playerArriving } from '../src/game-state.ts';

test('arrival follows the selected player across voyage and encounter states', () => {
  const player = { voyageThemePending: true, voyageDone: true, encounterPalace: 'ugarit' };
  const game = { phase: 'voyage', roundPhase: 'voyage', players: { blue: player } };
  assert.equal(playerArriving(game, 'blue'), false);
  assert.equal(playerArriving({ ...game, stormGroup: {} }, 'blue'), false);
  assert.equal(playerArriving({ ...game, phase: 'end', roundPhase: 'encounter' }, 'blue'), true);
  assert.equal(playerArriving({ ...game, roundPhase: 'encounter', players: {blue:{voyageThemePending:true}} }, 'blue'), true);
  assert.equal(playerArriving({ ...game, phase: 'helen-year' }, 'blue'), false);
  assert.equal(playerArriving({ phase: 'hospitality', encounterStep: 'arrival', activePlayer: 'blue' }, 'blue'), true);
  assert.equal(playerArriving({ phase: 'hospitality', encounterStep: 'hosting', activePlayer: 'blue' }, 'blue'), false);
});

test('a palace arrival waits for every unfinished voyage', () => {
  const game={roundPhase:'voyage',playerOrder:['blue','red','green','yellow'],players:{blue:{fairWind:true,voyageDone:true,encounterPalace:'ugarit'},red:{voyageDone:false},green:{voyageDone:true},yellow:{shipwrecked:true}}};
  assert.deepEqual(palaceWaitingVoyagers(game,'blue'),['red']);
  delete game.players.blue.fairWind;
  assert.deepEqual(palaceWaitingVoyagers(game,'blue'),['red']);
  game.players.green.voyageDone=false;
  assert.deepEqual(palaceWaitingVoyagers(game,'blue'),['red','green']);
  assert.deepEqual(palaceWaitingVoyagers({...game,roundPhase:'encounter'},'blue'),[]);
  assert.deepEqual(palaceWaitingVoyagers(game,'red'),[]);
});

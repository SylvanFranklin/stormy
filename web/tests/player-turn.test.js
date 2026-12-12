import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerHasTurn, trackerActivePlayer, upkeepCanAct, upkeepEntry } from '../src/game-state.ts';

test('allies generate gifts together, then trade in turn order', () => {
  const game={phase:'upkeep',activePlayer:'blue',playerOrder:['blue','red'],players:{blue:{},red:{}},alliances:{first:['red'],second:['blue']},upkeep:{stage:'generate',ready:[],cursors:{},palaces:[{palaceId:'first',giftIds:['gift']},{palaceId:'second',giftIds:[]}]}};
  assert.equal(trackerActivePlayer(game),'blue');
  assert.equal(playerHasTurn(game,'red'),true); assert.equal(playerHasTurn(game,'blue'),true);
  assert.equal(upkeepEntry(game,'red').palaceId,'first'); assert.equal(upkeepEntry(game,'blue').palaceId,'second');
  game.upkeep.ready=['blue'];
  assert.equal(trackerActivePlayer(game),'red'); assert.equal(playerHasTurn(game,'blue'),false);
  Object.assign(game.upkeep,{stage:'trade',traders:['blue','red'],trader:0});
  assert.equal(trackerActivePlayer(game),'blue'); assert.equal(playerHasTurn(game,'red'),false);
  game.upkeep.offer={from:'blue',to:'red'};
  assert.equal(trackerActivePlayer(game),'red'); assert.equal(playerHasTurn(game,'red'),true); assert.equal(upkeepCanAct(game,'blue'),false);
  game.upkeep.offer=null; game.upkeep.trader=1;
  assert.equal(trackerActivePlayer(game),'red');
  game.phase='voyage';
  assert.equal(trackerActivePlayer(game),'blue');
});

test('turn indicator tracks individual, shared, and response turns', () => {
  const game={phase:'voyage',voyageStage:'select',activePlayer:'blue',players:{blue:{},red:{}},voyageCommitted:{}};
  assert.equal(playerHasTurn(game,'red'),true);
  game.voyageCommitted.red='card';
  assert.equal(playerHasTurn(game,'red'),false);
  assert.equal(playerHasTurn(game,'blue'),true);
  game.voyageStage='resolve';
  assert.equal(playerHasTurn(game,'red'),false);
  game.stormResponse={players:['red'],passed:[]};
  assert.equal(playerHasTurn(game,'blue'),false);
  assert.equal(playerHasTurn(game,'red'),true);
  game.stormResponse.passed.push('red');
  assert.equal(playerHasTurn(game,'red'),false);
  delete game.stormResponse;
  game.phase='helen-year';
  assert.equal(playerHasTurn(game,'red'),true);
  game.helenYearReady=['red'];
  assert.equal(playerHasTurn(game,'red'),false);
  assert.equal(playerHasTurn(game,'blue'),true);
});

test('turn indicator follows storm preparation and pauses during movement', () => {
  const game={phase:'voyage',activePlayer:'blue',players:{blue:{},red:{}},stormGroup:{stage:'preparing',players:{blue:{stage:'waiting'},red:{stage:'roll'}}}};
  assert.equal(playerHasTurn(game,'blue'),false);
  assert.equal(playerHasTurn(game,'red'),true);
  game.stormGroup.stage='sweeping';
  assert.equal(playerHasTurn(game,'red'),false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playInsideInformation, takeInsideInformation } from '../src/theme-cards.ts';

test('Inside Information reveals a chosen hand, transfers a selected theme card and replaces it', () => {
  const card='/cards/theme/045-inside-information.webp';
  const room={game:{phase:'hospitality',encounterStep:'oracle',activePlayer:'blue',players:{blue:{themeHand:[card],voyageHand:[]},red:{themeHand:['one','two'],voyageHand:['voyage']}},helens:[]},decks:{theme:{draw:['replacement'],discard:[]}}};
  assert.equal(playInsideInformation(room,'blue',card,'blue'),false);
  assert.equal(playInsideInformation(room,'blue',card,'red'),true);
  assert.equal(takeInsideInformation(room,'red',0),false);
  assert.equal(takeInsideInformation(room,'blue',2),false);
  assert.equal(takeInsideInformation(room,'blue',1),true);
  assert.deepEqual(room.game.players.blue.themeHand,['two']);
  assert.deepEqual(room.game.players.red.themeHand,['one','replacement']);
  assert.deepEqual(room.decks.theme.discard,[card]);
  assert.equal(room.game.insideInformation,undefined);
});

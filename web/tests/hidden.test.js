import { test } from 'node:test';
import assert from 'node:assert/strict';
import { palaces, isClosedTo } from '../src/palaces.ts';
import { playThemeCard } from '../src/theme-cards.ts';
import { themeScheduleAvailable } from '../src/theme-implementation.ts';

const card='/cards/theme/030-hidden.webp';
function room() {
  return {pieces:{blue:{x:0,y:0}},decks:{theme:{draw:[],discard:[]}},game:{phase:'voyage',voyageStage:'inter-voyage',preVoyage:true,themeSchedule:'voyage',activePlayer:'blue',players:{blue:{themeHand:[card]}}}};
}
test('Hidden selects any palace in a voyage card window even when the hero is at sea', () => {
  const r=room(), palace=palaces.at(-1);
  assert.equal(themeScheduleAvailable(card,r.game,{[card]:['voyage']}),true);
  assert.equal(playThemeCard(r,'blue',card,palace.id),true);
  assert.deepEqual(r.game.hiddenPalaces[palace.id],['blue']);
  assert.equal(isClosedTo(r.game,palace.id,'red'),true);
  assert.equal(isClosedTo(r.game,palace.id,'blue'),false);
  assert.deepEqual(r.decks.theme.discard,[card]);
});
test('Hidden is played before week 1 or between weeks, and rejects invalid targets, other players and other stages', () => {
  const r=room();
  assert.equal(playThemeCard(r,'blue',card,'invalid'),false);
  assert.equal(playThemeCard(r,'red',card,palaces[0].id),false);
  r.game.voyageStage='select'; r.game.themeSchedule=null;
  assert.equal(themeScheduleAvailable(card,r.game,{[card]:['voyage']}),false);
  assert.equal(playThemeCard(r,'blue',card,palaces[0].id),false);
  assert.deepEqual(r.game.players.blue.themeHand,[card]);
  // Between weeks is the same window as before week 1.
  r.game.voyageStage='inter-voyage'; r.game.themeSchedule='voyage'; delete r.game.preVoyage;
  assert.equal(themeScheduleAvailable(card,r.game,{[card]:['voyage']}),true);
  assert.equal(playThemeCard(r,'blue',card,palaces[0].id),true);
});
test('multiple Hidden cards on the same palace restrict every other hero', () => {
  const r=room(), id=palaces[0].id;
  r.game.hiddenPalaces={[id]:['red']};
  assert.equal(playThemeCard(r,'blue',card,id),true);
  assert.deepEqual(r.game.hiddenPalaces[id],['red','blue']);
  assert.equal(isClosedTo(r.game,id,'blue'),true);
  assert.equal(isClosedTo(r.game,id,'red'),true);
});

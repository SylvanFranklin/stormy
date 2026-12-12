import test from 'node:test';
import assert from 'node:assert/strict';
import schedules from '../src/theme-schedules.json' with { type: 'json' };
import { fairWindDisplay, themeScheduleAvailable } from '../src/theme-implementation.ts';
import { interactionState } from '../src/interaction-state.ts';

const doldrums = '/cards/theme/019-doldrums.webp';
const hidden = '/cards/theme/030-hidden.webp';
const fairWind = '/cards/theme/022-fair-wind-and-smooth-seas.webp';
const dioskouroi = '/cards/theme/024-dioskouroi.webp';
const shiftingWind = '/cards/theme/020-shifting-wind.webp';
const game = {phase:'voyage', voyageStage:'inter-voyage', preVoyage:true, themeSchedule:'voyage', activePlayer:'blue', players:{blue:{},red:{}}};

test('the window before week 1 offers every Voyage card, like the windows between weeks', () => {
  for (const window of [game, {...game, preVoyage:undefined, players:{blue:{voyageHand:['a']},red:{}}}]) {
    for (const card of [doldrums, hidden, fairWind, dioskouroi, shiftingWind]) assert.equal(themeScheduleAvailable(card, window, schedules), true, card);
  }
  assert.equal(themeScheduleAvailable(doldrums, {...game, doldrums:true}, schedules), false);
  assert.equal(themeScheduleAvailable(fairWind, {...game, players:{blue:{fairWind:true}}}, schedules), false);
  // Between weeks, Fair Wind needs a voyage still to sail.
  assert.equal(themeScheduleAvailable(fairWind, {...game, preVoyage:undefined, players:{blue:{voyageDone:true,voyageHand:['a']}}}, schedules), false);
  assert.equal(themeScheduleAvailable(fairWind, {...game, preVoyage:undefined, players:{blue:{voyageHand:[]}}}, schedules), false);
  assert.equal(themeScheduleAvailable(hidden, {...game, voyageStage:'select', themeSchedule:null}, schedules), false);
});

test('the window before week 1 uses the ordinary voyage interaction states', () => {
  const room = {game, lobby:{seats:[]}};
  assert.notEqual(interactionState(room, 'blue', null, null), 'pre-voyage');
  assert.equal(interactionState(room, 'red', null, null), 'waiting');
});

test('Fair Wind is shown to other players while its hero sails', () => {
  const played='/cards/theme/023-fair-wind-and-smooth-seas.webp';
  const current={phase:'voyage',voyageStage:'fair-wind',activePlayer:'blue',players:{blue:{fairWind:true,fairWindCard:played},red:{}}};
  assert.deepEqual(fairWindDisplay(current,'red'),{player:'blue',path:played});
  assert.equal(fairWindDisplay(current,'blue'),null);
  assert.equal(fairWindDisplay({...current,voyageStage:'select'},'red'),null);
  assert.deepEqual(fairWindDisplay({...current,voyageStage:'inter-voyage'},'red'),{player:'blue',path:played});
  assert.equal(fairWindDisplay({...current,players:{blue:{},red:{}}},'red'),null);
});

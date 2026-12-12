import test from 'node:test';
import assert from 'node:assert/strict';
import { voyageIndicator } from '../src/voyage-indicator.ts';

test('voyage indicator follows the shared voyage card windows', () => {
  assert.equal(voyageIndicator({phase:'paris'}), 'paris-setup');
  assert.equal(voyageIndicator({phase:'paris', initialParisStorm:true, stormEncounter:{stage:'arrival'}}), 'storm-resolution');
  assert.equal(voyageIndicator({phase:'voyage', voyageStage:'inter-voyage', preVoyage:true, voyagePlay:1, themeSchedule:'voyage'}), 'pre-voyage');
  assert.equal(voyageIndicator({phase:'voyage', voyageStage:'select', voyagePlay:1, themeSchedule:'voyage'}), null);
  assert.equal(voyageIndicator({phase:'voyage', voyageStage:'inter-voyage', voyagePlay:2, themeSchedule:'voyage'}), 'inter-voyage');
  assert.equal(voyageIndicator({phase:'end', roundPhase:'voyage', themeSchedule:'voyage'}), null);
  assert.equal(voyageIndicator({phase:'voyage', themeSchedule:'storm-resolution'}), 'storm-resolution');
  assert.equal(voyageIndicator({phase:'voyage', voyageStage:'inter-voyage', stormGroup:{stage:'sweeping'}}), 'storm-resolution');
  assert.equal(voyageIndicator({phase:'end', roundPhase:'voyage', stormEncounter:{stage:'shipwreck'}}), 'storm-resolution');
  assert.equal(voyageIndicator({phase:'hospitality', themeSchedule:'oracle'}), null);
  assert.equal(voyageIndicator(null), null);
});

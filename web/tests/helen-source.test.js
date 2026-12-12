import { test } from 'node:test';
import assert from 'node:assert/strict';
import { helenSourceLink } from '../src/helen-source.ts';

test('Helen source tracer connects the supplying palace to the current palace', () => {
  const game={phase:'hospitality',encounterStep:'helen',activePlayer:'blue',palaceId:'lapethos',helenSourcePalaceId:'paphos'};
  const link=helenSourceLink(game);
  assert.equal(link.source.id,'paphos');
  assert.equal(link.destination.id,'lapethos');
  assert.equal(link.color,'blue');
  assert.equal(helenSourceLink({...game,encounterStep:'oracle'}),null);
  assert.equal(helenSourceLink({...game,helenSourcePalaceId:null}),null);
  assert.equal(helenSourceLink({...game,helenSourcePalaceId:'missing'}),null);
  assert.equal(helenSourceLink({...game,helenSourcePalaceId:'lapethos'}).source.id,'lapethos');
});

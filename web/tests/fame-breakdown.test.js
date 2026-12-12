import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SimGame } from '../sim.ts';
import { fameBreakdown, playerFame, trackFameSources, finalFameSources } from '../src/fame.ts';

test('the fame breakdown adds up to the fame of each hero at the end of a game', () => {
  for (const seed of [1, 2, 3]) {
    const sim = new SimGame({seed, hostBot: {difficulty: 4}, bots: [{difficulty: 4}, {difficulty: 4}, {difficulty: 4}]});
    trackFameSources(sim.room);
    assert.equal(sim.run({maxSteps: 40000}), 'complete');
    for (const seat of sim.room.lobby.seats) {
      const sources = finalFameSources(sim.room, seat.color);
      assert.equal(sources.exit, 0);
      assert.ok(Math.abs(Object.values(sources).reduce((a, b) => a + b, 0) - playerFame(sim.room, seat.color)) < 1e-6);
      const parts = fameBreakdown(sim.room, seat.color);
      const sum = Object.values(parts).reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(sum - playerFame(sim.room, seat.color)) < 1e-6, `seed ${seed} ${seat.color}: ${sum} vs ${playerFame(sim.room, seat.color)}`);
    }
  }
});

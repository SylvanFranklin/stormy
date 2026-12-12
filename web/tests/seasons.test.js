import { test } from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../cards.json' with { type: 'json' };
import { alignHelenYearSeasons, seasonOf } from '../src/seasons.ts';

test('Helen season cards mark the start of each three-turn voyage season', () => {
  const cards=catalog['helen-year'];
  for (const shuffled of [cards, [...cards].reverse(), [...cards.slice(7), ...cards.slice(0,7)]]) {
    const deck=alignHelenYearSeasons([...shuffled]);
    assert.deepEqual([...deck].sort(), [...cards].sort());
    const turns=Array.from({length:12},()=>deck.pop());
    for (let turn=1;turn<=12;turn++) {
      const season=seasonOf(turn);
      if ((turn-1)%3===0) assert.match(turns[turn-1],new RegExp(`-${season}\\.webp$`));
      else assert.doesNotMatch(turns[turn-1], /-\d*?(summer|autumn|winter|spring)\.webp$/);
    }
    assert.deepEqual([1,4,7,10].map(seasonOf),['summer','autumn','winter','spring']);
  }
});

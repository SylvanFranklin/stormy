import { test } from 'node:test';
import { deepStrictEqual } from 'node:assert';
import { applyTrialDamage } from '../src/trial-hit-points.ts';

test('trial damage applies both attack differentials and never drops below zero', () => {
  const results = [[{damage: 5}, {damage: 1}], [{damage: 4}, {damage: 2}]];
  deepStrictEqual(applyTrialDamage([5, 2], results), [2, 0]);
  deepStrictEqual(applyTrialDamage([5, 5], [[{damage: 1}, {damage: 4}], [{damage: 2}, {damage: 3}]]), [5, 5]);
});

test('a hit must exceed current hit points to defeat a combatant, with simultaneous defeats possible', async () => {
  const { defeatedTrialCombatants } = await import('../src/trial-hit-points.ts');
  const results = [[{damage: 5}, {damage: 1}], [{damage: 4}, {damage: 2}]];
  deepStrictEqual(defeatedTrialCombatants([3, 3], results), [false, false]);
  deepStrictEqual(defeatedTrialCombatants([2, 3], results), [true, false]);
  deepStrictEqual(defeatedTrialCombatants([2, 2], results), [true, true]);
  deepStrictEqual(defeatedTrialCombatants([0, 5], [[{damage: 0}, {damage: 4}], [{damage: 0}, {damage: 4}]]), [false, false]);
});

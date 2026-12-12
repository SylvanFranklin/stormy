import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startSimpleTrial, changeSimpleTrialRoll, simpleTrialWinner } from '../src/trial-simple.ts';
import gifts from '../gifts.json' with { type: 'json' };

const list = Array.isArray(gifts) ? gifts : gifts.gifts || Object.values(gifts);
const withRole = role => { const gift = list.find(g => g.combatRoles?.front === role); return {...gift, id: role, slot: 'gift-1', faceUp: true}; };

test('weapons and armor aboard each add 1 to the trial combat total; dice cards keep the bonus', () => {
  const cargo = {blue: [withRole('weapon'), withRole('armor')], red: []};
  const dice = [6, 1, 3, 3];
  const simple = startSimpleTrial(['blue', 'red'], color => cargo[color], () => dice.shift());
  assert.deepEqual(simple.rolls.blue.modifiers, [{label: 'Weapons', value: 1}, {label: 'Armor', value: 1}]);
  assert.equal(simple.rolls.blue.total, 5 + 2);
  assert.equal(simple.rolls.red.total, 0);
  assert.equal(simpleTrialWinner(simple, ['blue', 'red']), 'blue');
  changeSimpleTrialRoll(simple, 'blue', () => [2, 2]);
  assert.equal(simple.rolls.blue.total, 2);
  assert.equal(simpleTrialWinner(simple, ['blue', 'red']), 'blue');
});

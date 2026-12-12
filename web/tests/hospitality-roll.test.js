import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hospitalityDiceRoll } from '../src/hospitality-roll.ts';
import { diceScheduleAvailable } from '../src/theme-implementation.ts';

test('Contest displays its dice, palace rank and updated gift total during the dice-card window', () => {
  const encounter={contestRoll:[3,4], rank:2, requested:9, drawPending:true};
  const game={phase:'hospitality', encounterStep:'hosting', palaceChoice:'hospitality', encounter};
  assert.deepEqual(hospitalityDiceRoll(encounter), {dice:[3,4], difference:7, modifiers:[{label:'Palace rank',value:2}], total:9});
  assert.equal(diceScheduleAvailable(game),true);
  encounter.contestRoll=[5,4]; encounter.requested=11;
  assert.equal(hospitalityDiceRoll(encounter).total,11);
  encounter.drawPending=false;
  assert.equal(diceScheduleAvailable(game),false);
});

test('Waylaid exposes the modified differential only before selecting gifts', () => {
  const roll={dice:[6,2],difference:4,modifiers:[{label:'Sea Peoples',value:-1}],total:3};
  const encounter={name:'Waylaid',waylaidStage:'result',waylaidRoll:roll,drawPending:true};
  const game={phase:'hospitality',encounterStep:'hosting',palaceChoice:'hospitality',encounter};
  assert.deepEqual(hospitalityDiceRoll(encounter),roll);
  assert.equal(diceScheduleAvailable(game),true);
  encounter.waylaidStage='payment';
  assert.equal(diceScheduleAvailable(game),false);
});

import type { DifferentialRoll, HospitalityEncounter } from '../contracts.ts';

// Normalize hospitality rolls for both the result panel and dice-card selection.
export function hospitalityDiceRoll(encounter: HospitalityEncounter | null | undefined): DifferentialRoll | undefined {
  if (encounter?.contestRoll) {
    const dice = encounter.contestRoll;
    return {dice, difference: dice[0] + dice[1], modifiers: [{label: 'Palace rank', value: encounter.rank}], total: encounter.requested};
  }
  return encounter?.hostageRoll || encounter?.waylaidRoll || encounter?.warriorPoetRoll;
}

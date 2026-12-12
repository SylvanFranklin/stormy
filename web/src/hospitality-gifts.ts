import type { HospitalityEncounter } from '../contracts.ts';

export type GiftBreakdown = NonNullable<HospitalityEncounter['giftBreakdown']>;
interface BreakdownContext { activePlayer?: string | null; season?: string | null }

/** Hospitality gifts: the printed amount, Menelaos's +2, Talthybius's alliance gifts, and summer's +1. */
export function hospitalityGiftBreakdown(context: BreakdownContext, encounter: Pick<HospitalityEncounter, 'name' | 'requested' | 'allianceGifts'>): GiftBreakdown {
  const season = context.season === 'summer' ? 1 : 0;
  // Hostile encounters (Waylaid, Hostage) give no gifts, not even the summer gift.
  if (encounter.name === 'Waylaid' || encounter.name === 'Hostage') return {base:0, abilities:[], season:0};
  return {
    base: encounter.requested ?? 0,
    abilities: [
      ...(context.activePlayer === 'green' ? [{name:'Menelaos', count:2}] : []),
      ...(encounter.allianceGifts ? [{name:'Talthybius', count:encounter.allianceGifts}] : []),
    ],
    season,
  };
}
export const giftBreakdownTotal = (breakdown: GiftBreakdown) => breakdown.base + breakdown.abilities.reduce((total, ability) => total + ability.count, 0) + breakdown.season;

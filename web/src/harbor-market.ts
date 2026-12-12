import type { Gift, HospitalityEncounter } from '../contracts.ts';
import { giftCount } from './gift-stacks.ts';
import { isRats } from './ship-slots.ts';

// Count physical gifts, including individual gifts in a stack.
export function marketCount(cargo: Gift[] | null | undefined) {
  return (cargo || []).filter(gift => !gift.slot && gift.kind !== 'damage').reduce((total,gift) => total + giftCount(gift),0);
}
/** Gift ids drawn for a Harbor Market that is still open. */
export function pendingMarketIds(encounter: HospitalityEncounter | null | undefined) {
  return encounter?.market && !encounter.market.complete ? encounter.market.giftIds : [];
}
/** Rats still offered in the market are not received until selected. */
export function waitingCargoRats(cargo: Gift[], encounter: HospitalityEncounter | null | undefined) {
  const marketIds = pendingMarketIds(encounter);
  return cargo.some(gift => isRats(gift) && !gift.slot && !marketIds.includes(gift.id));
}

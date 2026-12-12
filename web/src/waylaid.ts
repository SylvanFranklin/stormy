import type { Gift } from '../contracts.ts';
import { giftComponents } from './gift-stacks.ts';
import { isRats } from './ship-slots.ts';
import { paymentSelection } from './gift-payments.ts';

/** Physical gifts aboard or in staging; Rats, damage and experts are not gifts. */
export function waylaidEligibleGift(gift: Gift | null | undefined) {
  return !!gift && gift.kind !== 'damage' && gift.kind !== 'expert' && !isRats(gift);
}
export function waylaidGiftSelections(cargo: Gift[]) {
  return cargo.flatMap(root => waylaidEligibleGift(root) ? giftComponents(root).filter(waylaidEligibleGift).map(part=>paymentSelection([[root.id,part.id]])) : []);
}

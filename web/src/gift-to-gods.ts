import type { Gift } from '../contracts.ts';
import { giftComponents, giftFame } from './gift-stacks.ts';
import { isPalaceSoldier } from './palace-gifts.ts';
import { isRats } from './ship-slots.ts';
import { paymentGift, selectedPaymentReferences } from './gift-payments.ts';

export function dedicationValue(cargo: Gift[] | null | undefined) {
  const gifts = (cargo || []).filter(g => g.slot && g.kind !== 'damage' && g.kind !== 'expert' && !isRats(g)).flatMap(giftComponents).filter(g => !isPalaceSoldier(g));
  return gifts.length ? Math.max(...gifts.map(gift => giftFame(gift))) : null;
}
export function validDedication(cargo: Gift[], selections: unknown) {
  const value = dedicationValue(cargo);
  if (value === null) return Array.isArray(selections) && selections.length === 0;
  const refs = selectedPaymentReferences(cargo, selections);
  return !!refs && refs.length === 1 && !isPalaceSoldier(paymentGift(cargo, (selections as unknown[])[0])) && cargo.find(g => g.id === refs[0][0])?.kind !== 'expert' && giftFame(paymentGift(cargo, (selections as unknown[])[0])) === value;
}

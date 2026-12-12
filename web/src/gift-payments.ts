import type { Gift } from '../contracts.ts';
import { isRats, giftWeight } from './ship-slots.ts';
import { giftComponents, giftStackInfo, detachedGift, recordGiftFame } from './gift-stacks.ts';

// Payment staging is a selection, so splitting here must not overflow the ship.
// References identify the original physical components without moving them.
/** [root cargo id, component id] */
export type PaymentReference = [string, string];
const prefix = 'parts:';
const refKey = (ref: PaymentReference) => JSON.stringify(ref);
export const paymentSelection = (references: PaymentReference[]) => prefix + JSON.stringify(references);
export function paymentReferences(cargo: Gift[], selection: unknown, allowStaging = false): PaymentReference[] | null {
  if (typeof selection !== 'string') return null;
  let refs: unknown;
  try {
    const root = cargo.find(gift => gift.id === selection);
    refs = selection.startsWith(prefix) ? JSON.parse(selection.slice(prefix.length)) : root && giftComponents(root).map(part => [root.id, part.id]);
  } catch { return null; }
  if (!Array.isArray(refs) || !refs.length || refs.length > 1000) return null;
  for (const ref of refs) {
    if (!Array.isArray(ref) || ref.length !== 2) return null;
    const root = cargo.find(gift => gift.id === ref[0] && (gift.slot || allowStaging) && gift.kind !== 'damage' && !isRats(gift));
    if (!root || !giftComponents(root).some(part => part.id === ref[1])) return null;
  }
  return refs;
}
export function paymentGift(cargo: Gift[], selection: unknown, allowStaging = false): Gift | null {
  const refs = paymentReferences(cargo, selection, allowStaging);
  if (!refs) return null;
  const parts = refs.map(([root, id]) => giftComponents(cargo.find(gift => gift.id === root)).find(part => part.id === id));
  if (new Set(refs.map(refKey)).size !== refs.length) return null;
  const key = giftStackInfo(parts[0])?.key;
  if (parts.length > 1 && (!key || parts.some(part => giftStackInfo(part)?.key !== key))) return null;
  const gift = {...parts[0], id: selection as string, ...(parts.length > 1 ? {components: parts.map(detachedGift)} : {components: undefined})};
  recordGiftFame(gift);
  return gift;
}
export function selectedPaymentReferences(cargo: Gift[], selections: unknown, allowStaging = false): PaymentReference[] | null {
  if (!Array.isArray(selections)) return null;
  const result: PaymentReference[] = [];
  for (const selection of selections) {
    const refs = paymentReferences(cargo, selection, allowStaging);
    if (!refs || !paymentGift(cargo, selection, allowStaging)) return null;
    result.push(...refs);
  }
  return new Set(result.map(refKey)).size === result.length ? result : null;
}
const selectedKeys = (cargo: Gift[], selections: unknown, allowStaging = false) => new Set((selectedPaymentReferences(cargo, selections, allowStaging) || []).map(refKey));
export function availablePaymentSelection(cargo: Gift[], selections: unknown, id: string, allowStaging = false) {
  const selected = selectedKeys(cargo, selections, allowStaging);
  const refs = (paymentReferences(cargo, id, allowStaging) || []).filter(ref => !selected.has(refKey(ref)));
  return refs.length ? paymentSelection(refs) : null;
}
export function remainingPaymentCargo(cargo: Gift[], selections: unknown, allowStaging = false) {
  const selected = selectedKeys(cargo, selections, allowStaging);
  return cargo.flatMap(root => {
    const parts = giftComponents(root).filter(part => !selected.has(refKey([root.id, part.id])));
    if (!parts.length) return [];
    const gift = {...parts[0], id: root.id, slot: root.slot, components: parts.length > 1 ? parts.map(detachedGift) : undefined};
    recordGiftFame(gift);
    return [gift];
  });
}

// Diplomacy accepts only the currently face-up light-ringed sides of gifts.
export function diplomacyGiftEligible(gift: Gift | null | undefined) {
  return !!gift && giftComponents(gift).every(part => !['damage','expert'].includes(part.kind) && giftWeight(part)==='light');
}

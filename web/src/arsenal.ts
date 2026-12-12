import type { Gift } from '../contracts.ts';
import { catalogGift, giftComponents, giftFace } from './gift-stacks.ts';
import { canPlaceCargo, isShipBound, loadingOrder } from './ship-slots.ts';

export type CombatRole = 'weapon' | 'armor';
/** Whether the showing face of a gift is a weapon or armor, per the catalog's combat roles. */
export const giftCombatRole = (gift: Gift | null | undefined): CombatRole | null =>
  (gift && catalogGift(gift)?.combatRoles?.[giftFace(gift)] as CombatRole) || null;

/** Weapons and armor loaded on a ship, weapons first, shown in a trial combat arsenal. */
export function arsenalGifts(cargo: Gift[] = []) {
  return cargo.filter(gift => gift.slot).flatMap(giftComponents)
    .map(gift => ({ gift, role: giftCombatRole(gift) }))
    .filter((entry): entry is { gift: Gift; role: CombatRole } => !!entry.role)
    .sort((a, b) => (a.role === b.role ? 0 : a.role === 'weapon' ? -1 : 1))
    .map(({ gift, role }) => ({ id: gift.id, role, image: gift[giftFace(gift)], name: (catalogGift(gift)?.names || gift.names)?.[giftFace(gift)] || role }));
}

/** Move one random weapon and one random armor gift from the draw pile onto a ship's light cargo space, showing that face. */
export function equipStartingArsenal(draw: Gift[], cargo: Gift[], random: (max: number) => number, newId: () => string) {
  for (const role of ['weapon', 'armor'] as CombatRole[]) {
    const options = draw.map((gift, index) => ({ index, face: (['front', 'back'] as const).find(face => catalogGift(gift)?.combatRoles?.[face] === role) }))
      .filter(option => option.face);
    if (!options.length) continue;
    const { index, face } = options[random(options.length)];
    const [gift] = draw.splice(index, 1);
    cargo.push({ ...gift, id: newId(), faceUp: face === 'front', slot: 'gift-1' });
  }
}

/** Load random gifts from the draw pile into free ship spaces, for trial combat testing; damage, Rats and experts are skipped. */
export function loadRandomGifts(draw: Gift[], cargo: Gift[], count: number, random: (max: number) => number, newId: () => string) {
  for (let loaded = 0, tries = 0; loaded < count && tries < count * 10; tries++) {
    const options = draw.map((gift, index) => ({ gift, index })).filter(({ gift }) => gift.kind !== 'expert' && !isShipBound(gift));
    if (!options.length) return;
    const { gift, index } = options[random(options.length)];
    const placed = { ...gift, id: newId(), faceUp: random(2) === 0 };
    const slot = loadingOrder().find(space => canPlaceCargo(cargo, placed, space.id));
    if (!slot) continue;
    draw.splice(index, 1);
    cargo.push({ ...placed, slot: slot.id });
    loaded++;
  }
}

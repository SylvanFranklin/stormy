import type { Gift, ShipSlot } from '../contracts.ts';
import { giftCatalog, giftFace } from './gift-stacks.ts';

const ratFronts = new Set(giftCatalog.filter(gift => gift.names?.front === 'Rats').map(gift => gift.front));
export const isRats = (gift: Gift | null | undefined) => !!gift && (ratFronts.has(gift.front) || gift.names?.front === 'Rats');
export const isRepairTarget = (gift: Gift | null | undefined) => !!gift?.slot && (gift.kind === 'damage' || isRats(gift));
export const isShipBound = (gift: Gift | null | undefined) => isRats(gift) || gift?.kind === 'damage';
/** Like damage, Rats wait in staging until the player loads them; they block continuing while some slot could take them. */
export const unstowedRats = (cargo: Gift[]) => cargo.some(gift =>
  isRats(gift) && !gift.slot && shipSlots.some(slot => canReplaceCargo(cargo,gift,slot.id)));

// Centers measured on the 1260 × 960 exported ship sheet; all four sheets share this layout.
export const shipSize = {width:1260, height:960};
export const shipSlots: ShipSlot[] = [
  {id:'gift-1',type:'gift',x:138,y:502,weights:['light'],capacity:Infinity},
  {id:'gift-2',type:'gift',x:176,y:683,weights:['medium'],capacity:1},
  {id:'gift-3',type:'gift',x:337,y:777,weights:['heavy','medium'],capacity:1},
  {id:'gift-4',type:'gift',x:516,y:777,weights:['heavy'],capacity:1},
  {id:'gift-5',type:'gift',x:696,y:777,weights:['heavy'],capacity:1},
  {id:'gift-6',type:'gift',x:875,y:777,weights:['heavy'],capacity:1},
  {id:'gift-7',type:'gift',x:1055,y:777,weights:['heavy','medium'],capacity:1},
  {id:'gift-8',type:'gift',x:1121,y:607,weights:['medium'],capacity:1},
  {id:'helen',type:'helen',x:580,y:416},
];
export const giftSlots = shipSlots.filter(slot => slot.type === 'gift');
/** Gift slots, weight-specific spaces first, to leave the most room for other gifts. */
export const loadingOrder = () => [...giftSlots].sort((a,b)=>a.weights.length-b.weights.length);
const slotById = (id: string | null | undefined) => shipSlots.find(slot => slot.id === id);
export function giftWeight(gift: Gift) { return gift.weights?.[giftFace(gift)] ?? null; }
/** Rats are a heavy/medium hybrid and fit either kind of space. */
const fitsSlot = (gift: Gift, slot: ShipSlot) => isRats(gift) ? slot.weights.some(weight => weight === 'heavy' || weight === 'medium') : slot.weights.includes(giftWeight(gift));

// Light cargo shares one position; show one gift at a time without fanning it out.
export function displayedShipCargo(cargo: Gift[], lightGiftId: string | null | undefined) {
  const light = cargo.filter(gift => gift.slot === 'gift-1');
  const current = light.find(gift => gift.id === lightGiftId) || light[0];
  return cargo.filter(gift => gift.slot && (gift.slot !== 'gift-1' || gift === current));
}
// Gifts that Untimely Loss can return: loaded cargo other than damage and experts.
export function untimelyLossGift(gift: Gift | null | undefined) {
  return !!gift?.slot && !['damage', 'expert'].includes(gift.kind);
}
export function nextLightGiftId(cargo: Gift[], lightGiftId: string | null | undefined) {
  const light = cargo.filter(gift => gift.slot === 'gift-1');
  const index = Math.max(0, light.findIndex(gift => gift.id === lightGiftId));
  return light[(index + 1) % light.length]?.id ?? null;
}
export function canPlaceCargo(cargo: Gift[], gift: Gift | null | undefined, slotId: string | null) {
  if (!gift) return false;
  if (slotId === null) return !isRats(gift) || !gift.slot;
  const slot=slotById(slotId);
  return !!slot && slot.type==='gift' && fitsSlot(gift,slot) &&
    cargo.filter(other=>other.id!==gift.id && other.slot===slotId).length < slot.capacity;
}

/** Damage can push Rats out of a space, so Rats never stop a ship from taking its damage. */
const displaces = (gift: Gift, occupant: Gift) => !isShipBound(occupant) || (gift.kind === 'damage' && isRats(occupant));
// Replacing cargo is allowed only in a compatible, single-capacity space.
export function canReplaceCargo(cargo: Gift[], gift: Gift | null | undefined, slotId: string | null) {
  if (canPlaceCargo(cargo, gift, slotId)) return true;
  const slot=slotById(slotId);
  return !!gift && !!slot && !cargo.some(other => other.id !== gift.id && other.slot === slotId && !displaces(gift, other)) && slot.type==='gift' && slot.capacity===1 && fitsSlot(gift,slot) && cargo.some(other=>other.id!==gift.id && other.slot===slotId);
}

// Away from a loading area, occupied slots can only be swapped if both gifts fit.
export function canReorderCargo(cargo: Gift[], gift: Gift | null | undefined, slotId: string | null) {
  if (!gift?.slot || slotId == null) return false;
  if (canPlaceCargo(cargo, gift, slotId)) return true;
  const occupants=cargo.filter(other=>other.id!==gift.id && other.slot===slotId);
  if (occupants.length !== 1) return false;
  const remaining=cargo.filter(other=>other.id!==gift.id && other.id!==occupants[0].id);
  return canPlaceCargo(remaining, gift, slotId) && canPlaceCargo(remaining, occupants[0], gift.slot);
}

/** Damage in the versatile heavy/medium spaces comes first, freeing them before heavy-only spaces. */
export function damageRepairOrder(cargo: Gift[]) {
  return cargo.filter(gift=>gift.kind==='damage' && gift.slot).sort((a,b)=>
    (slotById(b.slot)?.weights?.length ?? 0) - (slotById(a.slot)?.weights?.length ?? 0) || a.slot.localeCompare(b.slot));
}

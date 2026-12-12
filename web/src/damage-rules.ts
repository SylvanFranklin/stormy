import { random } from './random.ts';
import type { Game, Gift } from '../contracts.ts';
import { canReplaceCargo, giftSlots } from './ship-slots.ts';
import bowl from './damage-tokens.json' with { type: 'json' };
import pairs from './damage-pairs.json' with { type: 'json' };

const SHIPWRECK_SLOTS = ['gift-4', 'gift-5', 'gift-6'];
export const isDamage = (gift: Gift | null | undefined) => gift?.kind === 'damage';
export function hasShipwreckDamage(cargo: Gift[] | null | undefined) {
  return SHIPWRECK_SLOTS.every(slot => (cargo || []).some(gift => isDamage(gift) && gift.slot === slot && gift.weights?.[gift.faceUp === false ? 'back' : 'front'] === 'heavy'));
}
export type DamageWeight = 'heavy' | 'medium' | 'light';
type BowlEntry = { weight: DamageWeight; quantity: number; image: string };
type DamageFace = DamageWeight | 'swept';
export type DamagePair = { front: DamageFace; back: DamageFace; quantity: number };
export const damagePairs = pairs as DamagePair[];
const damageImages: Record<DamageFace, string> = {
  heavy: '/assets/tokens/damage.webp', medium: '/assets/tokens/damage-medium.webp',
  light: '/assets/tokens/damage-light.webp', swept: '/assets/tokens/swept.webp',
};
/** Damage token kinds and their counts in the physical bowl (data/damage-tokens.csv). */
export const damageBowl = bowl as BowlEntry[];
const bowlSize = damageBowl.reduce((sum, entry) => sum + entry.quantity, 0);
const randomBelow = (max: number) => Math.floor(random() * max);

/** Draw a damage weight in proportion to the bowl's quantities. */
export function drawDamageWeight(random: (max: number) => number = randomBelow): DamageWeight {
  let index = random(bowlSize);
  for (const entry of damageBowl) {
    if (index < entry.quantity) return entry.weight;
    index -= entry.quantity;
  }
  return 'heavy';
}
/** Damage tokens wait unloaded until the player places them on the ship. Heavy damage in all three middle slots wrecks the ship. */
export function damageToken(id: string, weight?: DamageFace, random: (max: number) => number = randomBelow): Gift {
  const options = weight ? damagePairs.filter(pair => pair.front === weight || pair.back === weight) : damagePairs;
  let index = random(options.reduce((sum, pair) => sum + pair.quantity, 0));
  let selected = options[0];
  for (const pair of options) {
    if (index < pair.quantity) { selected = pair; break; }
    index -= pair.quantity;
  }
  const faceUp = weight ? selected.front === weight : selected.front === 'swept' ? false :
    selected.back === 'swept' || selected.front === selected.back ? true : random(2) === 0;
  return {id,kind:'damage',front:damageImages[selected.front],back:damageImages[selected.back],
    weights:{front:selected.front,back:selected.back},faceUp,slot:null};
}
const faceCount = (pair: DamagePair, swept: boolean) => [pair.front, pair.back].filter(face => (face === 'swept') === swept).length;
const totalFaces = damagePairs.reduce((sum, pair) => sum + 2 * pair.quantity, 0);
const sweptFaces = damagePairs.reduce((sum, pair) => sum + faceCount(pair, true) * pair.quantity, 0);
/** A storm draw shows one random face of one random bowl token; 0 is the first damage face. */
export const drawStormFace = (random: (max: number) => number = randomBelow): 'damage' | 'swept' =>
  random(totalFaces) < totalFaces - sweptFaces ? 'damage' : 'swept';
/** The token behind a damage face from a storm draw: each damage face in the bowl is equally likely. */
export function stormDamageToken(id: string, random: (max: number) => number = randomBelow): Gift {
  let index = random(totalFaces - sweptFaces);
  let selected = damagePairs[0];
  for (const pair of damagePairs) {
    const faces = faceCount(pair, false) * pair.quantity;
    if (index < faces) { selected = pair; break; }
    index -= faces;
  }
  const faceUp = selected.front === 'swept' ? false : selected.back === 'swept' ? true : index % 2 === 0;
  return {id,kind:'damage',front:damageImages[selected.front],back:damageImages[selected.back],
    weights:{front:selected.front,back:selected.back},faceUp,slot:null};
}
/**
 * Damage the ship cannot take: no space of its weight is free or holds a gift it may push out, and no
 * choice is left to the player (a swept face the storm accepts, or a flip that gives it a space).
 */
export function damageFitsNowhere(game: Partial<Game> | null | undefined, cargo: Gift[], gift: Gift, color = game?.activePlayer): boolean {
  // A token without weights (older saves, test fixtures) cannot be judged, so it never wrecks the ship.
  if (gift.kind !== 'damage' || gift.slot || !gift.weights) return false;
  const face = (up: boolean) => gift.weights?.[up ? 'front' : 'back'];
  const up = gift.faceUp !== false, swept = stormAllowsSwept(game, color);
  const fits = (faceUp: boolean) => (face(faceUp) === 'swept' && swept) || giftSlots.some(slot => canReplaceCargo(cargo, {...gift, faceUp}, slot.id));
  return !fits(up) && !(canFlipDamage(game, gift, color) && fits(!up));
}
/** A ship is wrecked when heavy damage fills its shipwreck spaces, or when it must take damage that fits nowhere. */
export function wrecksShip(game: Partial<Game> | null | undefined, cargo: Gift[] | null | undefined, color = game?.activePlayer): boolean {
  return hasShipwreckDamage(cargo) || (cargo || []).some(gift => damageFitsNowhere(game, cargo || [], gift, color));
}
/** Loaded or staged damage tokens that the player has not yet placed. */
export const hasUnplacedDamage = (cargo: Gift[]) => cargo.some(gift => gift.kind === 'damage' && !gift.slot);
export const loadedDamage = (cargo: Gift[]) => cargo.filter(gift => gift.kind === 'damage' && gift.slot);
export function stormAllowsSwept(game: Partial<Game> | null | undefined, color = game?.activePlayer): boolean {
  const group = game?.stormGroup;
  const storm = group && color ? group.players[color] : game?.stormEncounter;
  return !!storm && !storm.source && !group?.intercept && !group?.leviathan &&
    ['result', 'cargo', 'shipwreck'].includes(storm.stage);
}
export function canFlipDamage(game: Partial<Game> | null | undefined, gift: Gift, color = game?.activePlayer): boolean {
  if (!newDamageIds(game, color).includes(gift.id)) return false;
  const otherFace = gift.weights?.[gift.faceUp === false ? 'front' : 'back'];
  return otherFace !== 'swept' || stormAllowsSwept(game, color);
}
export function stormSweptDamageIds(game: Partial<Game> | null | undefined, cargo: Gift[], color = game?.activePlayer): string[] {
  if (!stormAllowsSwept(game,color)) return [];
  const ids = newDamageIds(game,color);
  return cargo.filter(gift => gift.kind === 'damage' && ids.includes(gift.id) &&
    gift.weights?.[gift.faceUp === false ? 'back' : 'front'] === 'swept').map(gift=>gift.id);
}
/** Only damage drawn in the current loading step can be flipped. */
export function newDamageIds(game: Partial<Game> | null | undefined, color = game?.activePlayer): string[] {
  const storm = game?.stormGroup && color ? game.stormGroup.players[color] : game?.stormEncounter;
  if (['result', 'cargo', 'shipwreck'].includes(storm?.stage || '')) return [...(storm?.damageIds || []), ...(storm?.sweptIds || [])];
  if (game?.sack?.loading) return game.sack.damageIds || [];
  if (game?.encounter?.portPending) return game.encounter.damageIds || [];
  return [];
}

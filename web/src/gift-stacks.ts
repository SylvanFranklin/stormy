import type { Game, Gift, GiftCatalogEntry, GiftFace, Position } from '../contracts.ts';
import catalog from '../gifts.json' with {type:'json'};

export const giftCatalog: GiftCatalogEntry[] = catalog;
const byFront = new Map(giftCatalog.map(gift => [gift.front, gift]));
export const catalogGift = (gift: Pick<Gift, 'front'> | null | undefined) => gift ? byFront.get(gift.front) : undefined;
export const giftFace = (gift: Gift | null | undefined): GiftFace => gift?.faceUp ? 'front' : 'back';
export const giftComponents = (gift: Gift): Gift[] => gift.components?.flatMap(giftComponents) || [gift];
export const giftCount = (gift: Gift) => giftComponents(gift).length;
export function newGiftIds(game: Partial<Game> | null | undefined): string[] {
  if (game?.phase === 'paris') return game.startingGiftIds || [];
  if (game?.phase === 'upkeep') return game.upkeep?.palaces.flatMap(palace => palace.giftIds) || [];
  return game?.encounter?.portPending ? game.encounter.drawnGiftIds || [] : [];
}
export function isNewGift(gift: Gift, ids: string[], id = gift.id) {
  return gift.components ? giftComponents(gift).some(part => ids.includes(part.id)) : ids.includes(id);
}
export function hasStagingMerges(cargo: Gift[]) {
  return cargo.some((gift,index) => !gift.slot && cargo.slice(index+1).some(other => !other.slot && canStackGifts(gift,other)));
}
export function giftStackInfo(gift: Gift | null | undefined) { return catalogGift(gift)?.stacking?.[giftFace(gift)] || null; }
export function canStackGifts(a: Gift | null | undefined, b: Gift | null | undefined) {
  const key = giftStackInfo(a)?.key;
  return !!a && !!b && a.id !== b.id && !!key && giftComponents(a).every(g => giftStackInfo(g)?.key === key) && giftComponents(b).every(g => giftStackInfo(g)?.key === key);
}
export function canRepairWithRope(rope: Gift | null | undefined, damage: Gift | null | undefined) {
  return !!rope && !rope.components && rope.kind !== 'damage' && (catalogGift(rope)?.names || rope.names)?.[giftFace(rope)] === 'Rope' && damage?.kind === 'damage' && rope.id !== damage.id;
}
// Purposes other than these named ones (diplomacy, alliance) use printed fame.
export function giftFame(gift: Gift | null | undefined, purpose: string = 'fame'): number {
  if (!gift || gift.kind === 'damage') return 0;
  if (!gift.faceUp && ['rowers', 'sea people', 'sea peoples'].includes((catalogGift(gift)?.names?.back || gift.names?.back || '').toLowerCase())) return 0;
  const info = giftStackInfo(gift);
  if (info) return info.values[Math.min(giftCount(gift), info.values.length) - 1];
  const data: Pick<Gift, 'names' | 'fame' | 'themeFame'> = catalogGift(gift) || gift, face = giftFace(gift), name = data?.names?.[face];
  if (purpose === 'repair' && name === 'Rope' || purpose === 'look' && name === 'Goat') return 3;
  return data?.[purpose === 'theme' ? 'themeFame' : 'fame']?.[face] ?? 0;
}
export function giftImage(gift: Gift) {
  const info = giftStackInfo(gift);
  return info?.images[Math.min(giftCount(gift), info.images.length) - 1] || gift?.[giftFace(gift)];
}
export function giftLabel(gift: Gift) {
  if (gift.kind === 'damage') return 'Damage token';
  const name = giftStackInfo(gift)?.name || catalogGift(gift)?.names?.[giftFace(gift)] || gift.name || 'Gift';
  return `${name}${gift.components ? ` ×${giftCount(gift)}` : ''} · ${giftFame(gift)} fame`;
}
// Components retain their physical identity and face, without container coordinates.
export function detachedGift(gift: Gift & Partial<Position>): Gift {
  const {components, slot, x, y, palaceArea, ...token} = gift;
  return token;
}
export function combineGifts<T extends Gift>(target: T, source: Gift): T {
  const gift = {...target, components: [...giftComponents(target), ...giftComponents(source)].map(detachedGift)};
  recordGiftFame(gift);
  return gift;
}
export function recordGiftFame(gift: Gift) {
  const source = catalogGift(gift);
  if (!source) return;
  gift.fame = {...source.fame, [giftFace(gift)]: giftFame(gift)};
  gift.themeFame = {...source.themeFame, [giftFace(gift)]: giftFame(gift, 'theme')};
}
/**
 * Rebuild a container from its remaining parts: a lone part replaces the
 * container, several parts keep the container's id as a stack. `keep` holds
 * container fields (slot, board position, palace area) the result retains.
 */
export function remainingGift<T extends Gift>(remaining: Gift[], keep: Partial<T>, id?: string): T | null {
  if (!remaining.length) return null;
  const kept = {...remaining[0], ...keep, ...(remaining.length > 1 ? {...(id === undefined ? {} : {id}), components: remaining} : {})} as T;
  recordGiftFame(kept);
  return kept;
}

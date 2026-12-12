import type { AllianceCardKind, GameView, Gift, RoomState } from '../contracts.ts';
import { catalogGift, giftFace, giftComponents, giftFame } from './gift-stacks.ts';
import { isPalaceSoldier } from './palace-gifts.ts';
import { diplomacyGiftEligible } from './gift-payments.ts';
import { allyGiftRoots, tokenOptions, type TokenOption } from './news-from-teukros.ts';

export function allianceCard(path: string | null | undefined): AllianceCardKind | null {
  const match = path?.match(/-((?:famine-relief|military-aid|diplomatic-marriage|knowledge-sharing|international-style))\.webp$/);
  return (match?.[1] as AllianceCardKind) || null;
}
export function marriagePrincess(game: GameView | null | undefined, color: string) {
  if (!game || game.activePlayer !== color || game.phase !== 'hospitality' || game.encounterStep !== 'hosting' || game.palaceChoice !== 'diplomacy' || !game.diplomacy || game.diplomacy.roll || game.diplomacy.automatic || game.diplomacy.beggedOff || game.helenLook || !game.palaceId || game.sackedPalaces?.[game.palaceId]?.length) return null;
  return true;
}
export function allianceGiftValue(gift: Gift, card: string | null) {
  const category=catalogGift(gift)?.allianceCategories?.[giftFace(gift)];
  const categories: Record<string,string>={'famine-relief':'Foodstuffs','military-aid':'Military','knowledge-sharing':'Knowledge and Ritual','international-style':'Luxury Industrial'};
  return !!gift && !['damage','expert'].includes(gift.kind || '') && (!!categories[card || ''] && (category === categories[card || ''] || card === 'international-style' && category === 'Luxury Industial') || card === 'military-aid' && isPalaceSoldier(gift)) ? 1 : 0;
}

export function alliancePaymentStats(parts: Gift[], card: string | null, _rank: number) {
  return {total:parts.reduce((sum,gift)=>sum+giftFame(gift),0), valid:parts.every(gift=>giftComponents(gift).every(part=>allianceGiftValue(part,card)))};
}

// Alliance cards whose commodities may also come from neighboring allies.
const allyPaymentCards = ['famine-relief', 'military-aid', 'knowledge-sharing', 'international-style'];
// Each option identifies one physical token, even inside a stack.
export function allianceAllyPayments(room: RoomState | null | undefined, color: string, card: string | null) {
  if (!allyPaymentCards.includes(card)) return [];
  return tokenOptions(allyGiftRoots(room, color), part => allianceGiftValue(part, card));
}

// Selected tokens from the same metal stack retain their stack value.
export function allianceAllyPaymentGifts(selections: TokenOption[], _card: string | null): Gift[] {
  const groups = new Map<string, Gift[]>();
  for (const option of selections) {
    const key = option.rootId;
    groups.set(key, [...(groups.get(key) || []), option.gift]);
  }
  return [...groups.values()].map(parts => parts.length === 1 ? parts[0] : {...parts[0], components: parts});
}

/** Diplomacy accepts gold-ringed gifts and any categories enabled by played cards. */
export function diplomacyGiftWithAlliance(gift: Gift | null | undefined, cards: string[]) {
  return !!gift && giftComponents(gift).every(part => diplomacyGiftEligible(part) || cards.some(card => !!allianceGiftValue(part, allianceCard(card))));
}

/** Sea Peoples gain two fame per token only for a Military Aid diplomacy payment. */
export function diplomacyPaymentFame(gift: Gift | null | undefined, cards: string[]) {
  if (!gift) return 0;
  const military=cards.some(card=>allianceCard(card)==='military-aid');
  return giftFame(gift) + (military ? 2 * giftComponents(gift).filter(isPalaceSoldier).length : 0);
}

/** Combine the fame of the gifts actually offered in one alliance attempt. */
export function diplomacyPaymentTotal(entries: {gift: Gift | null | undefined; cards: string[]}[]) {
  const totals = {copper: 0, tin: 0, other: 0};
  for (const {gift, cards} of entries) {
    if (!gift) continue;
    const name=(catalogGift(gift)?.names || gift.names)?.[giftFace(gift)]?.toLowerCase();
    const key=name === 'copper ingot' ? 'copper' : name === 'tin ingot' ? 'tin' : 'other';
    totals[key] += diplomacyPaymentFame(gift,cards);
  }
  return totals.other + (totals.copper && totals.tin ? totals.copper * totals.tin : totals.copper + totals.tin);
}

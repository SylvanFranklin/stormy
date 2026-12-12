import type { Season } from '../contracts.ts';

export const seasons: Season[] = ['summer', 'autumn', 'winter', 'spring'];
export const seasonOf = (turn: number): Season => seasons[Math.floor((turn - 1) / 3)];
export const yearCardSeason = (path?: string | null) => path?.match(/\/\d+-(summer|autumn|winter|spring)\.webp$/)?.[1];

/** The last element is drawn first. Other Helen cards keep their shuffled order. */
export function alignHelenYearSeasons(cards: string[]): string[] {
  const seasonCards = seasons.map(season => cards.find(card => yearCardSeason(card) === season));
  if (seasonCards.some(card => !card)) return cards;
  const remaining = cards.filter(card => !seasonCards.includes(card));
  const drawOrder: string[] = [];
  for (const card of seasonCards) {
    drawOrder.push(card, ...remaining.splice(-2).reverse());
  }
  return [...remaining, ...drawOrder.reverse()];
}

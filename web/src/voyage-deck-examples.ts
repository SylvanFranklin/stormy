import type { VoyageCard } from '../contracts.ts';

// Illustrative cards stay the same between visits and do not affect game decks.
const exampleIds = ['spring-3', 'summer-8', 'autumn-7', 'winter-2'];

export function voyageDeckExamples(cards: VoyageCard[], paths: string[]) {
  return exampleIds.map(id => {
    const card = cards.find(item => `${item.season}-${item.priority}` === id)!;
    const suffix = `-${card.season}-${String(card.priority).padStart(2, '0')}.webp`;
    return { ...card, path: paths.find(path => path.endsWith(suffix))! };
  });
}

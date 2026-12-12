import type { Room } from '../contracts.ts';

export type Catalog = Record<'theme' | 'hospitality' | 'helen-year' | 'combat' | 'voyage', string[]>;

/** Remove one copy of each excluded card. */
function without(cards: string[], excluded: string[] = []) {
  const left = [...excluded];
  return cards.filter(card => { const i = left.indexOf(card); if (i < 0) return true; left.splice(i, 1); return false; });
}

/** Every card in each card deck, drawn or not, sorted by path so the list never reveals the draw order. */
export function deckContents(room: Pick<Room, 'excludedThemeCards' | 'excludedHospitalityCards'>, catalog: Catalog): Record<string, string[]> {
  const contents: Record<string, string[]> = {
    theme: without(catalog.theme, room.excludedThemeCards),
    hospitality: without(catalog.hospitality, room.excludedHospitalityCards),
    'helen-year': [...catalog['helen-year']],
    combat: [...catalog.combat],
    // The voyage list shows every season's cards.
    voyage: [...catalog.voyage],
  };
  for (const key in contents) contents[key].sort();
  return contents;
}

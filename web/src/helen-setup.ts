import type { PlayerColor } from '../contracts.ts';

// Fixed Helen setup from the rulebook (typst/rulebook/chapters/setup.typ).
// One token per region, except Cyprus, which gets two: north (Enkomi, Lapethos, Kition) and south.
// The list is fixed, so it does not read palaceGeography regions.
export const helenStartPalaces = ['awarna', 'ura', 'nerabos', 'lapethos', 'kourion', 'sidon', 'ashdod', 'libya', 'thebes'];
// Each player after the second adds one pair.
export const helenExtraPalaces = [['house-of-mopsos', 'kanopos'], ['kition', 'askalon']];

/** 2 × players + 5 tokens: nine for two players, two more for each added player. */
export function helenPalaces(players: number) {
  const extra = Math.max(0, Math.min(players, 4) - 2);
  return [...helenStartPalaces, ...helenExtraPalaces.slice(0, extra).flat()];
}
export const helenSetupPlayers = (seats: {color: PlayerColor}[] | undefined) => Math.max(2, seats?.length || 0);

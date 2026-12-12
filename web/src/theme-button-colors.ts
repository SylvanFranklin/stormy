import { themeCardName } from './theme-implementation.ts';
import buttonColors from './theme-button-colors.json' with {type:'json'};

export const themeButtonColors: Record<string, string[]> = buttonColors;

/** Inline style for a card's play button; empty for a card with no entry. */
export function themeButtonStyle(card: string | null | undefined) {
  const colors = themeButtonColors[themeCardName(card) || ''];
  return colors ? `background:${colors[0]};border-color:${colors[0]};color:${colors[1]}` : '';
}

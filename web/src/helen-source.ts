import type { GameView } from '../contracts.ts';
import { palaceById } from './palaces.ts';

// The source remains in game state for reconnects, but is relevant only during the Helen step.
export function helenSourceLink(game: GameView | null | undefined) {
  if (game?.phase !== 'hospitality' || game.encounterStep !== 'helen' || !game.helenSourcePalaceId) return null;
  const source=palaceById(game.helenSourcePalaceId), destination=palaceById(game.palaceId);
  return source && destination ? {source,destination,color:game.activePlayer} : null;
}

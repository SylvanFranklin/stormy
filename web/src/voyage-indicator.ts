import type { PublicGame } from '../contracts.ts';

/** Timing windows replace the week labels while their schedule is available. */
export function voyageIndicator(game: Partial<PublicGame> | null | undefined) {
  if (game?.stormEncounter || game?.stormGroup || game?.themeSchedule === 'storm-resolution') return 'storm-resolution';
  if (game?.phase === 'paris') return 'paris-setup';
  // Both are Voyage card windows; the first one comes before week 1.
  if (game?.phase === 'voyage' && game.voyageStage === 'inter-voyage') return game.preVoyage ? 'pre-voyage' : 'inter-voyage';
  return null;
}

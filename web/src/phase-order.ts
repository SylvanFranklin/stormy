import type { RoomView } from '../contracts.ts';

/** Phases shown in the turn tracker, in turn order, respecting the game configuration. */
export function trackerPhases(state: Partial<RoomView>): string[] {
  const config = state.gameConfiguration, helens = !state.disableHelens;
  return [
    // Upkeep merges the year and trade steps; it opens the year preview.
    ...(helens && config?.voyage !== false || !state.disableTrade ? ['helen-year'] : []),
    ...(config?.voyage === false ? [] : ['voyage', 'voyage-end']),
    ...(config?.encounter === false ? [] : ['hospitality', 'oracle']),
    'end',
    ...(helens && config?.encounter !== false ? ['helen'] : []),
  ];
}

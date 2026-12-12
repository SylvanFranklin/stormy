import { normalized } from './board-sites.ts';
import { palaceById } from './palaces.ts';

/** Predict only public token positions; the server confirms or rejects the action. */
export function predictHelenSwap<T>(snapshot: T, player?: string): T {
  if (!player) return snapshot;
  const room: any = snapshot;
  const game = room.game;
  if (game?.phase !== 'hospitality' || game.encounterStep !== 'helen' || game.helenLook || game.activePlayer !== player || !game.helenOptions?.canSwap) return snapshot;
  const palace = palaceById(game.palaceId);
  if (!palace) return snapshot;
  // Only token positions and the options object change. Copy those paths so the
  // authoritative snapshot stays untouched without cloning unrelated cargo/decks.
  const currentIndex = game.helens.findIndex((token: any) => token.palaceId === palace.id && !token.owner);
  const aboardIndex = game.helens.findIndex((token: any) => token.owner === player);
  const helens = game.helens.slice();
  const current = currentIndex < 0 ? null : helens[currentIndex] = {...helens[currentIndex]};
  const aboard = aboardIndex < 0 ? null : helens[aboardIndex] = {...helens[aboardIndex]};
  const next = {...game, helens, helenOptions:{...game.helenOptions}};
  const result: any = {...room, game:next};
  if (aboard) {
    aboard.palaceId = palace.id;
    delete aboard.owner; delete aboard.faceUp; delete aboard.identity;
    Object.assign(aboard, normalized(palace));
  }
  if (current) {
    current.owner = player; current.palaceId = null; current.faceUp = false;
    delete current.x; delete current.y;
  }
  next.helenResult = 'The Helens were swapped.';
  next.helenOptions.palaces = next.helens.filter((token: any) => token.palaceId && !token.owner).map((token: any) => ({id:token.palaceId, name:palaceById(token.palaceId)?.name})).filter((entry: any) => entry.name);
  next.helenOptions.canCompare = !!current && !!aboard;
  return result;
}

import type { Room } from '../contracts.ts';
import first from './hospitality-path-migration.json' with { type: 'json' };
import second from './hospitality-path-migration-2.json' with { type: 'json' };

// Each catalog version renames the files of the one before it.
const migrations: Record<string, string>[] = [first, second];

/** Preserve the deck order and active encounter when card filenames change. */
export function migrateHospitalityPaths(room: Room) {
  const version = room.hospitalityCatalogVersion || 0;
  for (const replacements of migrations.slice(version)) {
    const replace = (path: string) => replacements[path] || path;
    const deck = room.decks?.hospitality;
    if (deck) {
      deck.draw = deck.draw.map(replace);
      deck.discard = deck.discard.map(replace);
      if (deck.held) deck.held = deck.held.map(replace);
    }
    for (const player of Object.values(room.game?.players || {}) as any[]) if (player.pirateAllies) player.pirateAllies = player.pirateAllies.map(replace);
    if (room.excludedHospitalityCards) room.excludedHospitalityCards = room.excludedHospitalityCards.map(replace);
    if (room.game?.encounter) room.game.encounter.path = replace(room.game.encounter.path);
  }
  room.hospitalityCatalogVersion = migrations.length;
}

import type { PlayerColor } from '../contracts.ts';
import heroes from './heroes.json' with { type: 'json' };

// Hero lookups by seat color, from the generated catalog (scripts/export_web_heroes.py).
// Old saves can hold 'orange' for Paris.
export { heroes };
export const playerColors = heroes.filter(hero => hero.playable).map(hero => hero.color) as PlayerColor[];
/** Display name, for example red: 'Odysseus'. */
export const heroNames: Record<string, string> = {...Object.fromEntries(heroes.map(hero => [hero.color, hero.name])), orange: 'Paris'};
/** Palette key for --KEY-light and --KEY-dark, for example red: 'odysseus'. */
export const heroColors: Record<string, string> = {...Object.fromEntries(heroes.map(hero => [hero.color, hero.key])), orange: 'paris'};

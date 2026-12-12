import type { HeroRoll, HeroSelection, PlayerColor } from '../contracts.ts';
import { playerColors } from './heroes.ts';

// Heroes are chosen before the game. Each seat rolls a 2d6 differential; the highest picks first.

/** Roll for every seat. A tie makes every seat roll again; only the roll that gives a strict order is kept. */
export function rollPickOrder(count: number, random: (max: number) => number): HeroSelection {
  for (;;) {
    const rolls: HeroRoll[] = Array.from({length: count}, (_, seat) => { const dice = [1 + random(6), 1 + random(6)]; return {seat, dice, difference: Math.abs(dice[0] - dice[1])}; });
    if (new Set(rolls.map(roll => roll.difference)).size < count) continue;
    return {rounds: count > 1 ? [rolls] : [], order: [...rolls].sort((a, b) => b.difference - a.difference).map(roll => roll.seat), picks: Array(count).fill(null)};
  }
}

/** The seat that chooses now; undefined when every seat has a hero. */
export function currentPicker(selection: HeroSelection): number | undefined {
  return selection.order.find(seat => !selection.picks[seat]);
}

export function availableHeroes(selection: HeroSelection): PlayerColor[] {
  const count = selection.picks.length, taken = selection.picks.filter(Boolean);
  // Two-player games use Paris and Menelaos.
  const open = (count === 2 ? ['yellow', 'green'] as PlayerColor[] : playerColors).filter(color => !taken.includes(color));
  // Paris is always in play, so the last seat takes him if no one else did.
  return count - taken.length === 1 && open.includes('yellow') ? ['yellow'] : open;
}

/** A game for one seat has no choice to make: that seat is Paris. Every other seat picks, even when one hero is left. */
export function startHeroSelection(count: number, random: (max: number) => number): HeroSelection {
  const selection = rollPickOrder(count, random);
  if (count === 1) selection.picks[0] = availableHeroes(selection)[0];
  return selection;
}

export function pickHero(selection: HeroSelection, seat: number, hero: unknown): boolean {
  if (seat < 0 || currentPicker(selection) !== seat || !availableHeroes(selection).includes(hero as PlayerColor)) return false;
  selection.picks[seat] = hero as PlayerColor;
  return true;
}

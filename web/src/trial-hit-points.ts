/** Apply both attack differentials simultaneously, without reducing hit points below zero. */
export function applyTrialDamage(hitPoints: number[], results: { damage: number }[][]): number[] {
  return hitPoints.map((hp, side) => Math.max(0, hp - Math.max(0, results[1 - side][0].damage - results[side][1].damage)));
}

/** A hit defeats a combatant only when its differential exceeds their current hit points. */
export function defeatedTrialCombatants(hitPoints: number[], results: { damage: number }[][]): boolean[] {
  return hitPoints.map((hp, side) => Math.max(0, results[1 - side][0].damage - results[side][1].damage) > hp);
}

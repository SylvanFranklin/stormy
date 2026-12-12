import type { PlayerColor, Room } from '../contracts.ts';
import { randomInt } from './random.ts';
import { giveFameToken } from './trial-spoils.ts';
import { arsenalGifts } from './arsenal.ts';
import type { Gift } from '../contracts.ts';

/** Simple trial combat: each hero rolls a 2d6 differential, plus 1 for each weapon and each armor aboard; the higher total wins. Dice theme cards can change the dice before both heroes confirm. */
export interface SimpleTrialRoll { dice: number[]; difference: number; modifiers: { label: string; value: number }[]; total: number }
export interface SimpleTrial { rolls: Partial<Record<PlayerColor, SimpleTrialRoll>>; passed: PlayerColor[]; result?: { winner: PlayerColor | null } }

export function simpleTrialRoll(dice: number[], modifiers: SimpleTrialRoll['modifiers'] = []): SimpleTrialRoll {
  const difference = Math.abs(dice[0] - dice[1]);
  return { dice, difference, modifiers, total: difference + modifiers.reduce((sum, modifier) => sum + modifier.value, 0) };
}
/** Each loaded weapon and armor adds 1, as light water adds to a storm roll. */
export function arsenalModifiers(cargo: Gift[] = []) {
  const arsenal = arsenalGifts(cargo), modifiers: SimpleTrialRoll['modifiers'] = [];
  for (const [role, label] of [['weapon', 'Weapons'], ['armor', 'Armor']] as const) {
    const count = arsenal.filter(entry => entry.role === role).length;
    if (count) modifiers.push({ label, value: count });
  }
  return modifiers;
}
export function startSimpleTrial(players: PlayerColor[], cargoOf: (color: PlayerColor) => Gift[] | undefined = () => [], random = randomInt): SimpleTrial {
  return { rolls: Object.fromEntries(players.map(color => [color, simpleTrialRoll([random(1, 7), random(1, 7)], arsenalModifiers(cargoOf(color)))])), passed: [] };
}
/** A dice card changed a roll: both heroes confirm again. */
export function changeSimpleTrialRoll(simple: SimpleTrial, target: PlayerColor, apply: (dice: number[]) => number[]) {
  const roll = simple.rolls[target];
  if (!roll || simple.result) return false;
  simple.rolls[target] = simpleTrialRoll(apply([...roll.dice]), roll.modifiers);
  simple.passed = [];
  return true;
}
/** The higher total wins; equal totals are a draw. */
export function simpleTrialWinner(simple: SimpleTrial, players: PlayerColor[]): PlayerColor | null {
  const [a, b] = players.map(color => simple.rolls[color]?.total ?? 0);
  return a > b ? players[0] : b > a ? players[1] : null;
}
/** A hero confirms the dice. When both have confirmed, the result is final and the loser gives the winner one fame token. */
export function confirmSimpleTrial(room: Room, color: PlayerColor) {
  const meeting = room.game?.trialMeeting, simple = meeting?.simple;
  if (!meeting || !simple || simple.result || !meeting.players.includes(color) || simple.passed.includes(color)) return false;
  simple.passed.push(color);
  if (meeting.players.every(player => simple.passed.includes(player))) {
    const winner = simpleTrialWinner(simple, meeting.players);
    if (winner) giveFameToken(room.game, meeting.players.find(player => player !== winner)!, winner);
    simple.result = { winner };
  }
  return true;
}

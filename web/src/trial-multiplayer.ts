import { random } from './random.ts';
import dice from './combat-dice.json' with { type: 'json' };
import { applyTrialDamage, defeatedTrialCombatants } from './trial-hit-points.ts';
import { canPlayTrialCard, prepareTrialCards, notifyTrialDamage, resolveTrialCards } from './trial-cards.ts';

// Red starter cards: each combatant opens with one of each in hand.
export const trialStarterCards = ['all-out-defense', 'boastful-prayer', 'hurl-spear'];
const starterName = (card: string) => card.split('/').at(-1)!.replace(/^\d+-/, '').replace('.webp', '');
export function createTrial(cards: string[]) {
  const deck = [...cards], hands: string[][] = [[], []];
  for (const name of trialStarterCards) for (const hand of hands) {
    const index = deck.findIndex(card => starterName(card) === name);
    if (index >= 0) hand.push(...deck.splice(index, 1));
  }
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  return { bulwark: undefined as boolean[] | undefined, lionsFury: undefined as boolean[] | undefined, prayerBonus: undefined as boolean[] | undefined, stunned: undefined as boolean[] | undefined, returnCards: undefined as { side: number; card: string; round: number }[] | undefined, drew: [0, 0], pendingRolls: undefined as ({ die: number; faces: any[] }[] | null)[] | undefined, deck, hands, hitPoints: [5, 5], weapon: [0, 0], defense: [0, 0], results: [null, null] as any[], values: null as number[][] | null, badges: null as (string | null)[][] | null, played: [null, null] as (string | null)[], lastPlayed: [null, null] as (string | null)[], acted: [false, false], reviewed: [true, true], round: 1, message: '', outcome: null as string | null, winner: null as number | null, lineage: false, fame: null as { before: number[]; after: number[] } | null, tokens: null as string[][] | null, turn: 0 };
}
export type Trial = ReturnType<typeof createTrial>;
// Multiplayer combatants act in turn; a solo tester (anyOrder) may queue either side first. The dice roll once both have acted.
export function actTrial(game: Trial, side: number, action: string, names: string[], card?: string, anyOrder = false) {
  const acted = game.acted ||= [false, false];
  // After a roll each combatant reviews the result and presses Done before playing again, at their own pace.
  const reviewed = game.reviewed ||= [true, true];
  if (action === 'trial-done') { if (game.outcome || ![0, 1].includes(side) || reviewed[side]) return false; reviewed[side] = true; return true; }
  if (!reviewed[side]) return false;
  if (game.outcome || ![0, 1].includes(side) || acted[side] || (!anyOrder && game.turn !== side) || !['trial-pass', 'trial-play'].includes(action)) return false;
  if (action === 'trial-play') {
    if (!card || !game.hands[side].includes(card) || !canPlayTrialCard(game, side, card)) return false;
    game.hands[side].splice(game.hands[side].indexOf(card), 1); game.played[side] = card;
  }
  // Last round's cards and dice stay revealed until the next round's first move.
  if (!acted[0] && !acted[1]) game.pendingRolls = [null, null];
  acted[side] = true;
  throwDice(game, side);
  if (!acted[0] || !acted[1]) { game.turn = acted[0] ? 1 : 0; return true; }
  game.acted = [false, false];
  rollTrial(game, names);
  return true;
}

/** Roll both combatants' dice, apply the played cards, then deal damage and start the next round. */
export function rollTrial(game: Trial, names: string[]) {
  const messages: string[] = [];
  // Cards drawn from octopus faces this round, shown as face-down cards above each side's dice.
  game.drew = [0, 0];
  const context = prepareTrialCards(game, game.played);
  // All-out Defense returns after the following round has completed.
  game.returnCards ||= [];
  const finishRound = () => {
    for (const entry of game.returnCards || []) if (entry.round <= game.round) game.hands[entry.side].push(entry.card);
    game.returnCards = (game.returnCards || []).filter(entry => entry.round > game.round);
    game.lastPlayed = [...game.played]; game.played = [null, null]; game.turn = 0; game.pendingRolls = [null, null];
  };
  if (context.end || context.noRoll) {
    game.results = [null, null]; game.values = null; game.badges = null;
    game.prayerBonus = game.prayerBonus!.map((bonus, side) => bonus || context.prayer[side]);
    game.message = '';
    if (context.end) {
      // Compare Lineage lets each combatant take one gift from the other once the duel ends.
      game.lineage = context.lineage;
      const [a, b] = game.hitPoints;
      game.outcome = `${context.end}; ${a === b ? 'the duel is a draw' : `${names[a > b ? 0 : 1]} has more hit points`}.`;
    }
    finishRound();
    if (!context.end) game.round++;
    return;
  }
  const defeatedBeforeRoll = context.damage.map((damage, side) => damage > game.hitPoints[side]);
  game.hitPoints = game.hitPoints.map((hp, side) => Math.max(0, hp - context.damage[side]));
  notifyTrialDamage(game, context.damage);
  if (defeatedBeforeRoll.some(Boolean)) {
    game.results = [null, null]; game.values = null; game.badges = null;
    finishRound();
    game.outcome = defeatedBeforeRoll.every(Boolean) ? 'Both heroes are defeated. The trial combat is a draw.' : `${names[defeatedBeforeRoll[0] ? 1 : 0]} wins the trial combat.`;
    game.winner = defeatedBeforeRoll.every(Boolean) ? null : defeatedBeforeRoll[0] ? 1 : 0;
    return;
  }
  game.results = [0, 1].map(s => [game.weapon[s] + 1, game.defense[s] + 4].map((die, kind) => {
    if (context.skip[s][kind]) return { damage: 0, image: 'skipped' };
    // Use the faces thrown when this side moved; roll afresh if a card changed the die or needs more rolls.
    const pool = game.pendingRolls?.[s]?.[kind];
    const rolled = Array.from({ length: context.rolls[s][kind] }, (_, i) => pool && pool.die === die && pool.faces[i] ? pool.faces[i] : rollDie(s, die));
    const selection = context.choice[s][kind];
    const face = selection === 'last' ? rolled[rolled.length - 1] : rolled.reduce((chosen, candidate) => selection === 'lowest' ? (candidate.damage < chosen.damage ? candidate : chosen) : (candidate.damage > chosen.damage ? candidate : chosen));
    if (face.image.includes('broken') && !context.ignoreBreak[s][kind]) { if (kind === 0) game.weapon[s] = Math.min(2, game.weapon[s] + 1); else game.defense[s] = Math.min(2, game.defense[s] + 1); messages.push(`${names[s]}'s ${face.image.replace('broken ', '')} broke`); }
    if (face.image.includes('octopus')) { const drawn = game.deck.shift(); if (drawn) { game.hands[s].push(drawn); game.drew![s]++; } else messages.push(`${names[s]} rolled an octopus; the deck is empty`); }
    return face;
  }));
  game.reviewed = [false, false];
  const values = resolveTrialCards(game, game.played, context).map(pair => pair.map(damage => ({ damage })));
  const defeated = defeatedTrialCombatants(game.hitPoints, values);
  const previousHitPoints = game.hitPoints;
  game.hitPoints = applyTrialDamage(game.hitPoints, values);
  notifyTrialDamage(game, previousHitPoints.map((hp, side) => defeated[side] ? hp + 1 : hp - game.hitPoints[side])); finishRound(); game.message = messages.join(' · ');
  if (defeated.some(Boolean)) { game.outcome = defeated.every(Boolean) ? 'Both heroes are defeated. The trial combat is a draw.' : `${names[defeated[0] ? 1 : 0]} wins the trial combat.`; game.winner = defeated.every(Boolean) ? null : defeated[0] ? 1 : 0; }
  else game.round++;
}

const rollDie = (side: number, die: number) => {
  const color = side ? 'blue' : 'red';
  const shade = die === 1 || die === 4 ? `light ${color}` : die === 3 || die === 6 ? `dark ${color}` : color;
  const faces = dice.filter(face => face.die === die && face.color === shade);
  return faces[Math.floor(random() * faces.length)];
};
/** A side throws its dice as soon as it moves; spare faces cover extra rolls and rerolls. Cards resolve once both sides have moved. */
function throwDice(game: Trial, side: number) {
  game.pendingRolls ||= [null, null];
  game.pendingRolls[side] = [game.weapon[side] + 1, game.defense[side] + 4].map(die => ({ die, faces: Array.from({ length: 4 }, () => rollDie(side, die)) }));
}

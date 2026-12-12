// Combat card effects for trial combat; COMBAT-CARDS.md tracks implementation status.
export type TrialDieFace = { damage: number; image: string; path?: string };
export type TrialCardState = {
  weapon: number[]; defense: number[]; hitPoints: number[];
  results: (TrialDieFace[] | null)[];
  values?: number[][] | null;
  badges?: (string | null)[][] | null;
  bulwark?: boolean[];
  lionsFury?: boolean[];
  prayerBonus?: boolean[];
  stunned?: boolean[];
};
type RollContext = { skip: boolean[][]; ignoreBreak: boolean[][]; damage: number[]; rolls: number[][]; choice: ('best' | 'lowest' | 'last')[][]; labels: (string | null)[][]; stunned: boolean[]; prayer: boolean[]; end: string | null; noRoll: boolean; lineage: boolean };
export type TrialCardEffect = {
  canPlay?: (game: TrialCardState, side: number) => boolean;
  beforeRoll?: (game: TrialCardState, side: number, context: RollContext) => void;
  afterRoll?: (game: TrialCardState, side: number, values: number[][], badges: (string | null)[][]) => void;
  finalizeRoll?: (game: TrialCardState, side: number, values: number[][], badges: (string | null)[][]) => void;
  afterDamage?: (game: TrialCardState, damage: number[]) => void;
  exchange?: (game: TrialCardState, side: number, values: number[][], badges: (string | null)[][]) => void;
};
export const cardSlug = (card: string) => card.split('/').at(-1)!.replace(/^\d+-/, '').replace('.webp', '');
const change = (values: number[][], badges: (string | null)[][], side: number, kind: number, amount: number, label: string) => {
  values[side][kind] += amount; badges[side][kind] = label;
};
const swap = (kind: number, label: string): TrialCardEffect['exchange'] => (_game, _side, values, badges) => {
  [values[0][kind], values[1][kind]] = [values[1][kind], values[0][kind]];
  badges[0][kind] = badges[1][kind] = label;
};
const weaponBonus = (weapon: number, amount: number, label: string): TrialCardEffect => ({
  canPlay: (game, side) => game.weapon[side] === weapon,
  afterRoll: (_game, side, values, badges) => change(values, badges, side, 0, amount, label),
});
const rock = (amount: number): TrialCardEffect => ({
  beforeRoll: (_game, side, context) => { context.skip[side][1] = true; context.skip[1 - side][0] = true; },
  afterRoll: (_game, side, values, badges) => change(values, badges, side, 0, amount, 'Rock'),
});
export const trialCardEffects: Record<string, TrialCardEffect> = {
  'zeus-balance': { beforeRoll: game => { const average = Math.ceil((game.hitPoints[0] + game.hitPoints[1]) / 2); game.hitPoints = [average, average]; } },
  'time-out': { beforeRoll: (game, _side, context) => { game.weapon = [0, 0]; game.defense = [0, 0]; game.hitPoints = game.hitPoints.map(hp => Math.min(5, hp + 1)); context.noRoll = true; } },
  'truce-broken': { beforeRoll: (_game, _side, context) => { context.end = 'The truce ended the duel'; } },
  'nightfall-draw': { canPlay: game => [0, 1].every(side => game.weapon[side] + game.defense[side] >= 3), beforeRoll: (_game, _side, context) => { context.end = 'Nightfall ended the duel'; } },
  'compare-lineage': { beforeRoll: (_game, _side, context) => { context.end = 'Comparing lineage ended the duel'; context.lineage = true; } },
  'divine-mist': { beforeRoll: (_game, _side, context) => { context.end = 'Divine mist ended the duel'; } },
  'new-weapon': { canPlay: (game, side) => game.weapon[side] > 0, beforeRoll: (game, side) => { game.weapon[side] = 0; } },
  'divine-aid': { beforeRoll: (game, side) => { game.hitPoints[side] = Math.min(5, game.hitPoints[side] + 1); } },
  'disarm': { beforeRoll: (game, side, context) => { const target = 1 - side; context.skip[target][0] = true; if (game.weapon[target] < 2) game.weapon[target]++; } },
  'stunned': { beforeRoll: (_game, side, context) => { const target = 1 - side; context.stunned[target] = true; context.rolls[target][1] = 2; context.choice[target][1] = 'lowest'; context.labels[target][1] = 'Stunned'; } },
  'boastful-prayer': { beforeRoll: (game, side, context) => { context.skip[side][0] = true; context.ignoreBreak[side][1] = true; (game.prayerBonus ||= [false, false])[side] = true; } },
  'lion-s-fury': { beforeRoll: (game, side) => { (game.lionsFury ||= [false, false])[side] = true; }, afterDamage: (game, damage) => { if (game.lionsFury) game.lionsFury = game.lionsFury.map((active, side) => active && damage[1 - side] === 0); } },
  'epic-taunt': { beforeRoll: (_game, side, context) => { const target = 1 - side; context.rolls[target][0] = 2; context.choice[target][0] = 'last'; context.labels[target][0] = 'Taunted'; } },
  'hurl-spear': weaponBonus(0, 2, 'Thrown'),
  'vicious-thrust': weaponBonus(0, 1, 'Thrust'),
  'savage-slash': weaponBonus(1, 2, 'Slash'),
  'knife-in-ribs': {
    canPlay: (game, side) => game.weapon[side] === 2,
    afterRoll: (game, side, values, badges) => { if (game.results[side]?.[0].image === 'knife') change(values, badges, side, 0, 3, 'Knife'); },
  },
  'crushing-blow': {
    canPlay: (game, side) => game.weapon[side] === 2,
    afterRoll: (game, side, values, badges) => { if (game.results[side]?.[0].image === 'fist') {
      change(values, badges, side, 0, 1, 'Knockout');
    } },
    finalizeRoll: (game, side, values, badges) => { if (game.results[side]?.[0].image === 'fist') { values[1 - side][1] = 0; badges[1 - side][1] = 'Ignored'; } },
  },
  // Add 3 to any shield die (the printed card): only while the shield is the defense die in use.
  'all-out-defense': {
    canPlay: (game, side) => game.defense[side] === 0,
    afterRoll: (_game, side, values, badges) => change(values, badges, side, 1, 3, 'Shield'),
  },
  'sweat-blinded': { afterRoll: (_game, side, values, badges) => change(values, badges, 1 - side, 0, -2, 'Blinded') },
  'greaves': {
    beforeRoll: (_game, side, context) => { context.ignoreBreak[side][1] = true; },
    afterRoll: (_game, side, values, badges) => change(values, badges, side, 1, 1, 'Greaves'),
  },
  'deflect': { exchange: swap(1, 'Deflected') },
  'first-strike': { exchange: swap(0, 'First Strike') },
  'cheap-shot': { beforeRoll: (_game, side, context) => { context.damage[1 - side]++; } },
  'huge-rock': rock(2),
  'massive-boulder': rock(3),
  'bulwark-of-the-achaeans': {
    beforeRoll: (game, side) => { (game.bulwark ||= [false, false])[side] = true; },
    afterDamage: (game, damage) => { if (game.bulwark) game.bulwark = game.bulwark.map((active, side) => active && damage[side] === 0); },
  },
};
export const implementedTrialCards = new Set(Object.keys(trialCardEffects));
export function canPlayTrialCard(game: TrialCardState, side: number, card: string) {
  return trialCardEffects[cardSlug(card)]?.canPlay?.(game, side) ?? true;
}
export function prepareTrialCards(game: TrialCardState, played: (string | null)[]) {
  const context: RollContext = { skip: [[false, false], [false, false]], ignoreBreak: [[false, false], [false, false]], damage: [0, 0], rolls: [[1, 1], [1, 1]], choice: [['best', 'best'], ['best', 'best']], labels: [[null, null], [null, null]], stunned: [false, false], prayer: [...(game.prayerBonus || [false, false])], end: null, noRoll: false, lineage: false };
  game.prayerBonus = [false, false];
  game.stunned = context.stunned;
  played.forEach((card, side) => { if (card) trialCardEffects[cardSlug(card)]?.beforeRoll?.(game, side, context); });
  for (let side = 0; side < 2; side++) if (game.lionsFury?.[side]) { if (context.choice[side][0] === 'last') context.rolls[side][0] = 4; else { context.rolls[side][0] = 3; context.choice[side][0] = 'best'; context.labels[side][0] = 'Fury'; } }
  return context;
}
export type TrialCardPreview = { dice: (string | null)[][]; hitPoints: (number | null)[]; dieChanges: (string | null)[][]; note: string | null };
/** What playing a card would change before the dice are known: per-die labels, hit points, die swaps, and duel-ending notes. */
export function previewTrialCard(game: TrialCardState, side: number, card: string): TrialCardPreview {
  const played: (string | null)[] = [null, null]; played[side] = card;
  // Every attack-die image a conditional card checks for, so its bonus shows whichever face it needs.
  const simulate = (cards: (string | null)[], image: string) => {
    const copy: TrialCardState = JSON.parse(JSON.stringify({ weapon: game.weapon, defense: game.defense, hitPoints: game.hitPoints, bulwark: game.bulwark, lionsFury: game.lionsFury, prayerBonus: game.prayerBonus, stunned: game.stunned, results: [null, null] }));
    const context = prepareTrialCards(copy, cards);
    copy.results = [0, 1].map(s => [0, 1].map(kind => ({ damage: context.skip[s][kind] ? 0 : 10, image: context.skip[s][kind] ? 'skipped' : kind === 0 ? image : '' })));
    resolveTrialCards(copy, cards, context);
    return { copy, context };
  };
  const dice: (string | null)[][] = [[null, null], [null, null]];
  let after = simulate(played, '');
  for (const image of ['knife', 'fist']) {
    const base = simulate([null, null], image), next = simulate(played, image);
    after = next;
    for (let s = 0; s < 2; s++) for (let kind = 0; kind < 2; kind++) {
      if (dice[s][kind]) continue;
      const before = base.copy.values![s][kind], value = next.copy.values![s][kind], badge = next.copy.badges![s][kind];
      if (value === before && badge === base.copy.badges![s][kind]) continue;
      const delta = value - before;
      dice[s][kind] = value === 0 && before > 0 ? (badge || 'Ignored') : `${badge || 'Modified'}${delta ? ` ${delta > 0 ? '+' : ''}${delta}` : ''}`;
    }
    for (let s = 0; s < 2; s++) for (let kind = 0; kind < 2; kind++) if (!dice[s][kind] && next.context.rolls[s][kind] > 1 && next.context.labels[s][kind]) dice[s][kind] = next.context.labels[s][kind];
  }
  const { copy, context } = after;
  const hitPoints = [0, 1].map(s => { const hp = Math.max(0, copy.hitPoints[s] - context.damage[s]); return hp === game.hitPoints[s] ? null : hp; });
  const dieChanges = [0, 1].map(s => [copy.weapon[s] - game.weapon[s], copy.defense[s] - game.defense[s]].map(change => change > 0 ? 'Breaks' : change < 0 ? 'Restored' : null));
  return { dice, hitPoints, dieChanges, note: context.end || (context.noRoll ? 'No dice are rolled this round' : null) };
}
export function notifyTrialDamage(game: TrialCardState, damage: number[]) {
  Object.values(trialCardEffects).forEach(effect => effect.afterDamage?.(game, damage));
}
export function resolveTrialCards(game: TrialCardState, played: (string | null)[], context?: RollContext) {
  const values = game.results.map(faces => faces!.map(face => face.damage));
  const badges: (string | null)[][] = [[null, null], [null, null]];
  for (let side = 0; side < 2; side++) {
    for (let kind = 0; kind < 2; kind++) if (game.results[side]?.[kind].image === 'skipped') badges[side][kind] = 'Skipped';
    if (context?.prayer[side]) change(values, badges, side, 0, 2, 'Prayer');
    for (let kind = 0; kind < 2; kind++) if (context?.labels[side][kind] && game.results[side]?.[kind].image !== 'skipped') badges[side][kind] = context.labels[side][kind];
    if (game.bulwark?.[side]) change(values, badges, 1 - side, 0, -1, 'Bulwark');
  }
  played.forEach((card, side) => { if (card) trialCardEffects[cardSlug(card)]?.afterRoll?.(game, side, values, badges); });
  // Exchanges use the fully modified values and resolve in side order.
  played.forEach((card, side) => { if (card) trialCardEffects[cardSlug(card)]?.exchange?.(game, side, values, badges); });
  played.forEach((card, side) => { if (card) trialCardEffects[cardSlug(card)]?.finalizeRoll?.(game, side, values, badges); });
  for (let side = 0; side < 2; side++) for (let kind = 0; kind < 2; kind++) {
    if (game.results[side]?.[kind].image === 'skipped') { values[side][kind] = 0; badges[side][kind] = 'Skipped'; }
  }
  game.values = values.map(pair => pair.map(value => Math.max(0, value)));
  game.badges = badges;
  return game.values;
}

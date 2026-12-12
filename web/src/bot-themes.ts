/**
 * Bot theme cards (feature "themeCards" in src/bot-config.ts).
 * Level 0: never play theme cards; pass every response window; keep the first seven cards.
 * Level 1: play cards that help the bot at once: Fair Wind and Repairs at Sea in its Voyage card window,
 *   Dioskouroi and Sea God against its own storm, Master Shipwork at a repair palace, diplomacy bonus cards,
 *   Oracle draws (Kothar, Kinyras, Bird Omen). Discard the cards it has the least use for.
 * Level 2: also use dice cards on its own rolls and against a rival's alliance roll, answer response windows
 *   (Will of Zeus against a card aimed at it, Storm Reverses, Begging Off) and play targeted cards at the
 *   leading rival (Intercept, Leviathan, Inside Information).
 * Each candidate is checked here first, so the server rarely rejects one: each rejected candidate costs a snapshot.
 * Every play spends a card, so no choice can repeat forever.
 */
import type { Game, Palace, PlayerColor, Room, RoomAction, StormEncounter } from '../contracts.ts';
import { isThemePlayable, themeCardName, diceScheduleAvailable, regionalOracleDrawAvailable, shiftingWindAvailable } from './theme-implementation.ts';
import { awaitingResponse, fairWindPlayable, interVoyageWindow, turnOrder, voyageCardWindow } from './game-state.ts';
import { palaces, openToActiveShip, hasSeaGodDestination } from './palaces.ts';
import { canRepairAtPalace } from './palace-gifts.ts';
import { interceptLocations } from './intercept.ts';
import { leviathanTargets } from './leviathan.ts';
import { nextStormSite } from './storm-cycle.ts';
import { seaAt } from './sea-geometry.ts';
import { shipWater } from './storm-resolution.ts';
import { playerFame } from './fame.ts';
import { distance, palaceNode, shipNode } from './bot-pathing.ts';

const HAND_LIMIT = 7;
/** How much the bot wants to keep each card at a level. Cards it never plays are worth 0. */
const cardValues: Record<number, Record<string, number>> = {
  1: {'sea-god': 9, 'fair-wind-and-smooth-seas': 8, 'dioskouroi': 8, 'master-shipwork': 8, 'repairs-at-sea': 7, 'diplomatic-marriage': 6,
    'kothar': 6, 'kinyras': 6, 'a-caution-to-all': 5, 'bird-omen': 4},
  2: {'sea-god': 9, 'will-of-zeus': 9, 'fair-wind-and-smooth-seas': 8, 'dioskouroi': 8, 'master-shipwork': 8, 'repairs-at-sea': 7, 'kothar': 7, 'kinyras': 7,
    'divine-patroness': 6, 'diplomatic-marriage': 6, 'storm-reverses': 6, 'intercept': 5, 'a-caution-to-all': 5, 'bird-omen': 4, 'leviathan': 4,
    'inside-information': 4, 'begging-off': 4},
};
export function themeCardValue(card: string, level: number) {
  if (!isThemePlayable(card)) return -1;
  return cardValues[Math.min(level, 2)]?.[themeCardName(card) ?? ''] ?? 0;
}
const held = (hand: string[], ...names: string[]) => hand.filter(card => isThemePlayable(card) && names.includes(themeCardName(card) ?? ''));
const play = (path: string | undefined, extra: Partial<RoomAction> = {}): RoomAction[] => path ? [{type: 'play-theme', path, ...extra} as RoomAction] : [];
const damageAboard = (room: Room, color: PlayerColor) => room.game!.players[color].cargo.filter(gift => gift.kind === 'damage' && gift.slot).length;

// Dice cards change one die. Will of Zeus moves it two faces, Divine Patroness one; Kothar and Kinyras reroll it.
type DiceOption = {path: string; index: number; delta: number; dice: number[]};
const wrapFace = (face: number, delta: number) => ((face - 1 + delta) % 6 + 6) % 6 + 1;
function diceOptions(hand: string[], dice: number[]): DiceOption[] {
  const options: DiceOption[] = [];
  // The weakest card comes first, so the bot keeps Will of Zeus for when only it works.
  for (const path of [...held(hand, 'divine-patroness'), ...held(hand, 'will-of-zeus')]) {
    const step = themeCardName(path) === 'will-of-zeus' ? 2 : 1;
    for (const index of [0, 1]) for (const delta of [step, -step]) {
      const next = [...dice]; next[index] = wrapFace(next[index], delta);
      options.push({path, index, delta, dice: next});
    }
  }
  return options;
}
// A reroll is a gamble: use it only when the result is a loss as it stands. Reroll the die nearer the middle.
function rerollOption(hand: string[], dice: number[]): DiceOption | undefined {
  const path = held(hand, 'kothar', 'kinyras')[0];
  return path ? {path, index: Math.abs(dice[0] - 3.5) <= Math.abs(dice[1] - 3.5) ? 0 : 1, delta: 0, dice} : undefined;
}
const diceAction = (option: DiceOption, target: PlayerColor): RoomAction => ({type: 'play-dice-theme', path: option.path, target, index: option.index, delta: option.delta} as RoomAction);
const modifierSum = (modifiers: {value: number}[] | undefined) => (modifiers || []).reduce((sum, m) => sum + m.value, 0);

/** The storm this hero is resolving now, if it is a real storm (not Leviathan or Intercept). */
function ownStorm(game: Game, color: PlayerColor): StormEncounter | undefined {
  const group = game.stormGroup;
  const encounter = group ? (group.stage === 'preparing' && !group.leviathan && !group.intercept ? group.players[color] : undefined) : game.activePlayer === color ? game.stormEncounter ?? undefined : undefined;
  return encounter && !encounter.source ? encounter : undefined;
}

/** Cards against this hero's own storm: fewer tokens means less damage and fewer sweeps. */
function stormCards(room: Room, color: PlayerColor, level: number): RoomAction[] {
  const game = room.game!, hand = game.players[color].themeHand, encounter = ownStorm(game, color);
  if (!encounter || encounter.stage !== 'result' || !encounter.roll) return [];
  const tokens = encounter.tokens?.length ?? encounter.roll.total;
  if (!tokens) return [];
  // Sea God cancels the whole result; save it for a bad storm.
  if (tokens >= 3) {
    const seaGod = held(hand, 'sea-god')[0];
    if (seaGod && hasSeaGodDestination(room,color)) return play(seaGod);
  }
  if (level >= 2 && diceScheduleAvailable(game) && !game.diceResponse?.passed.includes(color)) {
    const mods = modifierSum(encounter.roll.modifiers), total = (dice: number[]) => Math.max(0, Math.abs(dice[0] - dice[1]) + mods);
    const best = diceOptions(hand, encounter.roll.dice).filter(option => total(option.dice) < encounter.roll!.total)
      .sort((a, b) => total(a.dice) - total(b.dice) || themeCardValue(a.path, level) - themeCardValue(b.path, level))[0];
    if (best) return [diceAction(best, color)];
  }
  if (encounter.roll.total >= 1) { const dioskouroi = held(hand, 'dioskouroi')[0]; if (dioskouroi) return play(dioskouroi); }
  return [];
}

/** After Sea God, the ship goes to a palace: one it has not visited, then the nearest. */
function seaGodPalaces(room: Room, color: PlayerColor): RoomAction[] {
  const game = room.game!, encounter = game.stormGroup ? game.stormGroup.players[color] : game.activePlayer === color ? game.stormEncounter : undefined;
  if (encounter?.stage !== 'sea-god') return [];
  const local = {...room, game: {...game, activePlayer: color}} as Room, here = shipNode(room, color), player = game.players[color];
  const score = (palace: Palace) => (player.visitedPalaces?.includes(palace.id) ? 1e6 : 0) + (here && palaceNode(palace) ? distance(here, palaceNode(palace)!) : 0);
  return palaces.filter(palace => palace.id !== 'thebes' && openToActiveShip(local, palace)).sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))
    .map(palace => ({type: 'choose-sea-god-palace', palaceId: palace.id} as RoomAction));
}

/** Diplomacy bonus cards before the roll, and (level 2) dice cards after a failed roll. */
function diplomacyCards(room: Room, color: PlayerColor, level: number): RoomAction[] {
  const game = room.game!, hand = game.players[color].themeHand, attempt = game.diplomacy;
  if (game.activePlayer !== color || game.phase !== 'hospitality' || game.encounterStep !== 'hosting' || game.palaceChoice !== 'diplomacy' || !attempt || attempt.automatic || attempt.beggedOff) return [];
  if (!attempt.roll) return [...play(held(hand, 'diplomatic-marriage')[0]), ...play(held(hand, 'a-caution-to-all')[0])].slice(0, 1);
  if (level < 2 || attempt.success || attempt.heroGiftsDrawn || !diceScheduleAvailable(game) || game.diceResponse?.passed.includes(color)) return [];
  const target = (attempt.rank ?? 0) * 2, mods = modifierSum(attempt.roll.modifiers);
  const win = diceOptions(hand, attempt.roll.dice).find(option => Math.abs(option.dice[0] - option.dice[1]) + mods > target);
  const option = win ?? rerollOption(hand, attempt.roll.dice);
  return option ? [diceAction(option, color)] : [];
}

/** Level 2: in a dice window, turn a rival's won alliance roll into a loss. */
function rivalDiceCards(room: Room, color: PlayerColor): RoomAction[] {
  const game = room.game!, hand = game.players[color].themeHand, attempt = game.diplomacy, rival = game.activePlayer;
  if (rival === color || !awaitingResponse(game.diceResponse, color) || game.palaceChoice !== 'diplomacy' || !attempt?.roll || !attempt.success || !diceScheduleAvailable(game)) return [];
  const target = (attempt.rank ?? 0) * 2, mods = modifierSum(attempt.roll.modifiers);
  const lose = diceOptions(hand, attempt.roll.dice).find(option => Math.abs(option.dice[0] - option.dice[1]) + mods <= target);
  const option = lose ?? rerollOption(hand, attempt.roll.dice);
  return option ? [diceAction(option, rival)] : [];
}

/** Whether the storm at this site would catch the ship. */
function stormHits(room: Room, color: PlayerColor, site: {x: number; y: number}) {
  const player = room.game!.players[color], position = room.pieces?.[color], sea = seaAt(site);
  return !!sea && !!position && !player.shipwrecked && !player.encounterPalace && shipWater(position, sea)?.sea === sea;
}

/** Level 2 answers to other players: Will of Zeus, Storm Reverses and Begging Off. */
function responseCards(room: Room, color: PlayerColor): RoomAction[] {
  const game = room.game!, hand = game.players[color].themeHand;
  const zeus = game.zeusResponse;
  if (zeus) {
    if (zeus.acknowledgment || !awaitingResponse(zeus, color) || !held(hand, 'will-of-zeus').length) return [];
    const action = zeus.action as RoomAction & {target?: string};
    const aimed = zeus.actor !== color && (['play-intercept', 'play-leviathan', 'play-trickery', 'play-inside-information', 'play-untimely-loss', 'play-man-overboard'].includes(action.type) && action.target === color
      || action.type === 'cancel-with-zeus' && zeus.parent?.actor === color);
    return aimed ? [{type: 'cancel-with-zeus'} as RoomAction] : [];
  }
  const storm = game.stormResponse;
  if (storm && !storm.playedCard && awaitingResponse(storm, color) && room.storm) {
    const reversed = !!game.stormReversed;
    if (stormHits(room, color, nextStormSite(room.storm, reversed)) && !stormHits(room, color, nextStormSite(room.storm, !reversed))) return play(held(hand, 'storm-reverses')[0]);
    return [];
  }
  const begging = game.beggingResponse;
  if (begging && begging.actor !== color && awaitingResponse(begging, color)) return play(held(hand, 'begging-off')[0]);
  return [];
}

/** Rivals, the one with the most fame first. */
function rivals(room: Room, color: PlayerColor) {
  const fame = (other: PlayerColor) => { try { return playerFame(room, other, false); } catch { return 0; } };
  return turnOrder(room.game!).filter(other => other !== color && !room.game!.players[other]?.exitedBoard)
    .map(other => ({color: other, fame: fame(other)})).sort((a, b) => b.fame - a.fame || a.color.localeCompare(b.color)).map(entry => entry.color);
}

/** Level 2: attack the leading rival at sea in the bot's own voyage window. */
function attackCards(room: Room, color: PlayerColor): RoomAction[] {
  const game = room.game!, hand = game.players[color].themeHand;
  // Theme storms allow no swept faces, so a ship already full of damage can be left with damage that fits nowhere. Leave such ships alone.
  const lightlyDamaged = (other: PlayerColor) => damageAboard(room, other) <= 1;
  if (game.activePlayer !== color || !interVoyageWindow(game) || game.stormEncounter || game.stormGroup || game.stormResponse || game.helenLook) return [];
  const intercept = held(hand, 'intercept')[0];
  if (intercept) {
    // Rivals with gifts aboard; an allied palace takes the plunder, a higher rank does more damage.
    const gifts = (other: PlayerColor) => game.players[other].cargo.filter(gift => gift.slot && gift.kind !== 'damage' && gift.kind !== 'expert').length;
    for (const target of rivals(room, color).filter(other => gifts(other) > 0 && lightlyDamaged(other))) {
      const allied = (id: string) => !!game.alliances?.[id]?.includes(color);
      const location = [...interceptLocations(room, color, target)].sort((a, b) => Number(allied(b.id)) - Number(allied(a.id)) || (b.rank ?? 0) - (a.rank ?? 0) || a.id.localeCompare(b.id))[0];
      if (location) return [{type: 'play-intercept', path: intercept, target, palaceId: location.id} as RoomAction];
    }
  }
  const leviathan = held(hand, 'leviathan')[0];
  if (leviathan) {
    const targets = leviathanTargets(room);
    const target = rivals(room, color).find(other => targets.includes(other) && lightlyDamaged(other));
    if (target) return [{type: 'play-leviathan', path: leviathan, target} as RoomAction];
  }
  return [];
}

/** Oracle step cards: more cards (Kothar, Kinyras, Bird Omen) and, at level 2, Inside Information. */
function oracleCards(room: Room, color: PlayerColor, level: number): RoomAction[] {
  const game = room.game!, hand = game.players[color].themeHand;
  if (game.activePlayer !== color || game.phase !== 'hospitality' || game.encounterStep !== 'oracle' || game.helenLook || game.stormEncounter || game.stormGroup || game.insideInformation || hand.length > HAND_LIMIT) return [];
  const draw = held(hand, 'kothar', 'kinyras').find(card => regionalOracleDrawAvailable(card, game));
  if (draw) return play(draw);
  const omen = held(hand, 'bird-omen')[0];
  const junk = omen ? hand.filter(card => card !== omen && themeCardValue(card, level) <= 0) : [];
  if (omen && junk.length) return [{type: 'play-bird-omen', path: omen, cards: junk} as RoomAction];
  const inside = level >= 2 ? held(hand, 'inside-information')[0] : undefined;
  if (inside) {
    const target = rivals(room, color).filter(other => game.players[other].themeHand?.length).sort((a, b) => game.players[b].themeHand.length - game.players[a].themeHand.length)[0];
    if (target) return [{type: 'play-inside-information', path: inside, target} as RoomAction];
  }
  return [];
}

/** Theme card plays tried before anything else, including before passing a response window. Level 0 plays none. */
export function themeActions(room: Room, color: PlayerColor, level: number): RoomAction[] {
  const game = room.game, player = game?.players?.[color];
  if (level < 1 || !game || !player || !room.decks?.theme) return [];
  const hand = player.themeHand || [];
  // Inside Information: take the rival's best card rather than the first.
  const pending = game.insideInformation;
  if (pending?.actor === color) {
    const other = game.players[pending.target]?.themeHand || [];
    const best = other.map((card, index) => ({index, value: themeCardValue(card, level)})).sort((a, b) => b.value - a.value || a.index - b.index)[0];
    return best ? [{type: 'take-inside-information', index: best.index} as RoomAction] : [];
  }
  // A Sea God result waits for a palace whether or not the bot holds more cards.
  const seaGod = seaGodPalaces(room, color);
  if (seaGod.length) return seaGod;
  if (!hand.length || game.helenLook) return [];
  if (level >= 2) {
    const answers = responseCards(room, color);
    if (answers.length) return answers;
    const rival = rivalDiceCards(room, color);
    if (rival.length) return rival;
  }
  // Other windows belong to someone else: wait for them.
  if (game.zeusResponse || game.stormResponse || game.beggingResponse || game.soloStormResponse) return [];
  const storm = stormCards(room, color, level);
  if (storm.length) return storm;
  if (game.stormEncounter || game.stormGroup || game.activePlayer !== color || hand.length > HAND_LIMIT) return [];
  const actions: RoomAction[] = [];
  if (voyageCardWindow(game)) {
    // Fair Wind speeds the rest of the voyage and keeps storms off this ship.
    if (fairWindPlayable(game, color)) actions.push(...play(held(hand, 'fair-wind-and-smooth-seas')[0]));
  }
  if (!game.seaRepair && shiftingWindAvailable(game) && damageAboard(room, color)) actions.push(...play(held(hand, 'repairs-at-sea')[0]));
  if (level >= 2 && !actions.length) actions.push(...attackCards(room, color));
  if (game.phase === 'end' && game.roundPhase !== 'voyage' && !game.arrivalDrawsPending && !player.masterShipwork && damageAboard(room, color) && palaces.some(palace => canRepairAtPalace(room, palace, color)))
    actions.push(...play(held(hand, 'master-shipwork')[0]));
  actions.push(...diplomacyCards(room, color, level), ...oracleCards(room, color, level));
  return actions.slice(0, 2);
}
/** The cards to discard down to the hand limit. Level 0 keeps the first seven; higher levels drop the least useful. */
export function themeDiscards(room: Room, color: PlayerColor, level: number): string[] {
  const hand = room.game!.players[color].themeHand;
  if (level < 1) return hand.slice(7);
  const ranked = hand.map((card, index) => ({card, index, value: themeCardValue(card, level)})).sort((a, b) => a.value - b.value || b.index - a.index);
  return ranked.slice(0, Math.max(0, hand.length - HAND_LIMIT)).map(entry => entry.card);
}

/**
 * Candidate actions for one seat: every action type a player can send, with its parameters
 * filled from the room (cards in hand, gifts aboard, reachable nodes, targets).
 *
 * The list is a superset: sim.ts tries each candidate on a copy of the room and keeps those the
 * rules accept (SimGame.legalActions). Parameters that combine without limit (gift payments,
 * cargo layouts, Helen moves) are sampled: none, each one, each pair, and the bots' own choices.
 * Admin, board sandbox and display-only actions are left out.
 */
import type { Gift, PlayerColor, Room, RoomAction, Seat } from '../contracts.ts';
import { availableHeroes } from './hero-selection.ts';
import { palaces } from './palaces.ts';
import { atPalace } from './palace-gifts.ts';
import { giftSlots } from './ship-slots.ts';
import { reachableFor, voyageCardById } from './voyage.ts';
import { canMoveShip } from './turn-game.ts';
import { themeCardName } from './theme-implementation.ts';
import { allianceCard } from './alliance-payment.ts';
import { interceptLocations } from './intercept.ts';
import { leviathanTargets } from './leviathan.ts';
import { teukrosPayments } from './news-from-teukros.ts';
import { botActions } from './bot.ts';
import { botPreset } from './bot-config.ts';
import { cloneData } from './room-history.ts';
import type { Game } from '../contracts.ts';
import { needsThemeDiscard } from './theme-cards.ts';
import { themeSchedule } from './turn-game.ts';
import { diceScheduleAvailable, isThemeCard, sackPalaceScheduleAvailable, themeScheduleOptions } from './theme-implementation.ts';
import { cargoLoading } from './gift-actions.ts';
import { sittingOut, awaitingResponse, interVoyageWindow, turnOrder, upkeepCanAct, upkeepTradeWindow, voyageFinishing } from './game-state.ts';
import { hasExpert } from './experts.ts';
import { canRepairWithRope } from './gift-stacks.ts';

/** Actions with no parameters. The rules reject those that do not apply now. */
const plainActions = [
  'begin-game', 'finish-starting-cargo', 'play-starting-master-shipwork', 'finish-helen-year', 'finish-upkeep', 'cancel-upkeep-trade',
  'finish-pre-voyage', 'finish-inter-voyage', 'skip-inter-voyage', 'accept-handoff', 'discard-voyage', 'finish-voyage', 'draw-arrival-themes',
  'continue-zeus-cancellation', 'pass-zeus-response', 'pass-dice-response', 'pass-solo-storm-response', 'pass-storm-response', 'pass-begging-response', 'continue-storm-card',
  'roll-storm', 'advance-storm', 'finish-storm-cargo', 'finish-shipwreck', 'finish-storm', 'finish-storm-arrival', 'finish-sea-repair',
  'draw-hospitality', 'draw-hospitality-gifts', 'roll-warrior-poet', 'apply-hostage-damage', 'roll-waylaid', 'apply-waylaid-damage', 'depart-port', 'finish-loading-gifts', 'finish-hospitality',
  'finish-diplomacy', 'draw-sack-gifts', 'load-sack-damage', 'finish-sack', 'use-asaminthos', 'finish-elite-merchant',
  'finish-helen-look', 'use-fugitive-diviner', 'swap-helens', 'finish-encounter', 'finish-helen-and-continue',
  'draw-repair-delay', 'next-turn', 'auto-merge-gifts', 'trial-continue', 'trial-finish-spoils', 'trial-pass', 'trial-done',
];
/** Actions an agent is not offered: display-only, or a private reveal. */
const hidden = new Set(['reorder-hand', 'preview-oracle-payment', 'reveal-helens']);
/** Actions whose parameters the lists only sample (payments, card choices, cargo layouts): the bots propose more of them. */
const sampled = ['discard-excess-themes', 'play-bird-omen', 'play-hermes', 'play-sea-peoples-raid', 'play-news-from-teukros', 'exchange-elite-merchant', 'propose-upkeep-trade',
  'roll-diplomacy', 'pay-alliance-card', 'choose-oracle', 'pay-hostage', 'dedicate-gift', 'finish-intercept-plunder', 'move-cargo', 'flip-cargo', 'stack-gifts', 'split-gift', 'transfer-cargo',
  'move-upkeep-gift', 'trade-upkeep-gift', 'cancel-with-zeus', 'play-intercept'];
/** Actions that only rearrange a hero's cargo. */
export const cargoMoves = new Set(['move-cargo', 'flip-cargo', 'stack-gifts', 'split-gift', 'transfer-cargo', 'auto-merge-gifts']);
const pairs = <T,>(items: T[]) => items.flatMap((a, i) => items.slice(i + 1).map(b => [a, b]));
/** Gift payments: none, each gift, each pair of gifts. */
const payments = (ids: string[]) => [[], ...ids.map(id => [id]), ...pairs(ids)];
function combinations<T>(items: T[], size: number, limit = 200): T[][] {
  const result: T[][] = [];
  const pick = (start: number, chosen: T[]) => {
    if (result.length >= limit) return;
    if (chosen.length === size) { result.push(chosen); return; }
    for (let i = start; i < items.length; i++) pick(i + 1, [...chosen, items[i]]);
  };
  pick(0, []);
  return result;
}
const ids = (gifts: Gift[] | undefined, match: (gift: Gift) => boolean = () => true) => (gifts || []).filter(match).map(gift => gift.id!).filter(Boolean);
// The bots of the lowest and highest levels propose the parameters that are hard to enumerate.
// Pathing stays at level 0: the reachable nodes are listed above, and planning routes is slow.
const simpleBot = botPreset(0), fullBot = {...botPreset(4), pathing: 0};

/**
 * Candidates that the rules surely accept when possibleNow keeps them, so the simulator need not try them.
 * Only candidateActions adds to it, and only for actions it made itself (never for the bots' proposals).
 */
export const surelyLegal = new WeakSet<RoomAction>();
/** The storm may still move before the active ship (turn-game.ts stormOrderPending and chooseStormOrder). */
function stormOrderOpen(room: Room) {
  const game = room.game!, color = game.activePlayer, player = game.players[color], path = room.voyageInPlay?.[color];
  return game.phase === 'voyage' && game.voyageStage !== 'select' && game.voyageStage !== 'inter-voyage' && !!player && !player.encounterPalace
    && !!voyageCardById(room.voyages?.[color])?.storm && !game.doldrums && !player.fairWind && !player.stormChoice && player.preappliedStormPath !== path;
}
/** Every candidate action for the seat at seatIndex, without duplicates. */
/**
 * all: list every action type in every phase, without the checks that skip those that cannot apply now.
 * cargo: false leaves out the moves that only rearrange cargo (cargoMoves).
 */
export function candidateActions(room: Room, seatIndex: number, {all = false, cargo: withCargo = true, bots = true} = {}): RoomAction[] {
  const seat = room.lobby?.seats[seatIndex] as Seat;
  const actions: RoomAction[] = [];
  const add = (...list: RoomAction[]) => actions.push(...list);
  const selection = room.lobby?.heroSelection;
  if (selection) {
    for (const hero of availableHeroes(selection)) add({type: 'pick-hero', hero});
    return unique(actions);
  }
  const game = room.game, color = seat?.color as PlayerColor, player = game?.players?.[color];
  if (!game || !player || player.exitedBoard || game.phase === 'complete') return [];
  const others = (Object.keys(game.players) as PlayerColor[]).filter(other => other !== color);
  const everyone = Object.keys(game.players) as PlayerColor[];
  const cargo = player.cargo || [], cargoIds = ids(cargo), aboard = ids(cargo, gift => !!gift.slot && gift.kind !== 'damage');
  const damage = ids(cargo, gift => gift.kind === 'damage');
  const slots: (string | null)[] = [...giftSlots.map(slot => slot.id), null];
  const helenIds = (game.helens || []).map(token => token.id).filter(Boolean) as string[];
  const dockedAt = palaces.filter(palace => atPalace(room.pieces?.[color], palace));
  const palaceGiftIds = (palaceIds: string[]) => Object.entries(room.boardGifts || {}).filter(([, gift]) => palaces.some(palace => palaceIds.includes(palace.id) && atPalace(gift, palace))).map(([id]) => id);

  for (const type of plainActions) if (withCargo || type !== 'auto-merge-gifts') add({type} as RoomAction);
  // Cheap checks skip families of actions that cannot apply now; legalActions({exact}) lists them all to test this.
  const encounter = all || game.phase === 'hospitality' || game.phase === 'end' || !!game.helenLook;
  if (all || game.interceptPlunder) add({type: 'finish-intercept-plunder', giftIds: []}, ...cargoIds.map(id => ({type: 'finish-intercept-plunder', giftIds: [id]} as RoomAction)));

  // Upkeep: trades with allies and the palace the ship is at.
  if (game.phase === 'upkeep') {
    const local = [...cargoIds, ...palaceGiftIds(dockedAt.map(palace => palace.id))];
    for (const palace of palaces) for (const choice of ['stored', 'circulating']) add({type: 'move-all-upkeep-gifts', palaceId: palace.id, choice} as RoomAction);
    for (const id of local) {
      add({type: 'flip-upkeep-gift', id} as RoomAction);
      for (const slot of [...slots, 'stored', 'circulating']) add({type: 'move-upkeep-gift', id, slot} as RoomAction);
      for (const palace of palaces) add({type: 'trade-upkeep-gift', id, palaceId: palace.id} as RoomAction);
    }
    add({type: 'answer-upkeep-trade', choice: 'accept'} as RoomAction, {type: 'answer-upkeep-trade', choice: 'decline'} as RoomAction);
  }

  // Voyage cards and ship movement.
  for (const path of player.voyageHand || []) add({type: 'commit-voyage', path} as RoomAction, {type: 'play-voyage', path} as RoomAction);
  for (const rotation of [-90, 0, 90]) add({type: 'rotate-voyage', rotation} as RoomAction);
  if (game.phase === 'voyage' && room.voyages?.[color]) {
    // A move to a reachable node, or a storm order, is accepted whenever the step allows it (see possibleNow).
    const moving = !all && color === game.activePlayer && canMoveShip(room), ordering = !all && stormOrderOpen(room);
    const sure = (when: boolean, action: RoomAction) => { if (when) surelyLegal.add(action); add(action); };
    // Without them the rules reject these moves, so the fast list leaves them out.
    if (all || moving || ordering) for (const node of reachableFor(room, color)) {
      if (all || moving) sure(moving, {type: 'move-ship', ship: color, node: node.id} as RoomAction);
      if (all || ordering) for (const choice of ['before', 'after']) sure(ordering, {type: 'choose-storm-order', choice, node: node.id} as RoomAction);
    }
    if (all || ordering) for (const choice of ['before', 'after']) sure(ordering, {type: 'choose-storm-order', choice} as RoomAction);
  }
  if (all || game.stormEncounter || game.stormGroup) for (const palace of palaces) add({type: 'choose-sea-god-palace', palaceId: palace.id} as RoomAction);

  // Cargo: load, unload, flip, stack, split and repair.
  if (withCargo) for (const direction of ['take', 'dump']) add({type: 'transfer-cargo', direction} as RoomAction);
  for (const id of cargoIds) {
    if (withCargo) {
      add({type: 'flip-cargo', id} as RoomAction, {type: 'split-gift', id} as RoomAction);
      for (const slot of slots) add({type: 'move-cargo', id, slot} as RoomAction);
      for (const targetId of cargoIds) if (targetId !== id) add({type: 'stack-gifts', id, targetId} as RoomAction);
    }
    for (const targetId of damage) if (targetId !== id) add({type: 'repair-with-rope', id, targetId} as RoomAction);
  }
  for (const damageId of damage) add({type: 'select-sea-repair', damageId} as RoomAction);
  // Rats are repaired too, so every gift aboard is a repair target.
  if (all || game.phase === 'end') for (const damageId of cargoIds) add({type: 'repair-ship', damageId} as RoomAction);

  // Encounters at a palace.
  if (encounter) {
  for (const choice of ['stay-outside', 'hospitality', 'diplomacy', 'sack']) add({type: 'choose-palace-action', choice} as RoomAction);
  for (const giftIds of payments(aboard)) {
    add({type: 'roll-diplomacy', giftIds} as RoomAction, {type: 'pay-hostage', giftIds} as RoomAction, {type: 'dedicate-gift', giftIds} as RoomAction);
    for (const choice of ['look', 'theme']) add({type: 'choose-oracle', choice, giftIds} as RoomAction);
  }
  for (const giftIds of [[], ...aboard.map(id => [id])]) add({type: 'roll-sack', giftIds} as RoomAction);
  // A paid alliance card has left the hand; its payment can still be taken back.
  for (const payment of game.diplomacy?.alliancePayments || []) add({type: 'undo-alliance-payment', path: payment.card} as RoomAction);
  for (const choice of ['cancel', 'gifts', 'damage']) add({type: 'choose-hostage', choice} as RoomAction);
  for (const choice of ['themes', 'helens']) add({type: 'choose-useful-contact', choice} as RoomAction);
  add({type: 'choose-kothars-gift', choice: 'draw'} as RoomAction, ...(room.decks?.theme?.discard || []).map(choice => ({type: 'choose-kothars-gift', choice} as RoomAction)));
  for (let value = 0; value <= 12; value++) add({type: 'resolve-hospitality', value} as RoomAction);
  for (const id of [...cargoIds, ...(game.palaceId ? palaceGiftIds([game.palaceId]) : [])]) add({type: 'leave-sack-sea-peoples', id} as RoomAction, {type: 'reclaim-sack-sea-peoples', id} as RoomAction);
  for (const tokenId of helenIds) add({type: 'look-at-helen', tokenId} as RoomAction, {type: 'select-escape-helen', tokenId} as RoomAction, {type: 'redeem-phantom', tokenId} as RoomAction);
  add({type: 'finish-helen'} as RoomAction, {type: 'finish-helen', swap: true} as RoomAction);
  }

  // Trial combat between two heroes.
  if (all || game.trialMeeting) {
    for (const choice of ['yes', 'no']) add({type: 'trial-meeting-choice', choice} as RoomAction);
    for (const choice of ['accept', 'decline', 'hidden']) add({type: 'trial-challenge-response', choice} as RoomAction);
  }
  const meeting = game.trialMeeting;
  if (meeting) {
    const side = meeting.players.indexOf(color);
    for (const path of (room.trialCombat?.hands?.[side] || []) as string[]) add({type: 'trial-play', path} as RoomAction);
    for (const other of meeting.players) for (const id of ids(game.players[other]?.cargo)) add({type: 'trial-take-spoil', id} as RoomAction);
    if (meeting.stage === 'spoils' && meeting.winner === color) {
      const loser = meeting.players.find(c => c !== color);
      for (const token of game.helens || []) if (token.owner === loser) add({type:'trial-take-spoil', id:token.id} as RoomAction);
    }
  }

  // Theme cards in hand.
  const hand = player.themeHand || [];
  if (all || hand.length > 7) hand.forEach((path, index) => add({type: 'discard-excess-theme', index} as RoomAction));
  if (hand.length > 7) for (const cards of combinations(hand, hand.length - 7)) add({type: 'discard-excess-themes', cards} as RoomAction);
  const otherHand = Math.max(0, ...others.map(other => (game.players[other]?.themeHand?.length || 0) + (game.players[other]?.voyageHand?.length || 0)));
  if (all || game.insideInformation) for (let index = 0; index < otherHand; index++) add({type: 'take-inside-information', index} as RoomAction);
  for (const path of hand) add(...themeCardActions(room, color, path, others, everyone));

  // The bots' choices cover payments and layouts the lists above only sample.
  // A copied lobby and seat keep the bots' memory and loop guard (keyed by the lobby) out of it.
  const possible = all ? () => true : possibleNow(room, color);
  // Only for steps where an action the lists above only sample may apply.
  if (seat && bots && (all || sampled.some(type => (withCargo || !cargoMoves.has(type)) && possible({type} as RoomAction)))) for (const config of [simpleBot, fullBot]) add(...botActions({...room, lobby: {...room.lobby!}}, color, seatIndex, config, {...seat, botMemory: cloneData(seat.botMemory)}));
  return unique(actions.filter(action => !hidden.has(action.type) && !action.type.startsWith('admin-') && (withCargo || !cargoMoves.has(action.type)) && possible(action)));
}

/** The ways to play one theme card. */
function themeCardActions(room: Room, color: PlayerColor, path: string, others: PlayerColor[], everyone: PlayerColor[]): RoomAction[] {
  const game = room.game!, name = themeCardName(path) || '', actions: RoomAction[] = [{type: 'play-theme', path} as RoomAction];
  // Keys in the bots' order (type, path, ...), so the same action from a bot is a duplicate.
  const add = (action: Record<string, unknown>) => actions.push({type: action.type, path, ...action} as unknown as RoomAction);
  const dice = (deltas: number[], dies: number[]) => { for (const target of everyone) for (const index of dies) for (const delta of deltas) add({type: 'play-dice-theme', target, index, delta}); };
  if (name === 'will-of-zeus') { add({type: 'cancel-with-zeus'}); dice([-2, 2], [0, 1]); }
  if (name === 'divine-patroness') { for (const value of [1, 2, 3]) add({type: 'play-divine-patroness', value}); dice([-1, 1], [0, 1]); }
  if (name === 'kothar' || name === 'kinyras') dice([0], [0, 1]);
  if (name === 'hermes') dice([0], [0]);
  if ((game.players[color]?.pirateAllies || []).length) for (const ally of game.players[color].pirateAllies!) actions.push({type: 'cancel-with-pirate-ally', path: ally} as RoomAction);
  if (name === 'man-overboard') for (const target of everyone) {
    add({type: 'play-man-overboard', target});
    for (const id of ids(game.players[target]?.cargo, gift => gift.kind === 'expert')) add({type: 'play-man-overboard', target, id});
  }
  if (name === 'intercept') for (const target of others) for (const location of interceptLocations(room, color, target)) add({type: 'play-intercept', target, palaceId: location.id});
  if (name === 'leviathan') for (const target of leviathanTargets(room)) add({type: 'play-leviathan', target});
  if (name === 'inside-information') for (const target of others) add({type: 'play-inside-information', target});
  if (name === 'trickery') for (const target of others) add({type: 'play-trickery', target});
  if (name === 'desertion') for (const target of ['attacker', 'defender']) add({type: 'play-desertion', target});
  if (name === 'untimely-loss') for (const target of everyone) for (const id of ids(game.players[target]?.cargo)) add({type: 'play-untimely-loss', target, id});
  if (name === 'news-from-teukros') for (const option of teukrosPayments(room, color)) add({type: 'play-news-from-teukros', source: option.source, id: option.rootId, tokenId: option.partId});
  if (name === 'hidden') for (const palace of palaces) add({type: 'play-theme', palaceId: palace.id});
  if (allianceCard(path)) {
    add({type: 'undo-alliance-payment'});
    for (const giftIds of payments(ids(game.players[color]?.cargo, gift => !!gift.slot && gift.kind !== 'damage'))) add({type: 'pay-alliance-card', giftIds});
  }
  return actions;
}

function unique(actions: RoomAction[]) {
  const seen = new Set<string>();
  return actions.filter(action => { const key = JSON.stringify(action); if (seen.has(key)) return false; seen.add(key); return true; });
}

// The checks below repeat the cheap, parameter-free checks of the rules (room-engine.ts processAction, then each
// handler) so the simulator does not try actions that cannot apply in the current step. They must only leave out
// actions the rules reject: tests/sim.test.js compares the result with trying every candidate on a full copy.
const parisActions = new Set(['transfer-cargo','move-cargo','flip-cargo','repair-with-rope','stack-gifts','split-gift','auto-merge-gifts','finish-starting-cargo','play-starting-master-shipwork','play-theme','pass-zeus-response','cancel-with-zeus','continue-zeus-cancellation']);
const stormEncounterActions = new Set(['roll-storm','advance-storm','finish-storm-cargo','finish-storm','finish-storm-arrival','finish-shipwreck','move-cargo','transfer-cargo','flip-cargo','repair-with-rope','stack-gifts','split-gift','auto-merge-gifts','play-theme','play-dice-theme','choose-sea-god-palace']);
const upkeepTradeActions = new Set(['finish-upkeep','trade-upkeep-gift','propose-upkeep-trade','answer-upkeep-trade','cancel-upkeep-trade','move-upkeep-gift','move-all-upkeep-gifts','flip-upkeep-gift','stack-gifts','split-gift']);
const helenLookActions = new Set(['look-at-helen','select-escape-helen','finish-helen-look']);
const interceptPlunderActions = new Set(['transfer-cargo','move-cargo','flip-cargo','repair-with-rope','stack-gifts','split-gift','auto-merge-gifts','finish-intercept-plunder']);
const zeusActions = new Set(['pass-zeus-response','cancel-with-zeus','cancel-with-pirate-ally','play-theme','continue-zeus-cancellation']);
const arrivalActions = new Set(['draw-arrival-themes','discard-excess-theme','discard-excess-themes']);
export const cardActions = new Set(['play-theme','play-dice-theme','play-man-overboard','play-hermes','play-intercept','play-leviathan','play-divine-patroness','play-inside-information','play-trickery','play-bird-omen','play-desertion','play-sea-peoples-raid','play-news-from-teukros','play-untimely-loss','pay-alliance-card']);
const groupActions = new Set(['roll-storm','advance-storm','finish-storm-cargo','finish-storm','finish-shipwreck','choose-sea-god-palace']);
const groupCargo = new Set(['move-cargo','flip-cargo','transfer-cargo','stack-gifts','repair-with-rope','split-gift','auto-merge-gifts']);
/** Actions whose checks in possibleNow read their parameters. */
const byParameters = new Set(['move-ship', 'roll-sack', 'play-theme', 'repair-with-rope']);
const simultaneousVoyage = new Set(['play-voyage','commit-voyage','rotate-voyage']);
/** Actions that only a response window accepts: without the window no handler takes them. */
const windowOnly: Record<string, (game: Game) => unknown> = {
  'pass-zeus-response': game => game.zeusResponse, 'cancel-with-zeus': game => game.zeusResponse, 'cancel-with-pirate-ally': game => game.zeusResponse,
  'continue-zeus-cancellation': game => game.zeusResponse, 'continue-storm-card': game => game.stormResponse?.playedCard,
  'pass-storm-response': game => game.stormResponse, 'pass-begging-response': game => game.beggingResponse,
  'pass-dice-response': game => game.diceResponse, 'pass-solo-storm-response': game => game.soloStormResponse,
  'take-inside-information': game => game.insideInformation, 'select-sea-repair': game => game.seaRepair, 'finish-sea-repair': game => game.seaRepair,
};

/**
 * A filter that keeps the actions the rules may accept from this seat now. It leaves out only actions that
 * the rules surely reject, judged from the state alone; the rules check the rest.
 */
export function possibleNow(room: Room, color: PlayerColor): (action: RoomAction) => boolean {
  const game = room.game;
  if (!game || game.asyncEncounters || room.lobby?.solo || !room.lobby) return () => true;
  const player = game.players[color], active = color === game.activePlayer, active$ = game.players[game.activePlayer];
  const hospitality = game.phase === 'hospitality' && game.encounterStep === 'hosting', e = game.encounter;
  const voyageMove = game.phase === 'voyage' && game.voyageStage !== 'select' && game.voyageStage !== 'inter-voyage' && !active$?.encounterPalace;
  // Another hero's Will of Zeus (or a pirate ally) opens a response window before the card is checked further.
  const zeusPossible = Object.keys(game.players).some(other => other !== color && (game.players[other]?.themeHand?.some(card => isThemeCard(card, 'will-of-zeus')) || game.players[other]?.pirateAllies?.length));
  const discard = needsThemeDiscard(game), schedule = themeSchedule(game), dice = diceScheduleAvailable(game);
  const diplomacy = hospitality && game.palaceChoice === 'diplomacy' && !!game.diplomacy && !game.diplomacy.roll && !game.diplomacy.beggedOff && !game.helenLook;
  const encounterNamed = (name: string) => hospitality && game.palaceChoice === 'hospitality' && e?.name === name;
  const sack = game.sack, group = game.stormGroup, groupEncounter = group?.players[color];
  const interVoyage = game.phase === 'voyage' && game.voyageStage === 'inter-voyage' && game.interVoyageQueue?.[0] === game.activePlayer;
  const cargo = player?.cargo || [], rope = (a: RoomAction) => canRepairWithRope(cargo.find(gift => gift.id === a.id), cargo.find(gift => gift.id === a.targetId));
  const handler = (type: string, a: RoomAction): boolean => {
    switch (type) {
      case 'choose-storm-order': return voyageMove;
      case 'move-ship': return voyageMove && a.ship === game.activePlayer;
      case 'discard-voyage': return game.phase === 'voyage' && game.voyageStage !== 'select' && game.voyageStage !== 'inter-voyage' && !!room.voyages?.[game.activePlayer];
      case 'rotate-voyage': return game.phase === 'voyage' && game.voyageStage !== 'inter-voyage' && !game.stormEncounter && !!player && !player.voyageDone && !sittingOut(game, color) && !player.stormChoice && !!room.voyageInPlay?.[color] && !(game.voyageStage === 'resolve' ? !active : game.voyageCommitted?.[color]) && hasExpert(player.cargo, 'Master Navigator');
      case 'play-voyage': return game.phase === 'voyage' && game.voyageStage !== 'resolve' && game.voyageStage !== 'inter-voyage' && !!player && !player.voyageDone && !sittingOut(game, color) && !game.voyageCommitted?.[color];
      case 'commit-voyage': return game.phase === 'voyage' && game.voyageStage === 'select' && !game.stormEncounter && !!player && !player.voyageDone && !sittingOut(game, color) && !game.voyageCommitted?.[color];
      case 'repair-with-rope': return !game.repairDelayPending && cargoLoading(room) && game.stormEncounter?.stage !== 'result' && rope(a);
      case 'transfer-cargo': return cargoLoading(room);
      case 'choose-sea-god-palace': return game.stormEncounter?.stage === 'sea-god' || game.stormEncounter?.stage === 'sweep-choice';
      case 'pay-alliance-card': case 'undo-alliance-payment': return diplomacy;
      case 'roll-diplomacy': return diplomacy && !game.diplomacy!.automatic;
      case 'choose-kothars-gift': return encounterNamed("Kothar's Gift");
      case 'resolve-hospitality': return game.phase === 'hospitality' && !!e?.needsValue && e.name !== 'Warrior Poet';
      case 'look-at-helen': return !!game.helenLook;
      case 'select-escape-helen': return game.phase === 'helen-year' && game.helenLook?.source === 'escape';
      case 'redeem-phantom': return game.phase === 'hospitality' && game.encounterStep === 'helen' && game.helenMode === 'compare' && !game.helenLook && !game.helenRedeemed;
      case 'finish-helen': return game.phase === 'hospitality' && game.encounterStep === 'helen' && !game.helenLook;
      case 'choose-oracle': return game.phase === 'hospitality' && game.encounterStep === 'oracle' && !game.oracleChoice && !game.helenLook;
      case 'choose-hostage': case 'pay-hostage': return encounterNamed('Hostage');
      case 'dedicate-gift': return encounterNamed('Gift to the Gods');
      case 'choose-useful-contact': return encounterNamed('Useful Contact');
      case 'leave-sack-sea-peoples': case 'reclaim-sack-sea-peoples': return hospitality && game.palaceChoice === 'sack' && !!sack?.roll && !!sack.success && !!sack.giftsDrawn;
      case 'roll-sack': return hospitality && game.palaceChoice === 'sack' && !!sack && !sack.roll && !(a.giftIds as string[] | undefined)?.length;
      case 'choose-palace-action': return hospitality && !discard;
      case 'play-theme': return !!schedule && !!themeScheduleOptions[a.path as string]?.includes(schedule);
      case 'play-dice-theme': return dice;
      case 'take-inside-information': return game.insideInformation?.actor === color;
      case 'begin-game': return game.phase === 'welcome';
      case 'finish-helen-look': return !!game.helenLook;
      case 'trade-upkeep-gift': return game.upkeep?.stage === 'trade' && upkeepCanAct(game, color);
      case 'finish-upkeep': return game.phase === 'upkeep' && upkeepCanAct(game, color);
      case 'cancel-upkeep-trade': return game.phase === 'upkeep' && game.upkeep?.offer?.from === color;
      case 'answer-upkeep-trade': return game.phase === 'upkeep' && game.upkeep?.offer?.to === color;
      case 'finish-starting-cargo': return game.phase === 'paris' && !game.stormEncounter && !game.startingMasterShipwork;
      case 'play-starting-master-shipwork': return game.phase === 'paris' && !!game.startingMasterShipwork;
      case 'finish-pre-voyage': return !!game.preVoyage && interVoyage;
      case 'finish-inter-voyage': case 'skip-inter-voyage': return interVoyage;
      case 'accept-handoff': return game.phase === 'handoff' && !!game.handoff && !game.stormEncounter;
      case 'draw-hospitality': return game.phase === 'hospitality' && game.palaceChoice === 'hospitality' && !e;
      case 'draw-hospitality-gifts': return game.phase === 'hospitality' && !!e?.drawPending;
      case 'roll-warrior-poet': return encounterNamed('Warrior Poet');
      case 'apply-hostage-damage': return encounterNamed('Hostage') && e!.hostageStage === 'result';
      case 'roll-waylaid': case 'apply-waylaid-damage': return encounterNamed('Waylaid');
      case 'depart-port': case 'finish-loading-gifts': return game.phase === 'hospitality' && !!e?.portPending;
      case 'finish-hospitality': return game.phase === 'hospitality' && !!e;
      case 'finish-diplomacy': return hospitality && game.palaceChoice === 'diplomacy' && !!(game.diplomacy?.roll || game.diplomacy?.automatic || game.diplomacy?.beggedOff);
      case 'draw-sack-gifts': case 'load-sack-damage': case 'finish-sack': return hospitality && game.palaceChoice === 'sack' && !!sack?.roll;
      case 'use-asaminthos': return encounterNamed('Asaminthos');
      case 'finish-elite-merchant': return hospitality && game.palaceChoice === 'hospitality' && !!e?.eliteMerchant;
      case 'use-fugitive-diviner': return game.phase === 'hospitality' && game.encounterStep === 'oracle' && !game.oracleChoice && !game.helenLook;
      case 'swap-helens': return game.phase === 'hospitality' && game.encounterStep === 'helen';
      case 'finish-helen-and-continue': return game.phase === 'hospitality' && game.encounterStep === 'helen' && !game.helenLook;
      case 'finish-voyage': return voyageFinishing(game) && !game.stormEncounter && !game.stormResponse && !game.helenLook && !discard;
      case 'finish-encounter': return game.phase === 'hospitality' && game.encounterStep === 'oracle' && !game.helenLook;
      case 'draw-repair-delay': return game.phase === 'end' && game.encounterStep !== 'helen' && game.roundPhase !== 'voyage' && !game.arrivalDrawsPending;
      case 'draw-arrival-themes': return !!player && !player.voyageFinishPending && !player.shipwrecked && !!player.voyageThemePending && !(game.soloArrivalQueue && game.soloArrivalQueue[0] !== color)
        && (game.roundPhase === 'encounter' || !game.roundPhase && game.phase === 'hospitality' && game.encounterStep === 'arrival' && active);
      case 'next-turn': return game.phase === 'end' && !game.arrivalDrawsPending && !discard;
      case 'repair-ship': return game.phase === 'end' && game.encounterStep !== 'helen' && game.roundPhase !== 'voyage' && !game.arrivalDrawsPending;
      case 'roll-storm': return game.stormEncounter?.stage === 'roll';
      case 'advance-storm': return game.stormEncounter?.stage === 'result';
      case 'finish-storm-cargo': return game.stormEncounter?.stage === 'cargo';
      case 'finish-storm': return game.stormEncounter?.stage === 'ready';
      default: return true;
    }
  };
  // What each Theme card play needs, whichever way it resolves (src/theme-cards.ts: the same function checks it on a copy for a response window).
  const card: Record<string, () => boolean> = {
    'play-dice-theme': () => dice,
    'play-leviathan': () => active && interVoyageWindow(game) && !game.stormEncounter && !group && !game.helenLook,
    'play-intercept': () => active && (interVoyageWindow(game) || upkeepTradeWindow(game)) && !game.stormEncounter && !group && !game.stormResponse && !game.helenLook,
    'play-divine-patroness': () => !game.doldrums && !game.stormEncounter && !group && !game.helenLook && (awaitingResponse(game.stormResponse, color) || !game.stormResponse && active && interVoyageWindow(game)),
    'play-desertion': () => active && sackPalaceScheduleAvailable(game) && !game.helenLook,
    'play-sea-peoples-raid': () => active && sackPalaceScheduleAvailable(game) && !game.helenLook,
    'play-untimely-loss': () => active && schedule === 'encounter' && !game.helenLook && !game.stormEncounter && !group,
    'play-news-from-teukros': () => active && game.phase === 'hospitality' && game.encounterStep === 'oracle' && !game.helenLook,
    'play-hermes': () => active && game.phase === 'hospitality' && game.encounterStep === 'oracle' && !game.helenLook && !game.stormEncounter && !group,
    'play-man-overboard': () => !game.helenLook && !game.stormResponse && (!group || group.stage === 'preparing' && !group.leviathan && !group.intercept),
    'play-inside-information': () => !discard && !game.insideInformation,
    'play-trickery': () => !discard,
    'play-bird-omen': () => !discard,
  };
  // Most checks read only the action type: their answers are kept per type.
  const byType = new Map<string, boolean>();
  return (a: RoomAction) => {
    if (byParameters.has(a.type)) return check(a);
    let answer = byType.get(a.type);
    if (answer === undefined) byType.set(a.type, answer = check(a));
    return answer;
  };
  function check(a: RoomAction): boolean {
    const type = a.type;
    if (card[type] && !card[type]()) return false;
    if (game.phase === 'paris' && !parisActions.has(type) && !(game.stormEncounter && stormEncounterActions.has(type))) return false;
    if (game.seaRepair) return type === 'select-sea-repair' || type === 'finish-sea-repair';
    if (game.zeusResponse?.acknowledgment) return type === 'continue-zeus-cancellation';
    if (game.stormResponse?.playedCard) return type === 'continue-storm-card';
    if (game.arrivalDrawsPending && !arrivalActions.has(type)) return false;
    if (type === 'finish-voyage' && player?.voyageFinishPending) return true;
    if (game.trialMeeting) return game.trialMeeting.players.includes(color) && (type.startsWith('trial-') || type === 'play-dice-theme' && dice);
    if (type.startsWith('trial-')) return false;
    if (type === 'play-starting-master-shipwork') return color === 'yellow' && game.phase === 'paris' && !!game.startingMasterShipwork;
    if (type === 'finish-helen-year') return game.phase === 'helen-year' && !game.helenLook && turnOrder(game).includes(color) && !game.helenYearReady?.includes(color);
    if (!active && game.roundPhase === 'encounter' && arrivalActions.has(type)) return true;
    if (game.zeusResponse) return zeusActions.has(type) && awaitingResponse(game.zeusResponse, color);
    const only = windowOnly[type];
    if (only && !only(game)) return false;
    if (game.diceResponse) {
      if (type === 'pass-dice-response') return awaitingResponse(game.diceResponse, color);
      if (type !== 'play-dice-theme' || !awaitingResponse(game.diceResponse, color)) return false;
    }
    if (game.soloStormResponse) {
      if (type === 'pass-solo-storm-response') return true;
      if (type !== 'play-man-overboard') return false;
    }
    if (game.insideInformation) return type === 'take-inside-information' && game.insideInformation.actor === color;
    if (cardActions.has(type) && zeusPossible) return true;
    if (game.stormResponse) return (type === 'play-theme' || type === 'play-divine-patroness' || type === 'pass-storm-response') && awaitingResponse(game.stormResponse, color);
    if (game.beggingResponse) return (type === 'play-theme' || type === 'pass-begging-response') && awaitingResponse(game.beggingResponse, color);
    if (type === 'play-man-overboard') return true;
    if (group) {
      if (type === 'play-dice-theme') return dice;
      if (!groupEncounter) return false;
      if (type === 'play-theme') return !group.leviathan && !group.intercept && group.stage === 'preparing';
      if (type === 'choose-sea-god-palace') return groupEncounter.stage === 'sea-god' || groupEncounter.stage === 'sweep-choice';
      if (groupActions.has(type)) return group.stage === 'preparing' && (type === 'roll-storm' ? groupEncounter.stage === 'roll' : type === 'advance-storm' ? groupEncounter.stage === 'result' : true);
      if (type === 'repair-with-rope' && !rope(a)) return false;
      if (groupCargo.has(type)) return group.stage === 'preparing' && (groupEncounter.stage === 'cargo' || !!group.intercept && groupEncounter.stage === 'shipwreck');
      return false;
    }
    if (!active && type !== 'begin-game' && type !== 'play-dice-theme' && !helenLookActions.has(type)
      && !(game.phase === 'voyage' && game.voyageStage === 'select' && simultaneousVoyage.has(type)) && !(game.phase === 'upkeep' && upkeepTradeActions.has(type))) return false;
    if (game.stormEncounter && !stormEncounterActions.has(type) && !(game.helenLook && helenLookActions.has(type))) return false;
    if (game.interceptPlunder && !interceptPlunderActions.has(type)) return false;
    if (game.interceptPlunder?.palaceId && type !== 'finish-intercept-plunder') return false;
    if (game.helenLook && !helenLookActions.has(type) && !(game.helenLook.source === 'helen' && type === 'reveal-helens')) return false;
    if (discard && type !== 'discard-excess-theme' && type !== 'discard-excess-themes') return false;
    if (game.phase === 'welcome' && type !== 'begin-game') return false;
    if (game.phase === 'handoff' && type !== 'accept-handoff') return false;
    return handler(type, a);
  }
}

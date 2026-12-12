/**
 * Deterministic bot players.
 *
 * The protocol: a bot never changes the game directly. For its seat it lists
 * candidate actions in order of preference, and the server sends each one
 * through the same message handler that human players use. The first candidate
 * that changes the room is the bot's move; rejected candidates change nothing.
 * So the server rules stay the only authority, and a bot can only do what a
 * player could do from the interface.
 *
 * Each bot feature (src/bot-config.ts) lives in its own module and adds
 * candidates at fixed points: bot-pathing.ts, bot-cargo.ts, bot-themes.ts and
 * bot-helen.ts. At level 0 the bot is simple and deterministic: it moves toward
 * the nearest palace it has not visited, accepts hospitality, passes every
 * response window, keeps the first seven theme cards and never plays them.
 */
import type { Gift, PlayerColor, Room, RoomAction, Seat } from '../contracts.ts';
import { availableHeroes, currentPicker } from './hero-selection.ts';
import { palaces } from './palaces.ts';
import { validDedication } from './gift-to-gods.ts';
import { paymentSelection } from './gift-payments.ts';
import { giftComponents } from './gift-stacks.ts';
import { isRepairTarget } from './ship-slots.ts';
import { hasExpertHealer } from './experts.ts';
import { playerArriving, voyageFinishing } from './game-state.ts';
import { tradeMove, oraclePurchase } from './captain-trade.ts';
import { palaceMove, allyPayment } from './captain-economy.ts';
import diplomacyWeights from './diplomacy-weights.json' with {type:'json'};
import { diplomacyPolicy, isEvolutionary, botPreset, defaultBotConfig, type BotConfig } from './bot-config.ts';
import { distance, palaceNode, pathingMoves, pathingVoyageCard, shipNode } from './bot-pathing.ts';
import { cargoActions, damageMoves, diplomacyGifts } from './bot-cargo.ts';
import { themeActions, themeDiscards } from './bot-themes.ts';
import { helenActions, observeHelens } from './bot-helen.ts';
import { captainPlan, captainCard, captainCargo, nightAttack, rankedMoves, type Proposal } from './captain.ts';
import { captainWeights, type Coefficients } from './captain-policy.ts';
export { botTargets, chooseVoyageCard, rankedDestinations } from './bot-pathing.ts';

const ids = (gifts: Gift[] | undefined, match: (gift: Gift) => boolean) => (gifts || []).filter(match).map(gift => gift.id);

/** Let every bot seat learn from an accepted action by any seat (actor). The server calls this. */
export function observeRoomAction(room: Room, actor: PlayerColor | undefined, action: RoomAction) {
  // Remember only offers the rules accepted. Declining must not restart the same negotiation.
  if (action.type === 'propose-upkeep-trade' && room.game?.upkeep?.offer) {
    const proposer = room.lobby?.seats.find(s => s.color === room.game.upkeep.offer.from);
    if (proposer?.bot) (proposer.botMemory ??= {}).offeredTurn = room.game.turn;
  }
  for (const seat of room.lobby?.seats || []) if (seat.bot) observeHelens(room, seat, actor, action, (seat.botConfig ?? defaultBotConfig()).helenMemory);
}

/**
 * Bots with a trained network (config.policy): web/policy-bots.ts registers the hook on the server and in headless
 * games. It returns the network's move first; null when the network cannot play (no weights, no legal action).
 */
type PolicyHook = (room: Room, color: PlayerColor, seatIndex: number, config: BotConfig, seat?: Seat) => RoomAction[] | null;
let policyHook: PolicyHook | null = null;
export function setPolicyHook(hook: PolicyHook | null) { policyHook = hook; }

/** Candidate actions for one bot seat, most preferred first. config selects the level of each bot feature. */
export function botActions(room: Room, color: PlayerColor, seatIndex: number, config: BotConfig = defaultBotConfig(), seat?: Seat): RoomAction[] {
  if (isEvolutionary(config.policy)) {
    const model = config.policy === diplomacyPolicy ? diplomacyWeights : captainWeights;
    return captainActions(room, seat ?? room.lobby?.seats[seatIndex] ?? {color,name:'',token:''}, seatIndex, model);
  }
  if (config.policy && policyHook) {
    // The built-in bot of the same difficulty follows, in case the rules refuse the network's move.
    const {policy: _policy, ...fallback} = config, chosen = policyHook(room, color, seatIndex, config, seat);
    if (chosen?.length) return [...chosen, ...botActions(room, color, seatIndex, fallback, seat)];
    return botActions(room, color, seatIndex, fallback, seat);
  }
  const selection = room.lobby?.heroSelection;
  if (selection) {
    // The hero set for this bot (seat.botHero) if it is still free, else the first free hero.
    const free = availableHeroes(selection), hero = seat?.botHero && free.includes(seat.botHero) ? seat.botHero : free[0];
    return currentPicker(selection) === seatIndex && hero ? [{type: 'pick-hero', hero}] : [];
  }
  const game = room.game;
  const player = game?.players?.[color];
  if (!game || !player || player.exitedBoard || game.phase === 'complete') return [];
  const actions: RoomAction[] = [];
  const add = (...list: RoomAction[]) => actions.push(...list);
  const load = () => {
    if (player.cargo.some(g => !g.slot)) add({type: 'transfer-cargo', direction: 'take'});
  };

  // Theme cards come first, so a bot can answer a response window before it passes.
  add(...themeActions(room, color, config.themeCards));

  // Response windows: always pass or continue.
  if (game.zeusResponse) add(game.zeusResponse.acknowledgment ? {type: 'continue-zeus-cancellation'} : {type: 'pass-zeus-response'});
  if (game.stormResponse) add(game.stormResponse.playedCard ? {type: 'continue-storm-card'} : {type: 'pass-storm-response'});
  if (game.beggingResponse) add({type: 'pass-begging-response'});
  if (game.diceResponse) add({type: 'pass-dice-response'});
  if (game.soloStormResponse) add({type: 'pass-solo-storm-response'});
  // Trial meetings: decline challenges, then finish any combat aftermath.
  if (game.trialMeeting) add({type: 'trial-meeting-choice', choice: 'no'}, {type: 'trial-challenge-response', choice: 'decline'}, {type: 'trial-done'}, {type: 'trial-continue'}, {type: 'trial-finish-spoils'});
  if (game.insideInformation) add({type: 'take-inside-information', index: 0});
  if (game.interceptPlunder) {
    add(...cargoActions(room, color, config.cargo, 'plunder'));
    load();
    add({type: 'finish-intercept-plunder', giftIds: []});
  }
  if (game.seaRepair) {
    for (const damageId of ids(player.cargo, gift => gift.kind === 'damage' && !!gift.slot)) add({type: 'select-sea-repair', damageId});
    add({type: 'finish-sea-repair'});
  }

  // Theme hand limit: keep the first seven cards.
  if (player.themeHand.length > 7) add({type: 'discard-excess-themes', cards: themeDiscards(room, color, config.themeCards)});
  if (player.voyageThemePending && !player.voyageFinishPending && playerArriving(game,color)) add({type: 'draw-arrival-themes'});
  if (player.voyageFinishPending || voyageFinishing(game)) add({type: 'finish-voyage'});
  // While a response is open the room cannot accept an ordinary phase action.
  if (game.zeusResponse || game.stormResponse || game.diceResponse || game.soloStormResponse ||
      game.beggingResponse || game.trialMeeting || game.arrivalDrawsPending || game.seaRepair) return actions;

  // Helen looks: look at the first token on offer, then finish.
  add(...helenActions(room, color, config.helenMemory, seat));
  if (game.helenLook) {
    const look = game.helenLook;
    const selected = look.cautionPlayers ? look.cautionPlayers[color]?.tokenId : look.tokenId;
    if (look.source !== 'escape' && (!selected || (look.remaining ?? 1) > 1)) {
      for (const token of game.helens) if (token.palaceId && !token.owner && token.id !== selected && !look.viewed?.includes(token.id))
        add({type: 'look-at-helen', tokenId: token.id});
    }
    add({type: 'finish-helen-look'});
  }

  // Storms: load damage, roll and let the storm run its course. Damage moves come before the plain load:
  // a load puts damage that fits nowhere over a gift (src/turn-game.ts overflowDamage), and a move can save that gift.
  if (game.stormEncounter || game.stormGroup) {
    add(...cargoActions(room, color, config.cargo, 'storm'), ...damageMoves(room, color));
    load();
    const own = game.stormGroup?.players[color]?.stage || game.stormEncounter?.stage || '';
    if (own === 'roll') add({type:'roll-storm'});
    if (own === 'result') add({type:'advance-storm'});
    if (own === 'cargo') add({type:'finish-storm-cargo'});
    if (own === 'ready') add({type:'finish-storm'});
    if (own === 'arrival') add({type:'finish-storm-arrival'});
    if (own === 'shipwreck') add({type:'finish-shipwreck'});
    const choosing = game.stormGroup?.stage === 'choosing' || /choice|sea-god/.test(own);
    if (choosing) {
      const here = shipNode(room, color);
      const byDistance = [...palaces].sort((a, b) => here && palaceNode(a) && palaceNode(b) ? distance(here, palaceNode(a)!) - distance(here, palaceNode(b)!) : 0);
      for (const palace of byDistance) add({type: 'choose-sea-god-palace', palaceId: palace.id});
    }
    return actions;
  }

  switch (game.phase) {
  case 'paris':
    add({type: 'play-starting-master-shipwork'}, ...cargoActions(room, color, config.cargo, 'paris'));
    load();
    add({type: 'finish-starting-cargo'});
    break;
  case 'helen-year':
    add({type: 'finish-helen-year'});
    break;
  case 'upkeep':
    if (game.upkeep?.offer?.to === color) add({type: 'answer-upkeep-trade', choice: 'decline'});
    add({type: 'finish-upkeep'});
    break;
  case 'handoff':
    add({type: 'accept-handoff'});
    break;
  case 'voyage': {
    if (game.voyageStage === 'select') {
      const path = pathingVoyageCard(room, color, config.pathing);
      if (path) add({type: 'commit-voyage', path});
    } else if (game.voyageStage === 'inter-voyage') {
      if (game.preVoyage) add({type: 'finish-pre-voyage'});
      add({type: 'skip-inter-voyage'}, {type: 'finish-inter-voyage'});
    } else if (game.activePlayer === color) {
      // A docked ship can burn a storm card, but cannot sail or choose a storm order.
      if (player.encounterPalace) add({type:'discard-voyage'});
      else add(...pathingMoves(room, color, config.pathing));
    }
    break;
  }
  case 'hospitality': {
    const encounter = game.encounter;
    add(...cargoActions(room, color, config.cargo, 'hospitality'), ...damageMoves(room, color));
    load();
    if (game.encounterStep === 'hosting') {
      add({type: 'choose-palace-action', choice: 'stay-outside'}, {type: 'choose-palace-action', choice: 'hospitality'}, {type: 'choose-palace-action', choice: 'diplomacy'});
      add({type: 'draw-hospitality'});
      if (encounter?.needsValue) add({type: 'resolve-hospitality', value: encounter.rank ?? 2});
      if (encounter?.name === 'Hostage') add({type: 'choose-hostage', choice: 'damage'}, {type: 'apply-hostage-damage'});
      if (encounter?.name === 'Waylaid') add({type: 'roll-waylaid'}, {type: 'apply-waylaid-damage'});
      if (encounter?.name === 'Gift to the Gods') {
        // Dedicate the first gift the rules accept: a single gift of the highest Fame aboard.
        // A part of a stack is named by a payment selection (root id, part id), not by its own id.
        const choices = [[], ...player.cargo.filter(gift => gift.slot).flatMap(gift => [[gift.id], ...giftComponents(gift).map(part => [paymentSelection([[gift.id, part.id]])])])];
        const dedication = choices.find(giftIds => validDedication(player.cargo, giftIds));
        if (dedication) add({type: 'dedicate-gift', giftIds: dedication});
      }
      if (encounter?.name === 'Useful Contact') add({type: 'choose-useful-contact', choice: 'themes'});
      if (encounter?.name === "Kothar's Gift") {
        for (const card of room.decks?.theme?.discard || []) if (/kothar|kinyras/.test(card)) add({type: 'choose-kothars-gift', choice: card});
        add({type: 'choose-kothars-gift', choice: 'draw'});
      }
      add({type: 'roll-warrior-poet'}, {type: 'draw-hospitality-gifts'}, {type: 'finish-elite-merchant'}, {type: 'use-asaminthos'});
      const offered = diplomacyGifts(room, color, config.cargo);
      if (offered.length) add({type: 'roll-diplomacy', giftIds: offered});
      add({type: 'roll-diplomacy', giftIds: []}, {type: 'roll-sack', giftIds: []}, {type: 'draw-sack-gifts'}, {type: 'load-sack-damage'});
      // An alliance card payment that no roll accepts is taken back, so the bot is never stuck with it.
      for (const payment of game.diplomacy?.alliancePayments || []) add({type: 'undo-alliance-payment', path: payment.card});
      add({type: 'finish-loading-gifts'}, {type: 'depart-port'}, {type: 'finish-diplomacy'}, {type: 'finish-sack'}, {type: 'finish-hospitality'}, {type: 'finish-shipwreck'});
    }
    // Skip the Oracle, and keep the Helen aboard rather than swapping.
    if (game.asyncEncounters || game.encounterStep === 'oracle') add({type: 'finish-encounter'});
    if (game.asyncEncounters || game.encounterStep === 'helen') add({type: 'finish-helen-and-continue'}, {type: 'finish-helen'});
    break;
  }
  case 'end':
    // Take free repairs (the Healer, or a Delay already paid) but never pay a Delay card for one.
    if (game.repairDelayPending || (!game.repairHealerUsed && hasExpertHealer(player.cargo)))
      for (const damageId of ids(player.cargo, isRepairTarget)) add({type: 'repair-ship', damageId});
    add(...cargoActions(room, color, config.cargo, 'end'));
    load();
    add({type: 'next-turn'});
    break;
  }
  return actions;
}

const crew = {...botPreset(4), cargo:0, pathing:0};

/** Use the same policy in training, the browser and unattended rooms. */
export function captainActions(room: Room, seat: Seat, index: number, model: Coefficients = captainWeights,
    plan: Proposal[] = captainPlan(room, seat, index), scores?: number[]): RoomAction[] {
  const color = seat.color, game = room.game;
  const choices = rankedMoves(plan, scores, model);
  if (room.lobby?.heroSelection) return choices;
  if (!game?.players[color] || game.phase === 'complete' || game.players[color].exitedBoard) return [];
  if (game.trialMeeting && choices.length) return choices;
  if (choices.some(move => move.node)) return choices;
  if (game.phase === 'voyage' && game.voyageStage === 'select' && !game.voyageCommitted?.[color] && !game.players[color].voyageDone) {
    const card = captainCard(room,seat,model);
    if (card) choices.push(card);
  }
  // Don't let the ordinary cargo planner reverse a learned face or placement on the next call.
  const loading = game.activePlayer === color && (game.phase === 'paris' || game.encounter?.portPending);
  if (loading) choices.push(...captainCargo(room, color, model));
  const damage = game.players[color].cargo.some(g => g.kind === 'damage' && !g.slot);
  if (game.phase === 'hospitality' && !damage) {
    const surprise = nightAttack(room,color);
    if (surprise) choices.push(surprise);
  }
  const fallback = botActions(room, color, index, damage ? {...crew, cargo:1} : crew, seat);
  if (game.phase === 'upkeep') {
    const finish = fallback.findIndex(a => a.type === 'finish-upkeep');
    const move = finish < 0 ? undefined : (palaceMove(room,color,model) ?? tradeMove(room,seat,model));
    if (move?.type === 'answer-upkeep-trade') return [move];
    if (move) fallback.splice(finish,0,move);
  }
  if (game.diplomacy && !game.diplomacy.roll && !damage) {
    // Offer payment only after any free theme bonus. Keep the no-payment fallback.
    const roll = fallback.findIndex(a => a.type === 'roll-diplomacy');
    const payment = roll >= 0 && allyPayment(room,color,model);
    if (payment) fallback.splice(roll,0,payment);
    const giftIds = game.diplomacy.alliancePayments?.length ? [] : diplomacyGifts(room,color,1);
    if (!payment && roll >= 0 && giftIds.length) fallback.splice(roll,0,{type:'roll-diplomacy',giftIds});
  }
  if (game.encounterStep === 'oracle' && !damage) {
    const finish = fallback.findIndex(a => a.type === 'finish-encounter');
    const purchase = finish >= 0 && oraclePurchase(room,seat,model);
    if (purchase) fallback.splice(finish,0,purchase);
  }
  // Once committed to an encounter, see it through instead of reopening the menu.
  const allowed = game.palaceChoice ? fallback.filter(a => a.type !== 'choose-palace-action') : fallback;
  return choices.length ? choices.concat(allowed) : allowed;
}

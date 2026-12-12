/**
 * Captain ranks strategic alternatives, with the existing bot handling routine actions. The rules
 * still accept or reject each proposal. No trial copies, deck peeks or opponent hands are needed.
 */
import type { Gift, Palace, PlayerColor, Room, RoomAction, Seat } from '../contracts.ts';
import { availableHeroes, currentPicker } from './hero-selection.ts';
import { isAllied, isClosedTo, isSacked, occupiedByOther, palaceById, palaces } from './palaces.ts';
import { isPalaceSoldier, palaceBoardGifts } from './palace-gifts.ts';
import { hasExpert } from './experts.ts';
import { canRepairWithRope, canStackGifts, catalogGift, giftComponents, giftFace, giftFame, newGiftIds } from './gift-stacks.ts';
import { canReplaceCargo, isShipBound, loadingOrder } from './ship-slots.ts';
import { giftCombatRole } from './arsenal.ts';
import { helenFame, tokenCount } from './fame.ts';
import { beliefs, helenMemory } from './bot-helen.ts';
import { cardId, exitSteps, stepsBetween } from './bot-pathing.ts';
import { nearestHelen } from './turn-game.ts';
import { shipWater } from './storm-resolution.ts';
import { seaAt } from './sea-geometry.ts';
import { nextStormSite } from './storm-cycle.ts';
import { exitNodes, gridNodeById, nearestGridNode, normalizedNode, reachableFor, voyageCardById, voyageCardPriority } from './voyage.ts';
import { occupies, startSites } from './board-sites.ts';
import { themeCardName } from './theme-implementation.ts';
import { trialSpoils } from './trial-spoils.ts';
import { scoreMoves, captainWeights, type Coefficients, type Features } from './captain-policy.ts';
import exitTime from './captain-exit.json' with {type:'json'};

export interface Proposal { action: RoomAction; features: Features; bonus?: number }
const palaceAt = new Map(palaces.map(p => [p.node, p]));
const soldiers = (gifts: Gift[]) => gifts.flatMap(giftComponents).filter(isPalaceSoldier).length;
const odds = (target: number) => target < 0 ? 1 : ([30, 20, 12, 6, 2][target] ?? 0) / 36;
const slots = loadingOrder();
const voyageTime = (id: string) => (exitTime as Record<string,number>)[id] ?? exitSteps(id);

// The simple trial bonus is just a count. The display's arsenal also builds labels and images.
function equipment(cargo: Gift[]) {
  let count = 0;
  for (const gift of cargo) if (gift.slot) {
    if (!gift.components) count += Number(!!giftCombatRole(gift));
    else for (const part of giftComponents(gift)) count += Number(!!giftCombatRole(part));
  }
  return count;
}

function strengths(room: Room, color: PlayerColor) {
  const game = room.game, cargo = game.players[color].cargo.filter(g => g.slot);
  return {
    sack: soldiers(cargo) + Number(game.season === 'winter') + Number(hasExpert(cargo, 'Master Archer')),
    diplomacy: Number(game.season === 'autumn') + Number(color === 'blue') + Number(hasExpert(cargo, 'Chief Herald')),
    wounded: cargo.filter(g => g.kind === 'damage').length,
    space: Math.max(0, 7 - cargo.filter(g => g.slot !== 'gift-1').length),
  };
}

function encounter(room: Room, seat: Seat, palace: Palace): Proposal[] {
  const color = seat.color;
  const game = room.game, player = game.players[color], strength = strengths(room, color);
  const allied = isAllied(game, palace.id), rank = palace.rank;
  const board = palaceBoardGifts(room, palace);
  const options: Proposal[] = [];
  const add = (choice: string, features: Features, bonus = 0) => options.push({action: {type:'choose-palace-action', choice}, features, bonus});
  const cards = player.themeHand.map(themeCardName);
  const dice = cards.some(c => ['divine-patroness','will-of-zeus','kothar','kinyras','hermes'].includes(c));
  const current = game.helens.find(t => !t.owner && t.palaceId === palace.id);
  const aboard = game.helens.some(t => t.owner === color);
  const known = beliefs(game,helenMemory(seat),2);
  // A normal visit with exactly one token exchanges it for the nearest other palace's token.
  // A successful sack takes the local one, or keeps the one aboard. Only the seat knows which it wants.
  const preserve = !allied && !current && helenFame(room,color) > 0;
  const local = !aboard && current && known.get(current.id) === 'helen';
  const nearby = aboard !== !!current && known.get(nearestHelen(game,palace)?.token.id) === 'helen';
  const night = cards.includes('night-attack');
  if (allied) add('stay-outside', {});
  else {
    if (!(game.palacePreviouslyVisited ?? player.visitedPalaces?.includes(palace.id)))
      add('hospitality', {host:1, space:strength.space / 5, gifts:rank, full:Number(!strength.space)},
        night ? 10 * odds(rank - strength.sack) : 0);
    const target = rank * 2 - strength.diplomacy;
    const boost = Number(dice) + 2 * Number(cards.includes('diplomatic-marriage'));
    const chance = odds(target);
    const reward = board.reduce((sum,gift) => sum+giftFame(gift),0);
    const allies = color === 'blue' ? Object.values(game.alliances || {}).filter(cs => cs.includes(color)).length : 0;
    add('diplomacy', {negotiate:1, influence:chance, herald:Number(color === 'blue'), rich:chance * reward / 5,
      recruit:chance * allies}, 12 * (odds(target - boost) - chance));
  }
  const target = 2 * rank + soldiers(board) - strength.sack;
  const chance = odds(target);
  add('sack', {sack:1, prize:chance * rank, loss:Math.max(0, target - 2), wounded:(1 - chance) * strength.wounded,
    enemy:Number(allied), safe:Number(target < 0), lateRaid:chance * Number(game.turn >= 8)},
    (odds(target - Number(dice)) - chance) * rank * 7 + (preserve || local ? 70 : nearby ? -40 : 0));
  return options;
}

// A route crosses the storm even if its endpoint lies outside it. The map is immutable.
const stormCache = new Map<string, boolean>();
function hits(id: string, sea?: string | null) {
  if (!sea) return false;
  const key = id + '/' + sea;
  if (!stormCache.has(key)) stormCache.set(key, !!shipWater(normalizedNode(gridNodeById(id)!), sea));
  return stormCache.get(key)!;
}

function sailing(room: Room, seat: Seat, card?: string): Proposal[] {
  const game = room.game, color = seat.color, player = game.players[color];
  const here = nearestGridNode(room.pieces[color]);
  const id = card ? cardId(card) : room.voyages[color];
  if (!here || !id || player.encounterPalace) return [];
  const board = card ? {pieces:room.pieces, game, voyages:{...room.voyages,[color]:id}} : room;
  const routes = reachableFor(board,color);
  const choices: Proposal[] = [];
  const turn = game.turn, late = turn >= 9, strength = strengths(room, color);
  const known = beliefs(game, helenMemory(seat), 2);
  const aboard = game.helens.find(t => t.owner === color), real = helenFame(room, color) > 0;
  const ports = late ? [] : palaces.filter(p => !isClosedTo(game, p.id, color) && player.lastPalace !== p.id && !occupiedByOther(room, p, color));
  const fresh = (p: Palace) => !player.visitedPalaces?.includes(p.id) && !isAllied(game, p.id);
  const targets = ports.filter(p => fresh(p) || strength.sack >= 2 * p.rank);
  const goals = targets.length ? targets : ports;
  const ignore = game.doldrums || player.fairWind;
  const now = ignore ? null : seaAt(room.storm);
  const order = !ignore && voyageCardById(id)?.storm && !player.stormChoice && player.preappliedStormPath !== (card ?? room.voyageInPlay[color]);
  const next = order ? seaAt(nextStormSite(room.storm, !!game.stormReversed)) : now;
  const rivals = new Map<string, PlayerColor>();
  if (!room.disableTrialCombat && !room.advancedTrialCombat) for (const other of game.playerOrder || []) {
    const water = other !== color && room.pieces[other] && shipWater(room.pieces[other]);
    if (water && !game.trialChallenges?.includes(color + '>' + other)) rivals.set(water.node, other);
  }
  const gear = equipment(player.cargo);
  const west = exitSteps(here.id), eta = voyageTime(here.id);
  // The committed voyage card stays in hand until finishPlayed removes it.
  const weeks = Math.max(0,player.voyageHand.length - 1);
  const remaining = weeks + (12-turn)*4 - (player.nextVoyageDelays || 0);
  const finish = turn < 11 || eta <= 1.6 * remaining + 1.5;
  function route(id: string, path: string[], burn: boolean, rotation?: -90 | 0 | 90) {
    const p = burn ? undefined : palaceAt.get(id);
    const f: Features = {};
    let bonus = 0;
    if (exitNodes.has(id) && !burn) bonus += 500;
    if (burn) f.burn = 1;
    if (p) {
      const token = game.helens.find(t => !t.owner && t.palaceId === p.id);
      f.harbor = 1; f.fresh = Number(fresh(p)); f.rank = p.rank; f.ally = Number(isAllied(game, p.id));
      f.raid = odds(2 * p.rank - strength.sack) * p.rank;
      f.compare = Number(!!aboard && !!token); f.acquire = Number(!aboard && !!token);
      if (token && known.get(token.id) === 'helen')
        bonus += aboard ? 70 : 65 * odds(2*p.rank - strength.sack);
      if (real && !token) bonus -= 38;
      if (!!aboard !== !!token && !real && known.get(nearestHelen(game, p)?.token.id) === 'helen') bonus += 60;
    } else {
      f.noPort = 1;
      if (!late && goals.length) f.near = Math.min(...goals.map(goal => stepsBetween(id, goal.node)));
      if (!late && real) bonus += 7;
    }
    if (turn >= 7 && finish) {
      const distance = exitSteps(id), time = voyageTime(id);
      // The map's coastal routes and dark water make equal numbers of circles cost different
      // numbers of cards. Leave a buffer for bad draws and account for weeks lost by docking.
      const buffer = remaining - 2;
      f.westTime = (time - eta) * Math.min(1,(turn-6)/3);
      f.shortfall = Math.max(0,time + (p ? weeks : 0) - buffer) - Math.max(0,eta - buffer);
      if (turn <= 8) f.earlyWest = distance - west;
      else {
        f.lateWest = distance - west;
        f.lateStop = Number(!!p) * Math.min(2, weeks / 2);
        if (turn >= 10) f.lastWest = distance - west;
      }
    }
    for (const node of path) {
      const other = rivals.get(node);
      if (!other) continue;
      const token = game.helens.find(t => t.owner === other);
      f.meeting = 1; f.edge = gear - equipment(game.players[other].cargo);
      f.prey = Number(!aboard && !!token);
      f.bounty = Math.min(2, tokenCount(game,other)) - 1;
      f.unguarded = Number((game.players[other].themeHandCount ?? game.players[other].themeHand.length) === 0);
      if (!aboard && token && known.get(token.id) === 'helen') bonus += 18;
      if (real && f.edge < 2) bonus -= 15;
    }
    const propose = (before: boolean) => {
      const storm = before ? next : now;
      const danger = path.some(node => hits(node, storm)) || before && hits(here.id, next);
      const action: RoomAction = rotation !== undefined ? {type:'rotate-voyage',rotation} : burn ? {type:'discard-voyage'} : order ?
        {type:'choose-storm-order', node:id, choice:before ? 'before' : 'after'} : {type:'move-ship', ship:color, node:id};
      choices.push({action, features:{...f, storm:Number(danger), endStorm:Number(hits(id, next)), before:Number(before)}, bonus});
    };
    propose(false);
    if (order && !burn) propose(true);
  }
  for (const dest of routes) route(dest.id, dest.route.slice(1), false);
  // A Master Navigator can rotate the printed winds before moving. On an equal score the
  // current orientation wins, so after rotating the bot takes the route instead of oscillating.
  if (!game.doldrums && !player.stormChoice && !player.voyageDone && (card || game.voyageStage === 'resolve') &&
      hasExpert(player.cargo,'Master Navigator')) {
    const seen = new Set(routes.map(dest => dest.route.join('/')));
    for (const rotation of [-90,0,90] as const) {
      if ((player.voyageRotation ?? 0) === rotation) continue;
      const players = {...game.players, [color]:{...player,voyageRotation:rotation}};
      for (const dest of reachableFor({...board,game:{...game,players}},color)) {
        const key = dest.route.join('/');
        if (seen.has(key)) continue;
        seen.add(key);
        route(dest.id,dest.route.slice(1),false,rotation);
      }
    }
  }
  if (turn !== 1 || !routes.length || startSites.some(site => occupies(room.pieces[color],site))) route(here.id, [], true);
  return choices;
}

/** With chosen voyages, score possible moves for each card privately before committing it. */
export function captainCard(room: Room, seat: Seat, model: Coefficients): RoomAction | undefined {
  let best = -Infinity, path: string | undefined;
  const player = room.game.players[seat.color];
  for (const card of player.voyageHand) {
    const plan = sailing(room,seat,card);
    const scores = scoreMoves(plan.map(p => p.features),model);
    for (let i = 0; i < scores.length; i++) {
      const value = scores[i] + (plan[i].bonus ?? 0) - (voyageCardPriority(card,player) || 0) / 100;
      if (value > best) { best = value; path = card; }
    }
  }
  return path ? {type:'commit-voyage',path} : undefined;
}

/** Change a die only when the expected outcome improves. Enumerate the six faces for a reroll. */
function dicePlay(hand: string[], target: PlayerColor, dice: number[], payoff: (diff: number) => number) {
  const base = payoff(Math.abs(dice[0] - dice[1]));
  let best = 0.09, move: RoomAction | undefined;
  for (const path of hand) {
    const card = themeCardName(path);
    if (!['divine-patroness','will-of-zeus','kothar','kinyras','hermes'].includes(card)) continue;
    const step = card === 'divine-patroness' ? 1 : card === 'will-of-zeus' ? 2 : 0;
    for (let index = 0; index < 2; index++) for (const delta of step ? [-step, step] : [0]) {
      let value = 0;
      if (step) value = payoff(Math.abs((dice[index] + 5 + delta) % 6 + 1 - dice[1-index]));
      else if (card === 'hermes') {
        for (let diff = 0; diff <= 5; diff++) value += payoff(diff) * (diff ? 12 - 2 * diff : 6) / 36;
      } else for (let face = 1; face <= 6; face++) value += payoff(Math.abs(face - dice[1-index])) / 6;
      const gain = value - base - (step === 2 ? 0.01 : 0);
      if (gain > best) { best = gain; move = {type:'play-dice-theme', target, path, index, delta}; }
    }
  }
  return {move, best};
}

function trial(room: Room, seat: Seat): Proposal[] {
  const game = room.game, m = game.trialMeeting!, color = seat.color;
  const rival = m.players.find(c => c !== color)!, player = game.players[color], other = game.players[rival];
  if (!m.players.includes(color) || !other) return [];
  const single = (action: RoomAction): Proposal[] => [{action, features:{}}];
  const own = game.helens.some(t => t.owner === color), theirs = game.helens.some(t => t.owner === rival);
  const lead = equipment(player.cargo) - equipment(other.cargo);
  const exposed = helenFame(room, color) > 0 && !theirs;
  if (m.stage === 'choice' && !m.declined.includes(color)) return [
    {action:{type:'trial-meeting-choice', choice:'yes'}, features:{
      challenge:1, advantage:lead, defend:Number(own && !theirs), empty:Number(!tokenCount(game, rival)),
      loot:Number(!own && theirs), risk:Number(lead < 0),
    }, bonus:exposed ? -14 : 0},
    {action:{type:'trial-meeting-choice', choice:'no'}, features:{}},
  ];
  if (m.stage === 'challenge' && m.challenger !== color) {
    // Declining normally costs the token even without a roll. Hidden saves it. Always send the
    // same two public alternatives, whether the challenged hero has the card or not.
    const hide = player.themeHand.some(path => themeCardName(path) === 'hidden');
    return [
      {action:{type:'trial-challenge-response',choice:'accept'},
        features:{counter:1,counterEdge:lead,unpaid:Number(!tokenCount(game,color)),threat:Number(own && !theirs)},
        bonus:exposed && lead < 2 ? -16 : 0},
      {action:{type:'trial-challenge-response',choice:hide ? 'hidden' : 'decline'},
        features:{}, bonus:hide && (exposed || lead < 0) ? 16 : 0},
    ];
  }
  if (m.simple && !m.simple.result && !m.simple.passed.includes(color)) {
    const mine = m.simple.rolls[color], his = m.simple.rolls[rival];
    const edge = mine.total - his.total;
    const a = dicePlay(player.themeHand, color, mine.dice, diff => Math.sign(edge + diff - mine.difference));
    const b = dicePlay(player.themeHand, rival, his.dice, diff => Math.sign(edge - diff + his.difference));
    return single((a.best >= b.best ? a : b).move ?? {type:'trial-done'});
  }
  if (m.simple?.result) return single({type:'trial-continue'});
  if (m.stage === 'spoils' && m.winner === color) {
    const spoils = trialSpoils(game, color, rival);
    if (spoils.helenSpace && spoils.helens.length) return single({type:'trial-take-spoil', id:spoils.helens[0].id});
    const value = (g: Gift) => giftFame(g) + 12 * Number(!!giftCombatRole(g)) + 6 * Number(isPalaceSoldier(g));
    const take = spoils.gifts.filter(g => g.slot).sort((a,b) => value(b.gift) - value(a.gift))[0];
    if (take) return single({type:'trial-take-spoil', id:take.gift.id});
    return single({type:'trial-finish-spoils'});
  }
  return [];
}

export function captainPlan(room: Room, seat: Seat, index: number): Proposal[] {
  const pick = room.lobby?.heroSelection;
  if (pick) {
    if (currentPicker(pick) !== index) return [];
    const open = availableHeroes(pick);
    if (seat.botHero && open.includes(seat.botHero)) return [{action:{type:'pick-hero',hero:seat.botHero}, features:{}}];
    return open.map(hero => ({
      action:{type:'pick-hero', hero},
      features:{paris:Number(hero === 'yellow'), red:Number(hero === 'red'), green:Number(hero === 'green'), blue:Number(hero === 'blue')},
    }));
  }
  const game = room.game, color = seat.color, player = game?.players[color];
  if (!player || player.exitedBoard || game.phase === 'complete') return [];
  if (game.zeusResponse || game.stormResponse || game.beggingResponse || game.soloStormResponse || game.helenLook ||
      game.stormEncounter || game.stormGroup || game.seaRepair || game.insideInformation || game.interceptPlunder ||
      game.arrivalDrawsPending) return [];
  if (game.trialMeeting) return room.advancedTrialCombat ? [] : trial(room, seat);
  const active = game.activePlayer === color;
  if (game.phase === 'hospitality' && game.encounterStep === 'hosting') {
    const attempt = game.sack ?? game.diplomacy;
    if (attempt?.roll && !attempt.giftsDrawn && !attempt.heroGiftsDrawn && !attempt.loading && (active || game.diceResponse)) {
      const roll = attempt.roll, target = attempt.target ?? 2 * attempt.rank;
      const {move} = dicePlay(player.themeHand, game.activePlayer, roll.dice, diff => {
        const margin = diff + roll.total - roll.difference - target;
        const value = margin > 0 ? 1 : game.sack ? margin * 0.11 : 0;
        return value * (active ? 1 : -1);
      });
      if (move) return [{action:move, features:{}}];
    }
    const palace = palaceById(game.palaceId);
    if (active && palace && !game.encounter && !game.palaceChoice && !game.diceResponse && player.themeHand.length <= 7)
      return encounter(room, seat, palace);
  }
  if (active && player.themeHand.length <= 7 && game.phase === 'voyage' && ['resolve','fair-wind'].includes(game.voyageStage) && !game.diceResponse)
    return sailing(room, seat);
  return [];
}

/** Night Attack consumes the loading window. Arrange the gifts first, then use the lower target. */
export function nightAttack(room: Room, color: PlayerColor): RoomAction | undefined {
  const game = room.game, e = game.encounter;
  if (!e || game.activePlayer !== color || game.palaceChoice !== 'hospitality' || game.encounterStep !== 'hosting' ||
      e.name === 'Ambush' || e.needsValue || e.drawPending || isSacked(game,game.palaceId)) return;
  const path = game.players[color].themeHand.find(c => themeCardName(c) === 'night-attack');
  const palace = palaceById(game.palaceId);
  if (!path || !palace) return;
  const target = palace.rank - strengths(room,color).sack;
  if (odds(target) >= (game.turn >= 8 ? .3 : .5)) return {type:'play-theme',path};
}

/** Bonus uses the seat's private observations. Only public rows can go across the wire. */
export function rankedMoves(plan: Proposal[], scores?: number[], model: Coefficients = captainWeights): RoomAction[] {
  if (!plan.length) return [];
  if (plan.length === 1) return [plan[0].action];
  const values = scores ?? scoreMoves(plan.map(p => p.features), model);
  return plan.map((p,i) => ({action:p.action, score:values[i] + (p.bonus ?? 0)})).sort((a,b) => b.score - a.score).map(p => p.action);
}

/** A bounded greedy load. Flips choose the best face once, stacks merge, replacements strictly increase value. */
export function captainCargo(room: Room, color: PlayerColor, model: Coefficients = captainWeights): RoomAction[] {
  const game = room.game, cargo = game.players[color].cargo;
  const fresh = newGiftIds(game);
  if (!fresh.length || game.encounter?.market && !game.encounter.market.complete) return [];
  const damage = cargo.find(g => g.kind === 'damage');
  if (damage) {
    const rope = cargo.find(g => canRepairWithRope(g,damage));
    if (rope) return [{type:'repair-with-rope',id:rope.id,targetId:damage.id}];
  }
  if (cargo.some(g => isShipBound(g) && !g.slot)) return [];
  const value = (gift: Gift) => {
    if (gift.kind === 'expert') return 100;
    const name = catalogGift(gift)?.names?.[giftFace(gift)];
    const bonus = (giftCombatRole(gift) ? model.gear : isPalaceSoldier(gift) ? model.soldier : 0) * Math.min(1, (12 - game.turn) / 3);
    return giftFame(gift) * (name === 'Tin Ingot' || name === 'Copper Ingot' ? model.metal : 1) + bonus;
  };
  for (const gift of cargo) if (!gift.components && fresh.includes(gift.id) && !gift.kind && value({...gift, faceUp:!gift.faceUp}) > value(gift))
    return [{type:'flip-cargo', id:gift.id}];
  const goods = cargo.filter(g => !isShipBound(g));
  for (let i = 0; i < goods.length; i++) for (let j = i+1; j < goods.length; j++) if (canStackGifts(goods[i], goods[j])) {
    const [target,source] = goods[j].slot ? [goods[j],goods[i]] : [goods[i],goods[j]];
    return [{type:'stack-gifts', id:source.id, targetId:target.id}];
  }
  let best = 0, move: RoomAction;
  for (const gift of goods) if (!gift.slot) for (const slot of slots) {
    if (!canReplaceCargo(cargo, gift, slot.id)) continue;
    const displaced = slot.id === 'gift-1' ? null : cargo.find(g => g.slot === slot.id);
    const gain = value(gift) - (displaced ? value(displaced) : 0);
    if (gain > best) { best = gain; move = {type:'move-cargo', id:gift.id, slot:slot.id}; }
  }
  return move ? [move] : [];
}

import type { Gift, Palace, Room, RoomAction, Seat } from '../contracts.ts';
import type { Coefficients } from './captain-policy.ts';
import { upkeepCanAct, upkeepOwner } from './game-state.ts';
import { palaces, palaceById } from './palaces.ts';
import { canStorePalaceGift, isPalaceSoldier, palaceGiftArea } from './palace-gifts.ts';
import { canStackGifts, combineGifts, giftComponents, giftFame } from './gift-stacks.ts';
import { tradeableGifts, tradeNeighbors, validTradeOffer } from './upkeep-trade.ts';
import { ORACLE_COST } from './payment-costs.ts';
import { isShipBound } from './ship-slots.ts';

const stock = (room: Room, site: Palace) => tradeableGifts(room,site).map(([id,g]) => ({...g,id}));

// Include two-for-one offers so a palace can combine surplus with a stored gift.
function bundles(room: Room, site: Palace) {
  const ids = stock(room,site).map(g => g.id);
  return ids.flatMap((id,i) => [[id], ...ids.slice(i+1).map(other => [id,other])]);
}

// Use public goods only. A gift left in circulation at the end of trade is lost.
// Estimate both sides independently, including the slot freed by the outgoing gift.
function gain(room: Room, site: Palace, give: string[], take: string[], w: Coefficients) {
  const retained = stock(room,site).filter(g => palaceGiftArea(g) === 'stored');
  const remaining = retained.filter(g => !give.includes(g.id));
  const value = (g: Gift) => giftFame(g) + (isPalaceSoldier(g) ? w.garrison * (12-room.game.turn)/11 : 0);
  let delta = 0;
  for (const g of retained) if (give.includes(g.id)) delta -= value(g);
  for (const id of take) {
    const gift = {...room.boardGifts[id],id};
    if (!canStorePalaceGift(gift, remaining, site.rank)) continue;
    delta += value(gift);
    const partner = remaining.find(other => canStackGifts(gift,other));
    if (partner) {
      const extra = giftFame(combineGifts(partner,gift)) - giftFame(partner) - giftFame(gift);
      delta += Math.max(0,extra + w.barter);
    }
    remaining.push(gift);
  }
  return delta;
}

export function tradeMove(room: Room, seat: Seat, w: Coefficients): RoomAction | undefined {
  const game = room.game, color = seat.color;
  if (game.phase !== 'upkeep' || game.upkeep?.stage !== 'trade') return;
  const pending = game.upkeep.offer;
  if (pending) {
    if (pending.to !== color) return;
    const offer = validTradeOffer(room,pending.from,pending);
    const accept = offer && gain(room,palaceById(offer.toPalace)!,offer.take,offer.give,w) > 0;
    return {type:'answer-upkeep-trade',choice:accept ? 'accept' : 'decline'};
  }
  if (!upkeepCanAct(game,color) || seat.botMemory?.offeredTurn === game.turn) return;
  let best = 0, move: RoomAction | undefined;
  for (const from of palaces) {
    if (upkeepOwner(game,from.id) !== color) continue;
    const available = bundles(room,from);
    for (const to of palaces) {
      const owner = upkeepOwner(game,to.id);
      if (!owner || owner === color || !tradeNeighbors(from.id,to.id,game)) continue;
      for (const take of bundles(room,to)) for (const give of available) {
        if (give.length + take.length > 3) continue;
        const mine = gain(room,from,give,take,w);
        if (mine <= 0) continue;
        const theirs = gain(room,to,take,give,w);
        if (theirs <= 0) continue;
        const score = mine + Math.min(mine,theirs);
        if (score > best) {
          best = score;
          move = {type:'propose-upkeep-trade',offer:{fromPalace:from.id,toPalace:to.id,give,take}};
        }
      }
    }
  }
  return move;
}

/** Cheapest printed fame given up for a theme draw. The Oracle values some
 * gifts differently, and paying with unladen gifts costs no ship fame. */
export function oraclePurchase(room: Room, seat: Seat, w: Coefficients): RoomAction | undefined {
  const game = room.game, player = game.players[seat.color];
  if (game.activePlayer !== seat.color || game.phase !== 'hospitality' || game.encounterStep !== 'oracle'
    || game.oracleChoice || game.helenLook || player.themeHand.length >= 7 || game.turn >= 12) return;
  const budget = w.oracle * (12-game.turn)/11 * (1-player.themeHand.length/8);
  if (budget <= 0) return;
  const plans = [{cost:0,ids:[] as string[]}];
  for (const g of player.cargo) {
    if (!g.id || g.kind === 'expert' || isShipBound(g) || giftComponents(g).some(isPalaceSoldier)) continue;
    const credit = giftFame(g,'theme');
    if (credit <= 0) continue;
    for (let i=ORACLE_COST-1; i>=0; i--) {
      if (!plans[i]) continue;
      const next = Math.min(ORACLE_COST,i+credit), cost = plans[i].cost + (g.slot ? giftFame(g) : 0);
      if (cost <= budget && (!plans[next] || cost < plans[next].cost)) plans[next] = {cost,ids:[...plans[i].ids,g.id]};
    }
  }
  if (plans[ORACLE_COST]) return {type:'choose-oracle',choice:'theme',giftIds:plans[ORACLE_COST].ids};
}

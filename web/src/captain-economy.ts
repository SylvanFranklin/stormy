import type { Gift, PlayerColor, Room, RoomAction } from '../contracts.ts';
import type { Coefficients } from './captain-policy.ts';
import { upkeepCanAct, upkeepEntry, upkeepOwner } from './game-state.ts';
import { hasExpert } from './experts.ts';
import { palaces, palaceById } from './palaces.ts';
import { canStorePalaceGift, isPalaceSoldier, palaceGiftArea } from './palace-gifts.ts';
import { canStackGifts, combineGifts, giftComponents, giftFame, giftStackInfo } from './gift-stacks.ts';
import { tradeableGifts, tradeNeighbors } from './upkeep-trade.ts';
import { giftWeight, isShipBound } from './ship-slots.ts';
import { allianceGiftValue, allianceAllyPayments, allianceAllyPaymentGifts, allianceCard, diplomacyPaymentTotal } from './alliance-payment.ts';
import { isThemePlayable } from './theme-implementation.ts';

const stored = (gift: Gift) => palaceGiftArea(gift) === 'stored';

/** Compare both faces, retaining a gift, merging, replacing and exporting surplus.
 * A zero gain means pass. Recompute after each accepted action using only visible holdings. */
export function palaceMove(room: Room, color: PlayerColor, w: Coefficients): RoomAction | undefined {
  const game = room.game;
  if (!upkeepCanAct(game, color)) return;
  const entry = upkeepEntry(game, color);
  const trade = game.upkeep?.stage === 'trade';
  const sites = palaces.filter(p => trade ? upkeepOwner(game,p.id) === color : p.id === entry?.palaceId)
    .map(p => ({p, goods: tradeableGifts(room,p).map(([id,gift]) => ({...gift,id}))}));
  const future = (12 - game.turn) / 11;
  const value = (g: Gift) => giftWeight(g) === 'light' ? 0 :
    w.reserve + w.palaceFame * giftFame(g) + w.frontFace * Number(!!g.faceUp)
    + w.garrison * giftComponents(g).filter(isPalaceSoldier).length * future
    + w.commodity * Number(!!giftStackInfo(g)) * future;
  let best = 0, move: RoomAction | undefined;
  function consider(gain: number, action: RoomAction) {
    if (gain > best + 1e-9) { best = gain; move = action; }
  }
  // Flip only newly drawn singles. An intrinsic face score prevents repeated flips.
  for (const {goods} of sites) for (const gift of goods) {
    if (!gift.components && entry?.giftIds.includes(gift.id))
      consider(value({...gift,faceUp:!gift.faceUp}) - value(gift), {type:'flip-upkeep-gift',id:gift.id});
  }
  if (move) return move;
  for (const {p, goods} of sites) for (const gift of goods) {
    for (const target of goods) {
      if (!canStackGifts(gift,target) || (stored(gift) && !stored(target))) continue;
      const cost = stored(gift) && stored(target) ? value(gift) + value(target) : Math.max(value(gift),value(target));
      consider(value(combineGifts(target,gift)) - cost + w.merge, {type:'stack-gifts',id:gift.id,targetId:target.id});
    }
    if (stored(gift) || giftWeight(gift) === 'light') continue;
    if (canStorePalaceGift(gift,goods,p.rank)) {
      consider(value(gift), {type:'move-upkeep-gift',id:gift.id,slot:'stored'});
    } else if (!trade) {
      // Release a slot only for a strictly better replacement in the same pool.
      for (const old of goods) if (stored(old) && isPalaceSoldier(old) === isPalaceSoldier(gift))
        consider(value(gift) - Math.max(0,value(old)), {type:'move-upkeep-gift',id:old.id,slot:'circulating'});
    }
    // Surplus can use a free slot or join a compatible stack at a full palace.
    // A circulating gift beside a matching stack cannot travel to another full palace.
    if (trade) for (const dest of sites) {
      if (!tradeNeighbors(p.id,dest.p.id,game)) continue;
      const match = dest.goods.find(other => stored(other) && canStackGifts(gift,other));
      const stackGain = match ? value(combineGifts(match,gift)) - value(match) + w.merge : 0;
      const space = canStorePalaceGift(gift,dest.goods,dest.p.rank);
      if (!space && (stackGain <= 0 || goods.some(other => stored(other) && canStackGifts(gift,other)))) continue;
      const gain = space ? value(gift) + w.transfer : stackGain;
      consider(gain, {type:'trade-upkeep-gift',id:gift.id,palaceId:dest.p.id});
    }
  }
  return move;
}

/** An alliance card can spend matching goods from nearby allies. Stage a complete
 * payment so the next roll needs no extra cargo and cannot strand an invalid offer. */
export function allyPayment(room: Room, color: PlayerColor, w: Coefficients): RoomAction | undefined {
  const game = room.game, attempt = game.diplomacy;
  if (game.activePlayer !== color || !attempt || attempt.roll || attempt.automatic || attempt.beggedOff ||
      attempt.alliancePayments?.length) return;
  const palace = palaceById(game.palaceId);
  if (!palace) return;
  const rank = Math.max(0, palace.rank - Number(!!attempt.supplyShortage));
  const target = 2*rank - Number(game.season === 'autumn') - Number(color === 'blue')
    - Number(hasExpert(game.players[color].cargo, 'Chief Herald')) - (attempt.cautionBonus || 0) - (attempt.marriageBonus || 0);
  const wins = (difficulty: number) => difficulty < 0 ? 36 : ([30,20,12,6,2][difficulty] ?? 0);
  let best = 0, move: RoomAction | undefined;
  for (const path of game.players[color].themeHand) {
    const kind = allianceCard(path);
    if (!kind || kind === 'diplomatic-marriage' || !isThemePlayable(path)) continue;
    const options = allianceAllyPayments(room,color,kind).sort((a,b) => giftFame(a.gift)-giftFame(b.gift));
    const cargo = game.players[color].cargo.filter(g => g.id && g.slot && !isShipBound(g)
      && giftComponents(g).every(part => allianceGiftValue(part,kind)))
      .sort((a,b) => giftFame(a)-giftFame(b));
    // Compare allied, ship-only and mixed payments. Keep cards that cannot
    // change the odds, and never stage a partial payment below the minimum.
    for (let n=0; n<=options.length; n++) {
      const selected = options.slice(0,n);
      const allies = allianceAllyPaymentGifts(selected,kind);
      for (let m=0; m<=cargo.length; m++) {
        const ship = cargo.slice(0,m);
        const gifts = [...allies,...ship];
        const paid = diplomacyPaymentTotal(gifts.map(gift => ({gift,cards:[path]})));
        if (paid < 3) continue;
        const improvement = (wins(target - Math.floor(paid/3)) - wins(target)) / 36;
        if (!improvement) continue;
        const defenders = gifts.flatMap(giftComponents).filter(isPalaceSoldier).length;
        const cost = gifts.reduce((sum,g) => sum + giftFame(g),0);
        const gain = w.spend * improvement * 10 - w.palaceFame * cost - w.garrison * defenders;
        if (gain > best) {
          best = gain;
          move = {type:'pay-alliance-card', path, giftIds:ship.map(g=>g.id!), selections:selected.map(({rootId,partId}) => ({rootId,partId}))};
        }
      }
    }
  }
  return move;
}

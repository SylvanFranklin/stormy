/**
 * Bot cargo management (feature "cargo" in src/bot-config.ts).
 * Level 0: load whatever fits (transfer-cargo "take", added by src/bot.ts), and flip damage that fits
 * nowhere.
 * Level 1: place new damage where it costs least (never the third heavy shipwreck space if avoidable,
 * never over the best gifts), choose faces of new gifts and keep the highest-fame gifts aboard, and
 * offer light gifts for diplomacy when the expected alliance is worth more than the gifts.
 * Level 2: also plans stacks and copper and tin sets for fame, and repairs damage with Rope.
 *
 * Every plan is a target ship layout that depends only on the gifts available, not on where they are
 * now. The bot acts only while the ship scores less than the target, so each step moves toward one
 * fixed goal and cannot loop.
 */
import type { Gift, PlayerColor, Room, RoomAction } from '../contracts.ts';
import { giftSlots, giftWeight, isRats, loadingOrder, unstowedRats } from './ship-slots.ts';
import { catalogGift, canRepairWithRope, giftComponents, giftCount, giftFace, giftFame, giftStackInfo, newGiftIds } from './gift-stacks.ts';
import { canFlipDamage, stormAllowsSwept } from './damage-rules.ts';
import { cargoLoading } from './gift-actions.ts';
import { diplomacyGiftWithAlliance } from './alliance-payment.ts';
import { playerFame } from './fame.ts';
import { hasExpert } from './experts.ts';
import { isActiveAlly, palaceById, palaces } from './palaces.ts';
import { palaceBoardGifts } from './palace-gifts.ts';

/** Where cargo decisions come up. */
export type CargoContext = 'paris' | 'hospitality' | 'storm' | 'end' | 'plunder';

/**
 * Flips for new damage that transfer-cargo cannot place. A face that needs no space (swept) is best,
 * then light (the light space has no limit), then heavy (it fills the shipwreck spaces). Flips only
 * ever move to a better face, so they cannot loop.
 */
const faceRank: Record<string, number> = {swept: 3, light: 2, heavy: 1, medium: 0};
export function damageMoves(room: Room, color: PlayerColor): RoomAction[] {
  const cargo = room.game!.players[color].cargo;
  const otherFace = (gift: Gift) => gift.weights?.[gift.faceUp === false ? 'front' : 'back'] ?? '';
  const unplaced = cargo.filter(gift => gift.kind === 'damage' && !gift.slot);
  const flips: RoomAction[] = unplaced.filter(gift => (faceRank[otherFace(gift)] ?? -1) > (faceRank[giftWeight(gift) ?? ''] ?? -1))
    .map(gift => ({type: 'flip-cargo', id: gift.id}));
  return [...flips, ...makeRoomForDamage(cargo, unplaced)];
}
/**
 * Damage that fits nowhere can still get a space when damage already in a shared heavy/medium space
 * (gift-3, gift-7) moves to a space only it fits, over a gift if need be. For example, new medium damage
 * with every medium space full of damage: heavy damage in gift-3 moves to gift-4, and the new damage
 * takes gift-3. Damage only ever leaves the shared spaces, so this cannot loop.
 */
function makeRoomForDamage(cargo: Gift[], unplaced: Gift[]): RoomAction[] {
  const only = {heavy: ['gift-4', 'gift-5', 'gift-6'], medium: ['gift-2', 'gift-8']} as const;
  const actions: RoomAction[] = [];
  for (const weight of new Set(unplaced.map(gift => giftWeight(gift)))) {
    if (weight !== 'heavy' && weight !== 'medium') continue;
    const other = weight === 'heavy' ? 'medium' : 'heavy';
    // An empty space first, then the gift worth the least; never over damage, Rats or an expert.
    const targets = only[other].filter(slot => !cargo.some(gift => gift.slot === slot && (gift.kind === 'damage' || gift.kind === 'expert' || isRats(gift))))
      .sort((a, b) => occupantFame(cargo, a) - occupantFame(cargo, b));
    if (!targets.length) continue;
    for (const slot of ['gift-3', 'gift-7']) {
      const mover = cargo.find(gift => gift.kind === 'damage' && gift.slot === slot && giftWeight(gift) === other);
      if (mover) actions.push({type: 'move-cargo', id: mover.id, slot: targets[0]});
    }
  }
  return actions;
}
const occupantFame = (cargo: Gift[], slot: string) => cargo.filter(gift => gift.slot === slot).reduce((sum, gift) => sum + giftFame(gift), 0);

// ---- Gift values ----------------------------------------------------------------------------------

type Face = 'front' | 'back';
const faced = (gift: Gift, face: Face): Gift => ({...gift, faceUp: face === 'front'});
const faceName = (gift: Gift) => (catalogGift(gift)?.names || gift.names)?.[giftFace(gift)]?.toLowerCase() ?? '';
/** Experts give their bonus only aboard; keep them before any gift. */
const EXPERT_VALUE = 50;
const value = (gift: Gift) => gift.kind === 'expert' ? EXPERT_VALUE : giftFame(gift);
const ingot = (gift: Gift) => { const name = faceName(gift); return name === 'copper ingot' ? 'copper' : name === 'tin ingot' ? 'tin' : null; };

/** Copper and tin fame already scored at allied palaces: a set multiplies with them (src/fame.ts). */
function alliedIngots(room: Room, color: PlayerColor) {
  const totals = {copper: 0, tin: 0};
  for (const palace of palaces) if (isActiveAlly(room.game, palace.id, color)) {
    for (const gift of palaceBoardGifts(room, palace)) { const kind = ingot(gift); if (kind) totals[kind] += giftFame(gift); }
  }
  return totals;
}
/** Ship score of a set of aboard gifts. Level 1 adds printed fame; level 2 also scores copper and tin sets. */
function scorer(room: Room, color: PlayerColor, level: number) {
  const base = level >= 2 ? alliedIngots(room, color) : {copper: 0, tin: 0};
  return (gifts: Gift[]) => {
    if (level < 2) return gifts.reduce((sum, gift) => sum + value(gift), 0);
    const totals = {...base}; let other = 0;
    for (const gift of gifts) { const kind = ingot(gift); if (kind) totals[kind] += giftFame(gift); else other += value(gift); }
    const pair = totals.copper && totals.tin ? totals.copper * totals.tin : totals.copper + totals.tin;
    const before = base.copper && base.tin ? base.copper * base.tin : base.copper + base.tin;
    return other + pair - before;
  };
}

// ---- Ship spaces ----------------------------------------------------------------------------------

type SlotClass = 'light' | 'medium' | 'heavy' | 'hybrid';
const slotClass = (id: string): SlotClass => {
  const weights = giftSlots.find(slot => slot.id === id)?.weights || [];
  return weights.length > 1 ? 'hybrid' : weights[0] as SlotClass;
};
const fitsClass = (weight: string | null, cls: SlotClass) => cls === 'hybrid' ? weight === 'heavy' || weight === 'medium' : weight === cls;
const SHIPWRECK_SLOTS = ['gift-4', 'gift-5', 'gift-6'];
const SWEPT_COST = 20;
const heavyDamageIn = (cargo: Gift[], slot: string) => cargo.some(gift => gift.kind === 'damage' && gift.slot === slot && giftWeight(gift) === 'heavy');

// ---- Damage placement (level 1+) ------------------------------------------------------------------

/**
 * Place the first unplaced damage where it costs least: a free space, over the cheapest gift, or
 * (when all else costs much) a swept face. Light damage crushes the light space, so its cost is the gifts there. The third heavy
 * damage in the middle spaces wrecks the ship, so it goes there only when no other place exists.
 */
function damagePlacement(room: Room, color: PlayerColor, cargo: Gift[]): RoomAction[] {
  const game = room.game!;
  const damage = cargo.find(gift => gift.kind === 'damage' && !gift.slot);
  if (!damage) return [];
  const current = giftFace(damage) as Face, other: Face = current === 'front' ? 'back' : 'front';
  const faces: Face[] = [current, ...(canFlipDamage(game, damage, color) ? [other] : [])];
  const lightValue = cargo.filter(gift => gift.slot === 'gift-1' && !['damage', 'expert'].includes(gift.kind || '')).reduce((sum, gift) => sum + value(gift), 0);
  const order = loadingOrder().map(slot => slot.id);
  let best: {cost: number; face: Face; slot: string | null} | null = null;
  for (const face of faces) {
    const weight = damage.weights?.[face];
    if (weight === 'swept') {
      // A swept ship can find no open palace and wreck, so sweep only to save much more than a gift.
      if (stormAllowsSwept(game, color) && (!best || SWEPT_COST < best.cost)) best = {cost: SWEPT_COST, face, slot: null as string | null};
      continue;
    }
    for (const id of order) {
      if (!fitsClass(weight ?? null, slotClass(id))) continue;
      const occupants = cargo.filter(gift => gift.slot === id);
      let cost: number;
      if (id === 'gift-1') cost = lightValue;
      else if (!occupants.length) cost = 0;
      else if (occupants.some(gift => gift.kind === 'damage' || gift.kind === 'expert')) continue;
      else cost = occupants.reduce((sum, gift) => sum + (isRats(gift) ? -1 : value(gift)), 0);
      if (weight === 'heavy' && SHIPWRECK_SLOTS.includes(id)) {
        const others = SHIPWRECK_SLOTS.filter(slot => slot !== id && heavyDamageIn(cargo, slot)).length;
        cost += others === 2 ? 1000 : others;
      }
      if (!best || cost < best.cost) best = {cost, face, slot: id};
    }
  }
  if (!best) return [];
  if (best.face !== current) return [{type: 'flip-cargo', id: damage.id}];
  return best.slot ? [{type: 'move-cargo', id: damage.id, slot: best.slot}] : [];
}

// ---- Rope repairs (level 2) -----------------------------------------------------------------------

const ropeFace = (gift: Gift): Face | null => {
  const names = (catalogGift(gift) || gift).names;
  return names?.front === 'Rope' ? 'front' : names?.back === 'Rope' ? 'back' : null;
};
/** A Rope (aboard, or new and flippable to its Rope face) and the damage it should repair. */
function ropePlan(room: Room, color: PlayerColor, cargo: Gift[], flippable: Set<string>) {
  const game = room.game!;
  if (game.activePlayer !== color || game.repairDelayPending || !cargoLoading(room) || game.stormEncounter?.stage === 'result') return null;
  const rope = cargo.find(gift => !gift.components && gift.kind !== 'damage' && ropeFace(gift) && (giftFace(gift) === ropeFace(gift) || flippable.has(gift.id!)));
  if (!rope) return null;
  // Worst damage first: heavy in the shipwreck spaces, then any damage that blocks a medium or heavy space.
  const rank = (gift: Gift) => (SHIPWRECK_SLOTS.includes(gift.slot || '') ? 3 : 0) + (giftWeight(gift) === 'heavy' ? 2 : giftWeight(gift) === 'medium' ? 1 : 0);
  const damage = cargo.filter(gift => gift.kind === 'damage' && gift.slot && giftWeight(gift) !== 'light')
    .sort((a, b) => rank(b) - rank(a) || a.slot!.localeCompare(b.slot!))[0];
  return damage ? {rope, damage} : null;
}
function ropeActions(plan: {rope: Gift; damage: Gift}): RoomAction[] {
  if (giftFace(plan.rope) !== ropeFace(plan.rope)) return [{type: 'flip-cargo', id: plan.rope.id}];
  return canRepairWithRope(plan.rope, plan.damage) ? [{type: 'repair-with-rope', id: plan.rope.id, targetId: plan.damage.id}] : [];
}

// ---- Gift layout planning (level 1+) --------------------------------------------------------------

interface Unit { ids: string[]; gift: Gift; weight: string | null }
interface Layout { score: number; units: Unit[]; faces: Map<string, Face>; aboard: Unit[] }

/** Choose units for the free spaces, best first; spaces of one weight fill before the shared ones. */
function assign(units: Unit[], free: Record<SlotClass, number>, rank: (unit: Unit) => number) {
  const left = {...free}, aboard: Unit[] = [];
  for (const unit of [...units].sort((a, b) => rank(b) - rank(a) || a.ids[0].localeCompare(b.ids[0]))) {
    const w = unit.weight;
    if (w === 'light') aboard.push(unit);
    else if ((w === 'heavy' || w === 'medium') && left[w] > 0) { left[w]--; aboard.push(unit); }
    else if ((w === 'heavy' || w === 'medium') && left.hybrid > 0) { left.hybrid--; aboard.push(unit); }
  }
  return aboard;
}
/** Stack groups: per stack key, merging the largest units first (stack values grow faster than counts). */
function groupings(units: Unit[], limit: number): Unit[][] {
  const byKey = new Map<string, Unit[]>();
  for (const unit of units) {
    const key = giftStackInfo(unit.gift)?.key;
    if (key) byKey.set(key, [...(byKey.get(key) || []), unit]);
  }
  let results: Unit[][] = [units];
  for (const group of byKey.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => giftCount(b.gift) - giftCount(a.gift) || a.ids[0].localeCompare(b.ids[0]));
    const next: Unit[][] = [];
    for (const list of results) for (let take = 2; take <= group.length; take++) {
      const merged = group.slice(0, take);
      const gift: Gift = {...merged[0].gift, components: merged.flatMap(unit => giftComponents(unit.gift))};
      next.push([...list.filter(unit => !merged.includes(unit)), {ids: merged.flatMap(unit => unit.ids), gift, weight: merged[0].weight}]);
    }
    results = [...results, ...next];
    if (results.length > limit) break;
  }
  return results;
}
function bestLayout(room: Room, color: PlayerColor, level: number, items: Gift[], flippable: Set<string>, free: Record<SlotClass, number>): Layout | null {
  const score = scorer(room, color, level);
  const flips = items.filter(gift => flippable.has(gift.id!)).sort((a, b) => a.id!.localeCompare(b.id!)).slice(0, 7);
  let best: Layout | null = null;
  for (let mask = 0; mask < 1 << flips.length; mask++) {
    const faces = new Map<string, Face>(flips.map((gift, index) => [gift.id!, mask & (1 << index) ? 'front' : 'back']));
    const units: Unit[] = items.map(gift => {
      const shown = faces.has(gift.id!) ? faced(gift, faces.get(gift.id!)!) : gift;
      return {ids: [gift.id!], gift: shown, weight: giftWeight(shown)};
    });
    for (const option of level >= 2 ? groupings(units, 64) : [units]) {
      const ranks = level >= 2 ? [(unit: Unit) => value(unit.gift), (unit: Unit) => value(unit.gift) + (ingot(unit.gift) ? 10 : 0)] : [(unit: Unit) => value(unit.gift)];
      for (const rank of ranks) {
        const aboard = assign(option, free, rank);
        const total = score(aboard.map(unit => unit.gift));
        if (!best || total > best.score + 1e-9) best = {score: total, units: option, faces, aboard};
      }
    }
  }
  return best;
}

/** Steps toward the best layout: flips, unloading, stacking, then placing. */
function layoutActions(room: Room, color: PlayerColor, level: number, cargo: Gift[], flippable: Set<string>, rope: Gift | null): RoomAction[] {
  const fixed = cargo.filter(gift => gift.slot && (gift.kind === 'damage' || isRats(gift)));
  const items = cargo.filter(gift => gift.kind !== 'damage' && !isRats(gift) && gift !== rope && giftWeight(gift) !== null);
  const free: Record<SlotClass, number> = {light: Infinity, medium: 0, heavy: 0, hybrid: 0};
  for (const slot of giftSlots) if (slot.id !== 'gift-1' && !fixed.some(gift => gift.slot === slot.id)) free[slotClass(slot.id)]++;
  const plan = bestLayout(room, color, level, items, flippable, free);
  if (!plan) return [];
  const score = scorer(room, color, level);
  const now = score(items.filter(gift => gift.slot));
  if (plan.score <= now + 1e-9) return [];

  const aboardIds = new Set(plan.aboard.flatMap(unit => unit.ids));
  const byId = new Map(items.map(gift => [gift.id!, gift]));
  // 1. Turn new gifts that will be aboard to their planned face.
  for (const id of aboardIds) {
    const face = plan.faces.get(id), gift = byId.get(id)!;
    if (face && giftFace(gift) !== face) return [{type: 'flip-cargo', id}];
  }
  // 2. Unload gifts that the plan leaves behind, to make room.
  const leave = items.filter(gift => gift.slot && !aboardIds.has(gift.id!) && gift.kind !== 'expert');
  if (leave.length) return leave.slice(0, 2).map((gift): RoomAction => ({type: 'move-cargo', id: gift.id, slot: null}));
  // 3. Stack planned groups onto a gift that is already aboard, if any.
  for (const unit of plan.aboard) if (unit.ids.length > 1) {
    const parts = unit.ids.map(id => byId.get(id)!);
    const anchor = parts.find(gift => gift.slot) || parts[0];
    const source = parts.find(gift => gift !== anchor);
    if (source) return [{type: 'stack-gifts', id: source.id, targetId: anchor.id}];
  }
  // 4. Place each unit: keep a gift in a space that suits it, else use a free space of its weight.
  const taken = new Map<string, number>();
  const use = (id: string) => taken.set(id, (taken.get(id) || 0) + 1);
  for (const gift of fixed) use(gift.slot!);
  const placed = plan.aboard.map(unit => byId.get(unit.ids[0])!);
  const waiting: Gift[] = [];
  for (const gift of placed) {
    const cls = gift.slot ? slotClass(gift.slot) : null;
    if (cls && fitsClass(giftWeight(gift), cls) && (cls === 'light' || !taken.get(gift.slot!))) use(gift.slot!);
    else waiting.push(gift);
  }
  const capacity = (id: string) => id === 'gift-1' ? Infinity : 1;
  for (const gift of waiting) {
    const w = giftWeight(gift);
    const choices = w === 'light' ? ['gift-1'] : [...loadingOrder().filter(slot => slot.weights.length === 1), ...loadingOrder().filter(slot => slot.weights.length > 1)]
      .map(slot => slot.id).filter(id => fitsClass(w, slotClass(id)));
    const slot = choices.find(id => (taken.get(id) || 0) < capacity(id));
    if (slot) { use(slot); return [{type: 'move-cargo', id: gift.id, slot}]; }
  }
  return [];
}

// ---- Loop guard ----------------------------------------------------------------------------------

/** A last guard against plans that never settle: a bot stops planning cargo after many steps in one place. */
const steps = new WeakMap<object, Map<string, number>>();
function allowStep(room: Room, color: PlayerColor) {
  const game = room.game!;
  const key = [color, game.turn, game.phase, game.encounterStep, game.palaceId, game.stormEncounter?.stage, game.stormGroup?.players?.[color]?.stage].join('|');
  const owner = (room.lobby || room) as object, map = steps.get(owner) || new Map<string, number>();
  steps.set(owner, map);
  const count = (map.get(key) || 0) + 1;
  if (map.size > 50) map.clear();
  map.set(key, count);
  return count <= 60;
}

/** Cargo actions tried before the default "take everything that fits" in this context. Level 0 adds none. */
export function cargoActions(room: Room, color: PlayerColor, level: number, context: CargoContext): RoomAction[] {
  const game = room.game;
  const cargo = game?.players?.[color]?.cargo;
  if (!level || !game || !cargo || context === 'plunder') return [];
  // Harbor Market has its own Rats rules; leave it to the default loading.
  if (game.encounter?.market && !game.encounter.market.complete) return [];
  const loading = cargoLoading(room) || !!game.stormGroup?.players?.[color] && ['result', 'cargo', 'shipwreck'].includes(game.stormGroup.players[color].stage || '');
  if (!loading) return [];
  const actions = (): RoomAction[] => {
    const isNew = new Set(game.phase === 'paris' || game.phase === 'hospitality' ? newGiftIds(game) : []);
    const flippable = new Set(cargo.filter(gift => isNew.has(gift.id!) && !gift.components && gift.kind !== 'damage' && gift.kind !== 'expert').map(gift => gift.id!));
    const rope = level >= 2 ? ropePlan(room, color, cargo, flippable) : null;
    if (rope) { const list = ropeActions(rope); if (list.length) return list; }
    if (cargo.some(gift => gift.kind === 'damage' && !gift.slot)) return damagePlacement(room, color, cargo);
    if (unstowedRats(cargo)) return [];
    return layoutActions(room, color, level, cargo, flippable, rope?.rope ?? null);
  };
  const list = actions();
  return list.length && allowStep(room, color) ? list : [];
}

// ---- Diplomacy ------------------------------------------------------------------------------------

/** Chance that the difference of two dice is at least n. */
const atLeast = (n: number) => n <= 0 ? 1 : [36, 30, 20, 12, 6, 2, 0][Math.min(n, 6)] / 36;

/** Gifts to offer as payment for a diplomacy roll; level 0 offers none. */
export function diplomacyGifts(room: Room, color: PlayerColor, level: number): string[] {
  const game = room.game, diplomacy = game?.diplomacy, palace = palaceById(game?.palaceId);
  if (!level || !game || !diplomacy || diplomacy.roll || diplomacy.automatic || diplomacy.beggedOff || game.palaceChoice !== 'diplomacy' || game.activePlayer !== color || !palace) return [];
  const cargo = game.players[color].cargo, cards = diplomacy.allianceCards || [];
  // Gain: fame the palace's gifts add at once, plus what an ally makes in later years.
  const allied = {...room, game: {...game, alliances: {...(game.alliances || {}), [palace.id]: [color]}}} as Room;
  const gain = playerFame(allied, color) - playerFame(room, color) + 3 * palace.rank;
  if (gain <= 0) return [];
  const rank = diplomacy.supplyShortage ? Math.max(0, palace.rank - 1) : palace.rank;
  const bonus = (game.season === 'autumn' ? 1 : 0) + (diplomacy.cautionBonus || 0) + (diplomacy.marriageBonus || 0) + (color === 'blue' ? 1 : 0) + (hasExpert(cargo, 'Chief Herald') ? 1 : 0);
  // Success needs difference + modifiers > 2 × rank.
  const chance = (gifts: number) => atLeast(2 * rank + 1 - bonus - gifts);
  const offer = cargo.filter(gift => gift.slot && gift.kind !== 'expert' && !isRats(gift) && diplomacyGiftWithAlliance(gift, cards))
    .sort((a, b) => giftFame(a, 'alliance') - giftFame(b, 'alliance') || a.id!.localeCompare(b.id!)).slice(0, 10);
  const score = scorer(room, color, level), aboard = cargo.filter(gift => gift.slot && gift.kind !== 'damage');
  const keep = score(aboard);
  let best = {worth: chance(0) * gain, ids: [] as string[]};
  for (let mask = 1; mask < 1 << offer.length; mask++) {
    const chosen = offer.filter((_, index) => mask & (1 << index));
    const total = chosen.reduce((sum, gift) => sum + giftFame(gift, 'alliance'), 0);
    if (total < 3) continue;
    const cost = keep - score(aboard.filter(gift => !chosen.includes(gift)));
    const worth = chance(Math.floor(total / 3)) * gain - cost;
    if (worth > best.worth + 1e-9) best = {worth, ids: chosen.map(gift => gift.id!)};
  }
  return best.ids;
}

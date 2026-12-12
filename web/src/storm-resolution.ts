import type { Gift, Palace, PlayerColor, Position, Room, StormEncounter, StormWater } from '../contracts.ts';
import { randomInt, newId } from './random.ts';
import { pirateHideouts } from './intercept.ts';
import { isShipBound, unstowedRats } from './ship-slots.ts';
import { seaDataForNode } from './sea-data.ts';
import { atStartSite, normalized, pixels, nearestTo, wreckSites, occupies } from './board-sites.ts';
import { nearestGridNode, gridNodes } from './voyage.ts';
import { nextStormSite } from './storm-cycle.ts';
import { seaAt, seaIntersectsCircle } from './sea-geometry.ts';
import { recordVoyageSea } from './theme-cards.ts';
import { damageToken, drawStormFace, stormDamageToken, hasUnplacedDamage, stormSweptDamageIds, wrecksShip } from './damage-rules.ts';
import { hasExpert, hasMasterArcher } from './experts.ts';
import { arriveAtPalace, clearCargo, discardGift, returnUnstowedRats, consumeInterruptedVoyage, finishParisSetup, flushVoyageHand, resumeConsumedVoyage } from './turn-game.ts';
import { palaceBoardGifts, canStorePalaceGift } from './palace-gifts.ts';
import { isPalaceSoldier } from './palace-gifts.ts';
import { giftComponents } from './gift-stacks.ts';
import { palaces, palaceById, palaceConnectedToSea, openToActiveShip, occupiedByOther, notLastPalace } from './palaces.ts';
export { seaAt } from './sea-geometry.ts';

type StormToken = 'damage' | 'swept';
const activeColor = (room: Room) => room.game.activePlayer || 'blue';
const activeCargo = (room: Room) => room.game.players[activeColor(room)].cargo;
const advanceStormSite = (room: Room) => { room.storm=nextStormSite(room.storm, !!room.game.stormReversed); };
/** Theme storms (Leviathan, Intercept) deal only damage; a real storm shows a random face of a random bowl token. */
const drawStormToken = (encounter: StormEncounter, random: (max: number) => number): StormToken => encounter.source ? 'damage' : drawStormFace(random);
function addDamage(encounter: StormEncounter, cargo: Gift[]) {
  const id=newId(); encounter.damageIds.push(id); cargo.push(encounter.source ? damageToken(id) : stormDamageToken(id));
}
function addSwept(encounter: StormEncounter, cargo: Gift[]) {
  const id=newId(); (encounter.sweptIds ??= []).push(id); cargo.push(damageToken(id,'swept'));
}
function pairLegacySwept(encounter: StormEncounter, cargo: Gift[]) {
  if (encounter.sweptIds) return;
  encounter.sweptIds=[];
  for (const token of encounter.tokens || []) if (token==='swept') addSwept(encounter,cargo);
}
/** Restore the reverse sides of unpaired swept results in older saved rooms. */
export function restoreStormTokens(room: Room) {
  const game=room.game;
  if (!game) return;
  const group=game.stormGroup;
  if (group) {
    for (const [color, encounter] of Object.entries(group.players)) {
      const cargo=game.players[color]?.cargo;
      if (cargo && ['result','cargo'].includes(encounter.stage)) pairLegacySwept(encounter,cargo);
    }
  } else if (game.stormEncounter && ['result','cargo'].includes(game.stormEncounter.stage)) {
    const cargo=game.players[activeColor(room)]?.cargo;
    if (cargo) pairLegacySwept(game.stormEncounter,cargo);
  }
}

const wreckLocations = Object.values(wreckSites);
// The sea boundaries and the radius of a printed grid circle never move.
const overlaps = new Map<string,boolean>();
export function shipWater(position: Position, stormSea?: string): StormWater | null {
  if (!position || atStartSite(position) || wreckLocations.some(site=>occupies(position,site))) return null;
  const node=nearestGridNode(position);
  if (!node || node.palace) return null;
  const water=seaDataForNode(node.id);
  // A node's own sea always counts, including circles hidden beneath the title ship.
  if (!water || !stormSea && !water.sea) return null;
  if (stormSea && water.sea !== stormSea) {
    const key=node.id+'|'+stormSea;
    let overlap=overlaps.get(key);
    if (overlap === undefined) {
      overlap=seaIntersectsCircle(normalized(node),stormSea);
      if (overlaps.size < 2048) overlaps.set(key,overlap);
    }
    if (!overlap) return null;
  }
  return {sea:stormSea || water.sea, shade:water.shade, node:node.id};
}
export function stormModifier(water: StormWater) {
  if (water.shade === 'light') return {label:'Shallow water',value:2};
  if (water.sea === 'lykion-pelagos') return {label:'Lykion Pelagos',value:2};
  if (water.sea === 'libykon-pelagos') return {label:'Libykon Pelagos',value:1};
  return null;
}
/** Fair Wind protects only the player currently resolving their priority voyage. */
export const fairWindProtects = (game: Room['game'], color: PlayerColor) =>
  game.voyageStage === 'fair-wind' && game.activePlayer === color && !!game.players[color]?.fairWind && !game.players[color]?.voyageDone;

/** A fresh storm encounter for a ship in the storm's sea. */
export const newStormEncounter = (water: StormWater, sea = water.sea): StormEncounter => ({stage:'roll',sea,water,modifier:stormModifier(water)});
export function detectStorm(room: Room) {
  if (room.game.doldrums || (fairWindProtects(room.game,activeColor(room)) || room.game.players[activeColor(room)]?.shipwrecked) || room.game.stormEncounter) return false;
  const stormSea=seaAt(room.storm), water=shipWater(room.pieces[activeColor(room)],stormSea);
  if (!stormSea || !water || water.sea !== stormSea) return false;
  room.game.stormEncounter=newStormEncounter(water);
  return true;
}
export function rollStorm(room: Room, random = randomInt, reroll = false) {
  const encounter=room.game.stormEncounter;
  if (encounter?.stage !== 'roll' && !(reroll && encounter?.stage === 'result' && Array.isArray(encounter.damageIds))) return false;
  if (encounter.stage === 'result') {
    const previous = new Set([...(encounter.damageIds || []), ...(encounter.sweptIds || [])]);
    room.game.players[activeColor(room)].cargo = activeCargo(room).filter(gift => !previous.has(gift.id));
  }
  const dice=[random(1,7),random(1,7)], difference=Math.abs(dice[0]-dice[1]);
  const location = encounter.source === 'intercept' ? [...palaces,...pirateHideouts].find(site =>
    encounter.interceptLocationId ? site.id === encounter.interceptLocationId : site.name === encounter.modifier?.label) : undefined;
  const baseModifier = location && encounter.modifier ? {...encounter.modifier,value:location.rank} : encounter.modifier;
  const modifiers=[...(baseModifier ? [baseModifier] : []), ...(encounter.stormModifiers || [])];
  const cargo=activeCargo(room);
  if (encounter.source === 'intercept') {
    const soldiers=cargo.filter(gift=>gift.slot).flatMap(giftComponents).filter(isPalaceSoldier).length;
    if (soldiers) modifiers.push({label:'Sea Peoples aboard',value:-soldiers});
  }
  if (!encounter.source && hasExpert(cargo,'Expert Helmsman')) modifiers.push({label:'Expert Helmsman',value:-1});
  if (encounter.source === 'intercept' && hasMasterArcher(cargo)) modifiers.push({label:'Master Archer',value:-1});
  const total=Math.max(0,difference+modifiers.reduce((sum,m)=>sum+m.value,0));
  const tokens=[...Array.from({length:total},()=>drawStormToken(encounter,random)), ...(encounter.extraStormTokens || [])];
  Object.assign(encounter,{stage:'result',roll:{dice,difference,modifiers,total},tokens});
  encounter.damageIds=[];
  encounter.sweptIds=[];
  for (const token of tokens) if (token === 'damage') addDamage(encounter,cargo); else addSwept(encounter,cargo);
  return true;
}
export function adjustStormDie(room: Room, index: number, random = randomInt, makeDice?: (dice: number[]) => number[]) {
  const encounter=room.game.stormEncounter;
  if(encounter?.stage!=='result' || !encounter.roll || !Array.isArray(encounter.damageIds) || ![0,1].includes(index)) return false;
  const dice=[...encounter.roll.dice]; if (makeDice) makeDice(dice); else dice[index]=dice[index]%6+1;
  const difference=Math.abs(dice[0]-dice[1]), total=Math.max(0,difference+encounter.roll.modifiers.reduce((sum,m)=>sum+m.value,0));
  const cargo=activeCargo(room);
  pairLegacySwept(encounter,cargo);
  const extras=encounter.tokens.splice(encounter.tokens.length-(encounter.extraStormTokens?.length || 0));
  const extraDamage=extras.filter(token=>token==='damage').length;
  const extraSwept=extras.length-extraDamage;
  while(encounter.tokens.length>total) {
    const token=encounter.tokens.pop();
    const ids=token==='damage' ? encounter.damageIds : encounter.sweptIds;
    const extra=token==='damage' ? extraDamage : extraSwept;
    if (ids) { const id=ids.splice(ids.length-extra-1,1)[0], i=cargo.findIndex(g=>g.id===id); if(i>=0) cargo.splice(i,1); }
  }
  while(encounter.tokens.length<total) {
    const token=drawStormToken(encounter,random); encounter.tokens.push(token);
    if(token==='damage') addDamage(encounter,cargo); else addSwept(encounter,cargo);
    const ids=token==='damage' ? encounter.damageIds : encounter.sweptIds;
    const extra=token==='damage' ? extraDamage : extraSwept;
    if (extra && ids) ids.splice(ids.length-extra-1,0,ids.pop()!);
  }
  encounter.tokens.push(...extras);
  encounter.roll={...encounter.roll,dice,difference,total}; return true;
}
// Apply a card modifier to this storm, including an already rolled result.
export function addStormModifier(room: Room, modifier: {label: string; value: number}) {
  const encounter=room.game.stormEncounter;
  if (!encounter || encounter.source || !['roll','result'].includes(encounter.stage) || (encounter.stage==='result' && (!encounter.roll || !Array.isArray(encounter.damageIds)))) return false;
  (encounter.stormModifiers ??= []).push(modifier);
  if (encounter.stage==='result') {
    encounter.roll.modifiers.push(modifier);
    adjustStormDie(room,0,undefined,dice=>dice);
  }
  return true;
}
// Extra tokens remain independent of the dice result and survive rerolls.
export function addStormToken(room: Room, random = randomInt) {
  const encounter=room.game.stormEncounter;
  if (!encounter || !['roll','result'].includes(encounter.stage) || encounter.source) return false;
  const token=drawStormToken(encounter,random);
  (encounter.extraStormTokens ??= []).push(token);
  if (encounter.stage==='result') {
    pairLegacySwept(encounter,room.game.players[room.game.activePlayer].cargo);
    encounter.tokens.push(token);
    if (token==='damage') addDamage(encounter,room.game.players[room.game.activePlayer].cargo);
    else addSwept(encounter,room.game.players[room.game.activePlayer].cargo);
  }
  return true;
}
export function advanceStorm(room: Room) {
  const encounter=room.game.stormEncounter;
  if (encounter?.stage !== 'result') return false;
  pairLegacySwept(encounter,activeCargo(room));
  if (wrecksShip(room.game,activeCargo(room))) { encounter.stage='shipwreck'; return true; }
  if (encounter.tokens.length) { encounter.stage='cargo'; return true; }
  encounter.stage='ready'; return true;
}
/**
 * Hold gifts displaced by an interception for the allied palace's selection.
 * A wreck displaces every gift; damage, rats and experts are not plunder.
 */
export function takeInterceptPlunder(room: Room, target: PlayerColor, attacker: PlayerColor, shipwreck: boolean, palaceId?: string) {
  const victim=room.game.players[target], thief=room.game.players[attacker];
  if (!victim || !thief) return false;
  const plunder=victim.cargo.filter(gift=>(shipwreck || !gift.slot) && !isShipBound(gift) && gift.kind!=='expert');
  if (!plunder.length) return false;
  victim.cargo=victim.cargo.filter(gift=>!plunder.includes(gift));
  thief.cargo.push(...plunder.map((gift): Gift=>({...gift,slot:null as string | null})));
  room.game.interceptPlunder={player:attacker,target,giftIds:plunder.map(gift=>gift.id),...(palaceId ? {palaceId} : {})};
  return true;
}
/** Place selected gifts at the ally; return the rest to the Gift Pool. */
export function finishInterceptPlunder(room: Room, selected?: string[]) {
  const plunder=room.game.interceptPlunder;
  if (!plunder || room.game.activePlayer!==plunder.player || unstowedRats(activeCargo(room)) || hasUnplacedDamage(activeCargo(room))) return false;
  if (plunder.palaceId) {
    const palace=palaceById(plunder.palaceId), cargo=activeCargo(room);
    if (!palace || !Array.isArray(selected) || new Set(selected).size !== selected.length || selected.some(id => !plunder.giftIds.includes(id)) || plunder.giftIds.some(id => !cargo.some(gift => gift.id===id && !gift.slot))) return false;
    for (const id of plunder.giftIds) {
      const index=cargo.findIndex(gift=>gift.id===id), gift=cargo.splice(index,1)[0];
      if (selected.includes(id)) (room.boardGifts ??= {})[id]={...gift,...normalized(palace),slot:null,palaceArea:canStorePalaceGift(gift,palaceBoardGifts(room,palace),palace.rank) ? 'stored' : 'circulating'};
      else discardGift(room,gift);
    }
  } else clearCargo(room); // Preserve pending selections from older saved rooms.
  returnUnstowedRats(room);
  delete room.game.interceptPlunder;
  return true;
}
export function finishStormCargo(room: Room) {
  const encounter=room.game.stormEncounter, cargo=activeCargo(room);
  if (encounter?.stage !== 'cargo') return false;
  if (wrecksShip(room.game,cargo)) { encounter.stage='shipwreck'; return true; }
  const sweptIds = new Set(stormSweptDamageIds(room.game,cargo));
  if (unstowedRats(cargo) || hasUnplacedDamage(cargo.filter(gift=>!sweptIds.has(gift.id)))) return false;
  let damageIndex=0, sweptIndex=0;
  encounter.tokens=encounter.tokens.map(token => {
    if (token === 'damage') return sweptIds.has((encounter.damageIds || [])[damageIndex++]) ? 'swept' : 'damage';
    const id=encounter.sweptIds?.[sweptIndex++];
    return id && !sweptIds.has(id) ? 'damage' : 'swept';
  });
  clearCargo(room); encounter.stage='ready'; return true;
}
const sweepOpen=(room: Room) => (p: Palace) => openToActiveShip(room,p) && palaceConnectedToSea(p,seaAt(room.storm));
export function sweepPalaceEligible(room: Room, palace: ReturnType<typeof palaceById>) {
  return !!palace && sweepOpen(room)(palace) && notLastPalace(room,palace,sweepOpen(room));
}
/** A palace the Sea God may carry the active ship to. */
export function seaGodPalaceEligible(room: Room, palace: ReturnType<typeof palaceById>) {
  const open=(p: Palace) => openToActiveShip(room,p);
  return !!palace && open(palace) && notLastPalace(room,palace,open);
}
export function chooseSeaGodPalace(room: Room, palaceId: string) {
  const encounter=room.game.stormEncounter;
  const palace=palaceId==='thebes' ? undefined : palaceById(palaceId);
  if (!encounter || !palace || (encounter.stage==='sweep-choice' ? !sweepPalaceEligible(room,palace) : encounter.stage!=='sea-god' || !seaGodPalaceEligible(room,palace))) return false;
  if (encounter.stage==='sweep-choice') { encounter.palaceId=palace.id; encounter.stage='arrival'; }
  else { encounter.seaGodPalace=palace.id; encounter.stage='ready'; }
  room.pieces[room.game.activePlayer]=normalized(palace);
  return true;
}
export function stormArrival(room: Room, sweptAlready = false) {
  const encounter=room.game.stormEncounter;
  if (encounter?.stage !== 'ready') return false;
  if (!sweptAlready) for (const token of encounter.tokens) if (token==='swept') { advanceStormSite(room); recordVoyageSea(room,seaAt(room.storm)); }
  const sea=seaAt(room.storm);
  const swept=encounter.tokens.includes('swept');
  const open=(p: Palace) => openToActiveShip(room,p) && (!swept || !!encounter.seaGodPalace || palaceConnectedToSea(p,sea));
  const availablePalaces=palaces.filter(p=>open(p) && (p.id===encounter.seaGodPalace || notLastPalace(room,p,open)));
  if (!availablePalaces.length) { encounter.stage='shipwreck'; encounter.noAvailablePalace=true; encounter.tokens=encounter.tokens.filter(token=>token!=='swept'); return true; }
  if (swept && !encounter.seaGodPalace) { encounter.stage='sweep-choice'; return true; }
  const candidates=gridNodes.filter(n=>!n.palace && seaDataForNode(n.id)?.sea===sea);
  const point=nearestTo(candidates,pixels(room.storm)) ?? candidates[0];
  const origin=swept && point ? point : pixels(room.pieces[activeColor(room)]);
  const palace=availablePalaces.find(p=>p.id===encounter.seaGodPalace) || (nearestTo(availablePalaces,origin) ?? availablePalaces[0]);
  room.pieces[activeColor(room)]=normalized(palace);
  encounter.stage='arrival'; encounter.palaceId=palace.id;
  return palace;
}

// Advance one shared board position at a time; the server broadcasts each step.
export function beginStormSweep(room: Room) {
  const encounter=room.game.stormEncounter;
  if (encounter?.stage !== 'ready') return false;
  encounter.sweepRemaining=encounter.tokens.filter(token=>token==='swept').length;
  if (!encounter.sweepRemaining) return !!stormArrival(room,true);
  encounter.stage='sweeping';
  room.pieces[room.game.activePlayer]={...room.storm};
  return true;
}
export function stepStormSweep(room: Room) {
  const encounter=room.game.stormEncounter;
  if (encounter?.stage === 'sweep-drop') { encounter.stage='ready'; const result=stormArrival(room,true); if ((encounter as StormEncounter).stage==='shipwreck') finishShipwreck(room); return !!result; }
  if (encounter?.stage !== 'sweeping' || !encounter.sweepRemaining) return false;
  advanceStormSite(room);
  room.pieces[room.game.activePlayer]={...room.storm};
  recordVoyageSea(room,seaAt(room.storm));
  if (--encounter.sweepRemaining===0) encounter.stage='sweep-drop';
  return true;
}

// Sea God ends the voyage, including any card already committed.
export function finishSweptVoyage(room: Room, color: PlayerColor, encounter: {tokens?: string[]; seaGodPalace?: string}) {
  if (!encounter.seaGodPalace || (room.game.phase !== 'voyage' && room.game.roundPhase !== 'voyage')) return;
  room.game.players[color].voyageDone=true;
  flushVoyageHand(room,color);
  if (room.game.voyageCommitted) delete room.game.voyageCommitted[color];
}

export function finishStormArrival(room: Room) {
  const encounter=room.game.stormEncounter;
  if (encounter?.stage !== 'arrival') return false;
  const palace=palaceById(encounter.palaceId);
  if (!palace) return false;
  finishSweptVoyage(room,room.game.activePlayer,encounter);
  delete room.game.stormEncounter;
  return palace;
}

export function completeStormArrival(room: Room) {
  const alreadyConsumed=!room.voyageInPlay?.[room.game.activePlayer];
  const pending=room.game.stormEncounter?.pendingVoyage || (room.game.roundPhase==='voyage' && room.game.voyageStage==='resolve');
  const palace=finishStormArrival(room);
  if (!palace) return false;
  if (room.game.phase === 'paris' && room.game.initialParisStorm) return finishParisSetup(room);
  if (pending) consumeInterruptedVoyage(room);
  arriveAtPalace(room,palace);
  if (alreadyConsumed) resumeConsumedVoyage(room);
  return true;
}

export function finishShipwreck(room: Room) {
  const encounter=room.game.stormEncounter, game=room.game;
  const sackWreck=game.phase==='hospitality' && game.palaceChoice==='sack' && game.sack?.loading && wrecksShip(game,game.players[game.activePlayer].cargo);
  const hostageWreck=game.phase==='hospitality' && ['Hostage','Waylaid'].includes(game.encounter?.name) && game.encounter.portPending && wrecksShip(game,game.players[game.activePlayer].cargo);
  if (encounter?.stage !== 'shipwreck' && !sackWreck && !hostageWreck) return false;
  if (encounter?.source === 'intercept' && hasUnplacedDamage(activeCargo(room))) return false;
  for (const token of encounter?.tokens || []) if (token === 'swept') advanceStormSite(room);
  const position=room.pieces[activeColor(room)], wrecks=Object.values(wreckSites);
  const nearest=nearestTo(wrecks,pixels(position)) ?? wrecks[0];
  const interceptSite=encounter?.source==='intercept' ? [...palaces,...pirateHideouts].find(site=>encounter.interceptLocationId ? site.id===encounter.interceptLocationId : site.name===encounter.modifier?.label) : null;
  const availableIntercept=interceptSite && (!palaceById(interceptSite.id) || !occupiedByOther(room, palaceById(interceptSite.id), activeColor(room))) ? interceptSite : null;
  const site=availableIntercept || ((sackWreck || hostageWreck) ? nearest : encounter?.source ? (wreckSites[encounter.sea] || nearest) : (wreckSites[seaAt(room.storm)] || wreckSites[encounter.sea] || nearest));
  room.pieces[activeColor(room)]=normalized(site);
  clearCargo(room,true);
  if (sackWreck || hostageWreck) { game.sack=null; game.palaceChoice=null; game.encounter=null; }
  const color=activeColor(room), player=room.game.players[color];
  if (player.masterShipwork) { room.decks.theme.discard.push(player.masterShipwork); delete player.masterShipwork; }
  delete player.priorityVoyage;
  player.shipwrecked=true; player.voyageDone=true; player.encounterPalace=null;
  if (room.game.palaceArrivals) room.game.palaceArrivals=room.game.palaceArrivals.filter(arrival=>arrival.player!==color);
  const parisSetup=game.phase==='paris' && game.initialParisStorm;
  room.game.phase=parisSetup ? 'paris' : 'end';
  delete room.game.stormEncounter;
  if (parisSetup) return finishParisSetup(room);
  if (encounter?.pendingVoyage) consumeInterruptedVoyage(room);
  flushVoyageHand(room);
  return true;
}

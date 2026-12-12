import { shuffle } from './random.ts';
import type { Room, PlayerColor, StormEncounter } from '../contracts.ts';
import { nextStormSite } from './storm-cycle.ts';
import { seaAt, shipWater, fairWindProtects, newStormEncounter, rollStorm, adjustStormDie, advanceStorm, finishStormCargo, stormArrival, chooseSeaGodPalace, finishShipwreck, finishSweptVoyage, takeInterceptPlunder } from './storm-resolution.ts';
import { unstowedRats } from './ship-slots.ts';
import { hasUnplacedDamage, wrecksShip } from './damage-rules.ts';
import { recordVoyageSea } from './theme-cards.ts';
import { arriveAtPalace, consumeInterruptedVoyage, handoffVoyage, resumeConsumedVoyage } from './turn-game.ts';
import { palaceById } from './palaces.ts';
import { interceptAllyPalace } from './intercept.ts';

const sweptCount = (encounter: StormEncounter) => (encounter.tokens || []).filter(token=>token==='swept').length;
/** The sweep step at which this ship leaves the storm. */
const dropStep = (encounter: StormEncounter) => (encounter.sweepStart ?? 0)+sweptCount(encounter);
const settled = (encounter: StormEncounter) => ['waiting','dropped','wrecked'].includes(encounter.stage);

// Run the existing per-ship rules against a view of the shared room. Mutable
// decks, ships, players and encounter objects remain shared with the room.
export function playerStormRoom(room: Room, color: PlayerColor): Room {
  return {...room, game:{...room.game, activePlayer:color, stormEncounter:room.game.stormGroup.players[color]}};
}
export function createStormGroup(room: Room, includeOthers = false) {
  const game=room.game, active=game.activePlayer, sea=seaAt(room.storm);
  if (game.phase === 'paris' && game.initialParisStorm) return false;
  const colors=(game.playerOrder || [active]).filter(color=>{
    const player=game.players[color], water=shipWater(room.pieces[color],sea);
    return player && !fairWindProtects(game,color) && !player.shipwrecked && !player.encounterPalace && water?.sea===sea;
  });
  if (colors.includes(active) ? colors.length<2 : !includeOthers || !colors.length) return false;
  const players={} as Record<string, StormEncounter>;
  for (const color of colors) {
    const water=shipWater(room.pieces[color],sea);
    players[color]=color===active && game.stormEncounter ? game.stormEncounter : newStormEncounter(water,sea);
  }
  game.stormGroup={players,order:colors,activePlayer:active,step:0,stage:'preparing'};
  game.stormEncounter=players[active] || players[colors[0]];
  return true;
}
export function groupAction(room: Room, color: PlayerColor, type: string, index?: number, admin=false) {
  const group=room.game.stormGroup, encounter=group?.players[color];
  if (!encounter || group.stage!=='preparing') return false;
  const local=playerStormRoom(room,color);
  if ((group.leviathan || group.intercept) && (type==='finish-storm-cargo' || type==='finish-shipwreck' || (type==='finish-storm' && encounter.stage==='ready'))) {
    const cargo=room.game.players[color]?.cargo || [];
    const finishing=type==='finish-storm-cargo' ? encounter.stage==='cargo' && !unstowedRats(cargo) && !hasUnplacedDamage(cargo) : type==='finish-shipwreck' && encounter.stage==='shipwreck';
    if (group.intercept && type==='finish-shipwreck' && hasUnplacedDamage(cargo)) return false;
    if (type==='finish-storm-cargo' && encounter.stage==='cargo' && wrecksShip(local.game,cargo,color)) { encounter.stage='shipwreck'; return true; }
    if (group.intercept && finishing) {
      const ally=interceptAllyPalace(room.game,encounter,group.activePlayer);
      if (ally) takeInterceptPlunder(room,color,group.activePlayer,type==='finish-shipwreck',ally.id);
    }
    if (type==='finish-storm-cargo' && !finishStormCargo(local)) return false;
    if (type==='finish-shipwreck' && !finishShipwreck(local)) return false;
    delete room.game.stormGroup; delete room.game.stormEncounter;
    if (type==='finish-shipwreck') {
      if (room.game.voyageCommitted) delete room.game.voyageCommitted[color];
      if (color===group.activePlayer) { room.game.phase='end'; if (room.game.roundPhase==='voyage') handoffVoyage(room); }
      else if (room.game.voyageResolution) room.game.voyageResolution=room.game.voyageResolution.filter(player=>player!==color);
    }
    return true;
  }
  if (type==='roll-storm') return rollStorm(local,undefined,admin);
  if (type==='admin-adjust-storm-die' && admin) return adjustStormDie(local,index);
  if (type==='advance-storm') return advanceStorm(local);
  if (type==='finish-storm-cargo') { if (!finishStormCargo(local)) return false; if (encounter.stage==='shipwreck') return true; }
  else if (type==='finish-storm') { if (encounter.stage!=='ready') return false; }
  else if (type==='finish-shipwreck') { if (encounter.stage!=='shipwreck') return false; encounter.willShipwreck=true; }
  else return false;
  encounter.stage='waiting';
  if (group.order.every(player=>settled(group.players[player]))) {
    group.stage='sweeping';
    group.distance=Math.max(group.distance ?? 0, ...group.order.map(player=>dropStep(group.players[player])));
  }
  // Each newly ready ship joins at the current storm circle.
  if (encounter.tokens.includes('swept')) room.pieces[color]={...room.storm};
  return true;
}
export function chooseSweepPalace(room: Room, color: PlayerColor, palaceId: string) {
  const group=room.game.stormGroup, encounter=group?.players[color];
  if (group?.stage!=='choosing' || encounter?.stage!=='sweep-choice' || !chooseSeaGodPalace(playerStormRoom(room,color),palaceId)) return false;
  encounter.stage='dropped'; group.stage='sweeping';
  return true;
}
export function stepStormGroup(room: Room) {
  const group=room.game.stormGroup;
  if (!group || group.stage!=='sweeping') return false;
  // Drop ships at their own distance before moving the storm to the next sea.
  for (const color of group.order) {
    const e=group.players[color];
    if (e.stage!=='waiting' || dropStep(e)!==group.step) continue;
    const local=playerStormRoom(room,color);
    if (e.willShipwreck) {
      e.tokens=e.tokens.filter(t=>t!=='swept'); e.stage='shipwreck'; finishShipwreck(local); e.stage='wrecked';
    } else {
      e.stage='ready'; stormArrival(local,true);
      if ((e as StormEncounter).stage==='shipwreck') { finishShipwreck(local); e.stage='wrecked'; }
      else if ((e as StormEncounter).stage==='sweep-choice') { group.stage='choosing'; return true; }
      else e.stage='dropped';
    }
  }
  if (group.step>=group.distance) { group.stage='complete'; return true; }
  room.storm=nextStormSite(room.storm, !!room.game.stormReversed); group.step++;
  for (const color of group.order) {
    const e=group.players[color];
    if (e.stage==='waiting' && dropStep(e)>=group.step) {
      room.pieces[color]={...room.storm}; recordVoyageSea(playerStormRoom(room,color),seaAt(room.storm));
    }
  }
  addNewStormHits(room);
  return true;
}

// A ship joins only once per sweep, even if the storm comes around again.
export function addNewStormHits(room: Room) {
  const group=room.game.stormGroup;
  if (!group || group.stage!=='sweeping') return false;
  const sea=seaAt(room.storm); let found=false;
  for (const color of room.game.playerOrder || [room.game.activePlayer]) {
    const player=room.game.players[color], water=shipWater(room.pieces[color],sea);
    if (group.players[color] || !player || fairWindProtects(room.game,color) || player.shipwrecked || player.encounterPalace || !water) continue;
    group.players[color]={...newStormEncounter(water,sea),sweepStart:group.step};
    group.order.push(color); found=true;
  }
  if (found) group.stage='preparing';
  return found;
}

// Turn a single-ship sweep into a group without replaying its earlier steps.
export function promoteSingleSweep(room: Room) {
  const game=room.game, encounter=game.stormEncounter;
  if (game.phase === 'paris' && game.initialParisStorm) return false;
  if (!encounter || !['sweeping','sweep-drop'].includes(encounter.stage)) return false;
  const color=game.activePlayer, distance=sweptCount(encounter);
  const step=distance-(encounter.sweepRemaining ?? 0);
  const oldStage=encounter.stage;
  encounter.stage='waiting'; encounter.sweepStart=0;
  game.stormGroup={players:{[color]:encounter},order:[color],activePlayer:color,step,distance,stage:'sweeping'};
  if (addNewStormHits(room)) return true;
  delete game.stormGroup; encounter.stage=oldStage;
  return false;
}
export function finishStormGroup(room: Room) {
  const game=room.game, group=game.stormGroup;
  if (!group || group.stage!=='complete') return false;
  const active=group.activePlayer, activeEncounter=group.players[active];
  // Ships dropped on the same sweep step arrive simultaneously.
  const arrivals = [...group.order].sort((a,b)=>dropStep(group.players[a])-dropStep(group.players[b]));
  for (let i=0; i<arrivals.length;) {
    let j=i+1; while (j<arrivals.length && dropStep(group.players[arrivals[j]])===dropStep(group.players[arrivals[i]])) j++;
    arrivals.splice(i,j-i,...shuffle(room,arrivals.slice(i,j))); i=j;
  }
  for (const color of arrivals) {
    const e=group.players[color], player=game.players[color];
    if (e.stage==='wrecked') { if (game.voyageCommitted) delete game.voyageCommitted[color]; continue; }
    finishSweptVoyage(room,color,e);
    player.encounterPalace=e.palaceId;
    (game.palaceArrivals ??= []).push({player:color,palaceId:e.palaceId});
  }
  if (game.voyageResolution) game.voyageResolution=game.voyageResolution.filter(color=>color===active || !game.players[color].voyageDone);
  delete game.stormGroup; delete game.stormEncounter;
  // A Divine Patroness played in a storm response window held that window (and the move it delays) until the sweep ends.
  const resumeResponse = () => { if (group.pendingStormResponse) game.stormResponse=group.pendingStormResponse; };
  if (group.themeMovement && activeEncounter) {
    if (activeEncounter.stage==='wrecked' || game.players[active].encounterPalace && (!activeEncounter.tokens?.includes('swept') || !!activeEncounter.seaGodPalace || !game.players[active].voyageHand.length)) {
      // The sweep ended the moving hero's voyage, so the move the window held no longer applies: the window closes.
      // (Kept open, it blocked the arrival draws, and the arrival draws blocked its last pass: a dead end.)
      game.players[active].voyageDone=true;
      game.phase='end';
      if (game.roundPhase==='voyage') handoffVoyage(room);
    } else { resumeResponse(); resumeConsumedVoyage(room); }
    return true;
  }
  resumeResponse();
  if (!activeEncounter) {
    if (group.resumeHandoff && game.roundPhase==='voyage') handoffVoyage(room);
    else resumeConsumedVoyage(room);
    return true;
  }
  if (activeEncounter.stage==='wrecked') game.phase='end';
  else {
    if (activeEncounter.pendingVoyage || (game.roundPhase==='voyage' && game.voyageStage==='resolve')) consumeInterruptedVoyage(room);
    const palace=palaceById(activeEncounter.palaceId);
    if (game.roundPhase==='voyage') {
      if (!game.players[active].voyageHand.length && !game.players[active].encounterPalace) { game.players[active].encounterPalace=palace.id; (game.palaceArrivals ??= []).push({player:active,palaceId:palace.id}); }
      game.phase=game.players[active].voyageHand.length ? 'voyage' : 'end';
    }
    else arriveAtPalace(room,palace);
  }
  if (game.roundPhase==='voyage') handoffVoyage(room);
  return true;
}

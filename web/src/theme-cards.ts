import type { BoardGift, Deck, Game, Gift, Player, PlayerColor, Room, StormEncounter, TokenSelection } from '../contracts.ts';
import { isThemePlayable, isThemeCard, themeCardName, sackPalaceScheduleAvailable, regionalOracleDrawAvailable, oracleDrawRegions, hermesRegions, diceScheduleAvailable, shiftingWindAvailable } from './theme-implementation.ts';
import { atPalace, isPalaceSoldier, canRepairAtPalace } from './palace-gifts.ts';
import { planSeaPeoplesRaid } from './sea-peoples-raid.ts';
import { startHelenLook, choosePalaceAction, updatePalaceDice, discardGift, begOffAlliance, themeSchedule, clearCargo } from './turn-game.ts';
import { hasUnplacedDamage } from './damage-rules.ts';
import { randomInt } from './random.ts';
import { changeSimpleTrialRoll } from './trial-simple.ts';
import { adjustStormDie, addStormToken, addStormModifier, shipWater } from './storm-resolution.ts';
import { playerStormRoom } from './storm-group.ts';
import { gridNodeById } from './voyage.ts';
import { seaDataForNode } from './sea-data.ts';
import { seaAt } from './sea-geometry.ts';
import { allianceCard, marriagePrincess, allianceGiftValue, allianceAllyPayments } from './alliance-payment.ts';
import { selectedPaymentReferences, paymentGift } from './gift-payments.ts';
import { untimelyLossGift, isRepairTarget } from './ship-slots.ts';
import { giftComponents, detachedGift, recordGiftFame, remainingGift } from './gift-stacks.ts';
import { teukrosPayments } from './news-from-teukros.ts';
import { palaces, palaceById, palaceLand, isSacked, hasSeaGodDestination } from './palaces.ts';
import { boardSize } from './board-sites.ts';
import { canPlayHidden } from './hidden-palace.ts';
import { interceptLocations } from './intercept.ts';
import { leviathanTargets } from './leviathan.ts';
import { interVoyageWindow, voyageCardWindow, fairWindPlayable, turnOrder, awaitingResponse, upkeepTradeWindow } from './game-state.ts';

const THEME_HAND_LIMIT = 7;
/** Over the limit, the player must discard before acting further. */
export function checkThemeHandLimit(player: Player) {
  if (player.themeHand.length>THEME_HAND_LIMIT) player.themeDiscardPending=true;
}
/** Move a played card from a hand to the Theme discard pile. */
function discardTheme(room: Room, hand: string[], card: string) {
  room.decks.theme.discard.push(hand.splice(hand.indexOf(card),1)[0]);
}
/** A gift returned to the Gift Pool loses its identity and face. */
function returnToPool(room: Room, gift: Gift) {
  const token=detachedGift(gift); delete token.id; delete token.faceUp;
  room.decks.gifts.discard.push(token);
}
/** Replace a board stack with its remaining parts, or remove it when none remain. */
function keepBoardRemainder(room: Room, rootId: string, root: BoardGift, remaining: Gift[]) {
  const kept=remainingGift<BoardGift>(remaining,{x:root.x,y:root.y,palaceArea:root.palaceArea});
  if (kept) room.boardGifts[rootId]=kept; else delete room.boardGifts[rootId];
}
/** Replace a cargo stack with its remaining parts, or remove it when none remain. */
function keepCargoRemainder(cargo: Gift[], root: Gift, remaining: Gift[], keep: Partial<Gift>, stackId?: string) {
  const index=cargo.indexOf(root), kept=remainingGift(remaining,keep,stackId);
  if (kept) cargo[index]=kept; else cargo.splice(index,1);
}

export function recordVoyageSea(room: Room, sea: string | null | undefined) {
  const player=room.game.players[room.game.activePlayer || 'blue'];
  if (player.voyageThemePending && sea && !player.voyageSeas.includes(sea)) player.voyageSeas.push(sea);
}
export function recordVoyageRoute(room: Room, route: string[]) {
  const points=(route || []).map(gridNodeById).filter(Boolean);
  if (points.length > 1) {
    const player=room.game.players[room.game.activePlayer || 'blue'];
    (player.voyageTrail ??= []).push(points.map(point => point.id));
  }
  for (let i=0;i<points.length;i++) {
    const point=points[i]; recordVoyageSea(room,seaDataForNode(point.id)?.sea);
    if (i===0) continue;
    const from=points[i-1];
    // Sample each short lattice edge to capture a sea boundary between nodes.
    for(let j=0;j<=8;j++) {
      const t=j/8;
      recordVoyageSea(room,seaAt({x:(from.x+(point.x-from.x)*t)/boardSize.width,y:(from.y+(point.y-from.y)*t)/boardSize.height}));
    }
  }
}
function drawThemeCards(deck: Deck<string> | undefined, hand: string[], amount: number) {
  let drawn=0;
  while (deck && drawn<amount) {
    if (!deck.draw.length && deck.discard.length) {
      deck.draw=deck.discard.splice(0);
      for(let i=deck.draw.length-1;i>0;i--) { const j=randomInt(i+1); [deck.draw[i],deck.draw[j]]=[deck.draw[j],deck.draw[i]]; }
    }
    const card=deck.draw.pop(); if (!card) break;
    hand.push(card); drawn++;
  }
  return drawn;
}
export function cancelThemeWithZeus(room: Room, actor: string, card: string, responder: string, zeus: string) {
  const deck=room.decks.theme, actorPlayer=room.game.players[actor], responderPlayer=room.game.players[responder];
  const actorHand=actorPlayer?.themeHand, hand=responderPlayer?.themeHand;
  const actorPirate=actorPlayer?.pirateAllies?.includes(card) && card.endsWith('-pirate-ally.webp');
  const responderPirate=responderPlayer?.pirateAllies?.includes(zeus) && zeus.endsWith('-pirate-ally.webp');
  if (actor===responder || !deck || (!actorHand?.includes(card) && !actorPirate) || (!hand?.includes(zeus) && !responderPirate) || (!isThemeCard(zeus,'will-of-zeus') && !(responderPirate && isThemeCard(card,'intercept')))) return false;
  const discardPirate=(player: Player, path: string) => {
    player.pirateAllies.splice(player.pirateAllies.indexOf(path),1);
    const held=room.decks.hospitality?.held || [], index=held.indexOf(path);
    if (index>=0) held.splice(index,1);
    room.decks.hospitality.discard.push(path);
  };
  if (actorPirate) discardPirate(actorPlayer,card); else deck.discard.push(actorHand.splice(actorHand.indexOf(card),1)[0]);
  if (responderPirate) discardPirate(responderPlayer,zeus); else deck.discard.push(hand.splice(hand.indexOf(zeus),1)[0]);
  drawThemeCards(deck,actorHand,1);
  checkThemeHandLimit(actorPlayer);
  return true;
}
export function finishVoyageThemes(room: Room, color: string = room.game.activePlayer || 'blue', finishedAtSea = false) {
  const player=room.game.players[color];
  if (!player.voyageThemePending) return false;
  // Odysseus draws one extra card.
  const deck=room.decks.theme, hand=player.themeHand ??= [], requested=player.voyageSeas.length+(color === 'red' ? 1 : 0)+(finishedAtSea ? 1 : 0);
  const drawn=drawThemeCards(deck,hand,requested);
  player.lastThemeDraw={regions:[...player.voyageSeas],requested,drawn};
  player.voyageThemePending=false;
  return true;
}

// Enforce the limit after the voyage draw, when this player can act.
export function needsThemeDiscard(game: Game, color: string = game.activePlayer) {
  const player=game.players[color];
  return !!player && player.themeHand.length>THEME_HAND_LIMIT && (player.themeDiscardPending || (!!player.lastThemeDraw && !player.voyageThemePending && game.phase!=='voyage' && game.phase!=='handoff'));
}
export function discardExcessTheme(room: Room, index: number, color: string = room.game.activePlayer) {
  const hand=room.game.players[color]?.themeHand, deck=room.decks.theme;
  if (!needsThemeDiscard(room.game,color) || !deck || !Number.isInteger(index) || index<0 || index>=hand.length) return false;
  deck.discard.push(hand.splice(index,1)[0]);
  if (hand.length<=THEME_HAND_LIMIT) delete room.game.players[color].themeDiscardPending;
  return true;
}

// Apply the whole arrangement together; no identities are revealed to the player.
export function rearrangeHermes(room: Room, color: string, card: string, moves: TokenMove[]) {
  const regions=hermesRegions(card), game=room.game, hand=game.players[color]?.themeHand;
  if (!regions || game.activePlayer!==color || game.phase!=='hospitality' || game.encounterStep!=='oracle' || game.helenLook || game.stormEncounter || game.stormGroup || !hand?.includes(card) || !room.decks.theme || !Array.isArray(moves)) return false;
  const eligible=game.helens.filter(t=>!t.owner && regions.includes(palaceLand(t.palaceId)));
  if (moves.length!==eligible.length || new Set(moves.map(m=>m?.id)).size!==eligible.length || new Set(moves.map(m=>m?.palaceId)).size!==eligible.length || moves.some(m=>!eligible.some(t=>t.id===m?.id) || !regions.includes(palaceLand(m?.palaceId)))) return false;
  for (const move of moves) eligible.find(t=>t.id===move.id)!.palaceId=move.palaceId;
  discardTheme(room,hand,card);
  return true;
}
export interface TokenMove { id: string; palaceId: string }
export function adminMoveHelen(room: Room, id: string, palaceId: string) {
  const token=room.game.helens.find(t=>t.id===id && !t.owner);
  if (!token || !palaceById(palaceId)) return false;
  token.palaceId=palaceId; return true;
}

// Cards that need an explicit target or selection have their own play actions.
const targetedCards = new Set(['man-overboard','intercept','leviathan','trickery','inside-information','bird-omen','untimely-loss','desertion','sea-peoples-raid','news-from-teukros']);
// Only cards with supported effects can be played.
export function playStartingMasterShipwork(room: Room) {
  const card=room.game?.startingMasterShipwork;
  if (!card || room.game.phase !== 'paris' || !playThemeCard(room,'yellow',card)) return false;
  delete room.game.startingMasterShipwork;
  return true;
}

/** Select a damage token for Repairs at Sea. */
export function selectSeaRepair(room: Room, color: string, damageId: string) {
  const repair=room.game.seaRepair, player=room.game.players[color];
  if (!repair || repair.player!==color || room.game.activePlayer!==color || repair.remaining<1 || !player) return false;
  const target=player.cargo.find(gift=>gift.id===damageId && gift.kind==='damage' && gift.slot);
  if (!target) return false;
  player.cargo=player.cargo.filter(gift=>gift!==target);
  repair.remaining--; repair.removed++;
  return true;
}
export function finishSeaRepair(room: Room, color: string) {
  const repair=room.game.seaRepair;
  if (!repair || repair.player!==color || room.game.activePlayer!==color || repair.remaining>0) return false;
  delete room.game.seaRepair; return true;
}

export function playThemeCard(room: Room, color: string, card: string, palaceId?: string) {
  const hand=room.game.players[color]?.themeHand, deck=room.decks.theme;
  if (!Array.isArray(hand) || !deck || !isThemePlayable(card)) return false;
  const index=hand.indexOf(card), name=themeCardName(card), game=room.game, player=game.players[color];
  if (index === -1 || game.helenLook) return false;
  // Dice-only cards are played through play-dice-theme or a response window.
  if (['will-of-zeus','divine-patroness','hermes'].includes(name)) return false;
  if (name==='hidden') {
    const palace=palaceById(palaceId);
    if (!canPlayHidden(room,color) || !palace) return false;
    const owners=(game.hiddenPalaces ??= {})[palace.id] ??= [];
    if (!owners.includes(color as PlayerColor)) owners.push(color as PlayerColor);
  }
  if (name==='switching-sides') {
    // Defending Sea Peoples fight for the attacker during this roll only; their tokens stay at the palace.
    const palace=palaceById(game.palaceId);
    if (color!==game.activePlayer || !sackPalaceScheduleAvailable(game) || !palace || game.sack.switchingSides) return false;
    const dice=[randomInt(1,7),randomInt(1,7)];
    const defenders=game.sack.surprise ? 0 : Object.values(room.boardGifts || {}).filter(gift=>atPalace(gift,palace)).flatMap(giftComponents).filter(isPalaceSoldier).length;
    game.sack.switchingSides={dice,switched:Math.min(dice[0]+dice[1],defenders)};
  }
  if (name==='storm-reverses') {
    if (!awaitingResponse(game.stormResponse,color)) return false;
    game.stormReversed=!game.stormReversed;
  }
  if (name==='sea-god') {
    const encounter=game.stormEncounter;
    if (color!==game.activePlayer || !['roll','result'].includes(encounter?.stage) || (game.stormGroup && game.stormGroup.stage!=='preparing')) return false;
    if (!hasSeaGodDestination(room,color)) return false;
    const damage=new Set([...(encounter.damageIds || []), ...(encounter.sweptIds || [])]);
    player.cargo=player.cargo.filter(gift=>!damage.has(gift.id));
    encounter.tokens=[]; encounter.damageIds=[]; encounter.sweptIds=[]; encounter.stage='sea-god';
  }
  if (targetedCards.has(name)) return false;
  if (oracleDrawRegions(card)) {
    if (game.activePlayer!==color || !regionalOracleDrawAvailable(card,game) || (!deck.draw.length && !deck.discard.length)) return false;
    drawThemeCards(deck,hand,3);
    deck.discard.push(hand.splice(index,1)[0]);
    checkThemeHandLimit(player);
    return true;
  }
  if (name==='dioskouroi') {
    if (game.activePlayer!==color) return false;
    if (game.stormEncounter) {
      if (game.stormGroup && game.stormGroup.stage!=='preparing' || !addStormModifier(room,{label:'Dioskouroi',value:-2})) return false;
    } else {
      if (!voyageCardWindow(game) || game.stormGroup) return false;
      player.voyageBonus=(player.voyageBonus || 0)+2;
    }
  }
  if (name==='fair-wind-and-smooth-seas') {
    if (!voyageCardWindow(game) || game.activePlayer!==color || game.stormEncounter || game.stormGroup || !fairWindPlayable(game,color)) return false;
    player.fairWind=true; player.fairWindCard=card; (game.fairWindQueue ??= []).push(color as PlayerColor);
  }
  if (name==='repairs-at-sea') {
    if (game.activePlayer!==color || game.seaRepair || !shiftingWindAvailable(game) || !player.cargo?.some(gift=>gift.kind==='damage' && gift.slot)) return false;
    game.seaRepair={player:color as PlayerColor,remaining:Math.min(2,player.cargo.filter(gift=>gift.kind==='damage' && gift.slot).length),removed:0};
  }
  if (name==='shifting-wind') {
    if (!shiftingWindAvailable(game) || game.activePlayer!==color) return false;
    // Each play turns the voyage cards another 180 degrees, so a second play restores them.
    game.shiftingWind=!game.shiftingWind;
  }
  if (name==='doldrums') {
    if (!voyageCardWindow(game) || game.activePlayer!==color || game.stormEncounter || game.stormGroup || game.doldrums) return false;
    game.doldrums=true;
  }
  if (name==='master-shipwork') {
    const atRepair=palaces.some(palace=>canRepairAtPalace(room,palace,color));
    const parisSetup=game.phase==='paris' && color==='yellow';
    if (color!==game.activePlayer || (!atRepair && !parisSetup) || player.masterShipwork) return false;
    player.cargo=player.cargo.filter(gift=>gift.kind!=='damage');
    // A Delay just paid for a repair that this card made needless is returned.
    if (game.repairDelayPending && !player.cargo.some(isRepairTarget)) { delete game.repairDelayPending; player.nextVoyageDelays=Math.max(0,(player.nextVoyageDelays || 0)-1); }
    player.masterShipwork=hand.splice(index,1)[0];
    return true;
  }
  if (name==='night-attack') {
    const encounter=game.encounter;
    if (color!==game.activePlayer || game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || !encounter || encounter.needsValue || encounter.drawPending || isSacked(game,game.palaceId) || hasUnplacedDamage(player.cargo)) return false;
    if (!choosePalaceAction(room,'sack',true)) return false;
    // The attack ends loading: gifts still in staging return to the Gift Pool.
    if (encounter.portPending) { clearCargo(room); encounter.portPending=false; }
  }
  if (name==='begging-off') {
    if (!awaitingResponse(game.beggingResponse,color) || !begOffAlliance(room,color as PlayerColor)) return false;
    delete game.beggingResponse;
  }
  if (allianceCard(card) === 'diplomatic-marriage') {
    if (!marriagePrincess(game,color)) return false;
    game.diplomacy.marriageBonus=(game.diplomacy.marriageBonus || 0)+2;
  }
  if (allianceCard(card) && allianceCard(card) !== 'diplomatic-marriage') {
    if (game.activePlayer!==color) return false;
    return payAllianceCard(room,card,[],undefined,[]);
  }
  if (name==='a-caution-to-all') {
    const attempt=game.diplomacy;
    if (color!==game.activePlayer || game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='diplomacy' || !attempt || attempt.roll || attempt.beggedOff) return false;
    attempt.cautionBonus=(attempt.cautionBonus || 0)+1;
    // Other heroes are busy with their own encounters when encounters run asynchronously.
    const players=game.asyncEncounters ? [] : turnOrder(game).filter(other=>other!==color);
    if (players.length && startHelenLook(room,'caution')) {
      game.helenLook.player=players[0]; game.helenLook.cautionPlayers=Object.fromEntries(players.map(player=>[player,{tokenId:null as string | null}])); game.helenLook.card=card;
    }
  }
  if (name==='rumors') {
    if (!startHelenLook(room, 'rumors', 2)) return false;
    game.helenLook.card=card;
  }
  if (name==='diplomatic-marriage' || name==='a-caution-to-all') {
    (game.diplomacy.allianceCards ??= []).push(card);
    (deck.held ??= []).push(hand.splice(index,1)[0]);
  } else deck.discard.push(hand.splice(index, 1)[0]);
  return true;
}

/** Leviathan and Intercept resolve as a one-ship storm group led by the card's player. */
function startThemeStorm(game: Game, color: PlayerColor, target: PlayerColor, encounter: StormEncounter, kind: 'leviathan' | 'intercept') {
  game.stormGroup={players:{[target]:encounter},order:[target],activePlayer:color,stage:'preparing',step:0,[kind]:true};
  game.stormEncounter=encounter;
}
export function playIntercept(room: Room, color: PlayerColor, card: string, target: PlayerColor, locationId: string) {
  const game=room.game, hand=game.players[color]?.themeHand, deck=room.decks.theme;
  if (!isThemeCard(card,'intercept') || color!==game.activePlayer || !(interVoyageWindow(game) || upkeepTradeWindow(game)) || game.stormEncounter || game.stormGroup || game.stormResponse || game.helenLook || !hand?.includes(card) || !deck) return false;
  const location=interceptLocations(room,color,target).find(site=>site.id===locationId), water=shipWater(room.pieces[target]);
  if (!location || !water) return false;
  discardTheme(room,hand,card);
  startThemeStorm(game,color,target,{stage:'roll',source:'intercept',interceptLocationId:location.id,sea:water.sea,water,modifier:{label:location.name,value:location.rank}},'intercept');
  return true;
}

export function playLeviathan(room: Room, color: PlayerColor, card: string, target: PlayerColor) {
  const game=room.game, hand=game.players[color]?.themeHand, deck=room.decks.theme;
  if (!isThemeCard(card,'leviathan') || color!==game.activePlayer || !interVoyageWindow(game) || game.stormEncounter || game.stormGroup || game.helenLook || !hand?.includes(card) || !deck || !leviathanTargets(room).includes(target)) return false;
  const water=shipWater(room.pieces[target]);
  if (!water) return false;
  discardTheme(room,hand,card);
  startThemeStorm(game,color,target,{stage:'roll',source:'leviathan',sea:water.sea,water,modifier:{label:'Leviathan',value:2}},'leviathan');
  return true;
}

export function playDivinePatroness(room: Room, color: PlayerColor, card: string, distance: number) {
  const game=room.game, hand=game.players[color]?.themeHand, deck=room.decks.theme;
  const response=awaitingResponse(game.stormResponse,color) ? game.stormResponse : undefined;
  // While a storm response window is open, only a hero who has not yet answered it can play the card (an answered window ignores it).
  if (!isThemeCard(card,'divine-patroness') || (!response && (color!==game.activePlayer || !interVoyageWindow(game) || game.stormResponse)) || game.doldrums || game.stormEncounter || game.stormGroup || game.helenLook || !Number.isInteger(distance) || distance<1 || distance>3 || !Array.isArray(hand) || !deck || !hand.includes(card)) return false;
  discardTheme(room,hand,card);
  if (response) delete game.stormResponse;
  game.stormGroup={players:{},order:[],activePlayer:response ? game.activePlayer : color,stage:'sweeping',step:0,distance,themeMovement:true,...(response ? {pendingStormResponse:response} : {})};
  return true;
}

/** Oracle-step cards played by the active hero on their own turn. */
const oracleCardWindow = (game: Game, color: string) => color===game.activePlayer && game.phase==='hospitality' && game.encounterStep==='oracle' && !game.helenLook && !game.stormEncounter && !game.stormGroup;
export function playTrickery(room: Room, color: string, card: string, target: string) {
  const game=room.game, player=game.players[color], other=game.players[target], deck=room.decks.theme;
  if (!oracleCardWindow(game,color) || target===color || !other || needsThemeDiscard(game) || !isThemeCard(card,'trickery') || !deck || !player?.themeHand?.includes(card) || !Array.isArray(other.themeHand) || !Array.isArray(other.voyageHand) || !Array.isArray(player.voyageHand)) return false;
  discardTheme(room,player.themeHand,card);
  [player.themeHand,other.themeHand]=[other.themeHand,player.themeHand];
  [player.voyageHand,other.voyageHand]=[other.voyageHand,player.voyageHand];
  checkThemeHandLimit(player);
  checkThemeHandLimit(other);
  return true;
}

export function playInsideInformation(room: Room, color: string, card: string, target: string) {
  const game=room.game, hand=game.players[color]?.themeHand, other=game.players[target], deck=room.decks.theme;
  if (!oracleCardWindow(game,color) || target===color || !other?.themeHand?.length || game.insideInformation || needsThemeDiscard(game) || !isThemeCard(card,'inside-information') || !deck || !hand?.includes(card)) return false;
  hand.splice(hand.indexOf(card),1);
  game.insideInformation={actor:color as PlayerColor,target:target as PlayerColor,card};
  return true;
}

export function takeInsideInformation(room: Room, color: string, index: number) {
  const game=room.game, pending=game.insideInformation, deck=room.decks.theme;
  if (!pending || pending.actor!==color || !deck || !Number.isInteger(index)) return false;
  const hand=game.players[pending.target]?.themeHand, actor=game.players[color];
  if (!hand || index<0 || index>=hand.length || !actor) return false;
  actor.themeHand.push(hand.splice(index,1)[0]);
  drawThemeCards(deck,hand,1);
  deck.discard.push(pending.card);
  checkThemeHandLimit(actor);
  delete game.insideInformation;
  return true;
}

export function playBirdOmen(room: Room, color: string, card: string, selections: unknown) {
  const game=room.game, player=game.players[color], hand=player?.themeHand, deck=room.decks.theme;
  if (!oracleCardWindow(game,color) || needsThemeDiscard(game) || !isThemeCard(card,'bird-omen') || !Array.isArray(hand) || !deck || !hand.includes(card) || !Array.isArray(selections)) return false;
  if (selections.some(path=>typeof path!=='string' || path===card || !hand.includes(path)) || new Set(selections).size!==selections.length) return false;
  hand.splice(hand.indexOf(card),1);
  for (const path of selections as string[]) discardTheme(room,hand,path);
  drawThemeCards(deck,hand,selections.length+1);
  deck.discard.push(card);
  checkThemeHandLimit(player);
  return true;
}

export function payAllianceCard(room: Room, card: string, giftIds: string[], _tokenId: string | undefined, allySelections: TokenSelection[] = []) {
  const game=room.game, attempt=game.diplomacy, kind=allianceCard(card), player=game.players[game.activePlayer];
  if (!kind || kind==='diplomatic-marriage' || !isThemePlayable(card) || !player?.themeHand?.includes(card) || !attempt || game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='diplomacy' || attempt.roll || attempt.beggedOff || game.helenLook || !palaceById(game.palaceId) || isSacked(game,game.palaceId) || !Array.isArray(allySelections)) return false;
  const refs=selectedPaymentReferences(player.cargo,giftIds);
  if (!refs || giftIds.some(id=>giftComponents(paymentGift(player.cargo,id)).some(part=>!allianceGiftValue(part,kind)))) return false;
  const existing=attempt.alliancePayments || [], oldRefs=existing.flatMap(payment=>selectedPaymentReferences(player.cargo,payment.giftIds) || []);
  const keys=new Set(oldRefs.map(ref=>JSON.stringify(ref)));
  if (refs.some(ref=>keys.has(JSON.stringify(ref)))) return false;
  const options=allianceAllyPayments(room,game.activePlayer,kind), used=new Set(existing.flatMap(payment=>payment.selections.map(ref=>JSON.stringify([ref.rootId,ref.partId]))));
  for (const ref of allySelections) {
    const key=JSON.stringify([ref?.rootId,ref?.partId]);
    if (used.has(key) || !options.some(option=>option.rootId===ref?.rootId && option.partId===ref?.partId)) return false;
    used.add(key);
  }
  (attempt.alliancePayments ??= []).push({card,giftIds:[...giftIds],selections:allySelections.map(ref=>({...ref}))});
  (attempt.allianceCards ??= []).push(card);
  player.themeHand.splice(player.themeHand.indexOf(card),1);
  (room.decks.theme.held ??= []).push(card);
  return true;
}

export function undoAlliancePayment(room: Room, card: string) {
  const game=room.game, attempt=game.diplomacy, payments=attempt?.alliancePayments, held=room.decks.theme.held;
  if (game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='diplomacy' || !attempt || attempt.roll || attempt.beggedOff || game.helenLook || !payments || !held) return false;
  const index=payments.findIndex(payment=>payment.card===card), heldIndex=held.indexOf(card), cardIndex=attempt.allianceCards?.indexOf(card) ?? -1;
  if (index<0 || heldIndex<0 || cardIndex<0) return false;
  payments.splice(index,1); attempt.allianceCards.splice(cardIndex,1);
  game.players[game.activePlayer].themeHand.push(...held.splice(heldIndex,1));
  return true;
}

// Untimely Loss returns one loaded gift from any ship; a stack loses one of its gifts.
export function playUntimelyLoss(room: Room, color: string, card: string, target: string, rootId: string) {
  const game=room.game, hand=game.players[color]?.themeHand, cargo=game.players[target]?.cargo;
  if (color!==game.activePlayer || themeSchedule(game)!=='encounter' || game.helenLook || game.stormEncounter || game.stormGroup || !isThemeCard(card,'untimely-loss') || !hand?.includes(card) || !room.decks.theme || !room.decks.gifts || !cargo) return false;
  const root=cargo.find(gift=>gift.id===rootId);
  if (!untimelyLossGift(root)) return false;
  const parts=giftComponents(root);
  returnToPool(room,parts.at(-1));
  keepCargoRemainder(cargo,root,parts.slice(0,-1),{id:root.id,slot:root.slot});
  discardTheme(room,hand,card);
  return true;
}

// Pay and begin the private Helen look as a single validated action.
export function playNewsFromTeukros(room: Room, color: string, card: string, source: string, rootId: string, partId: string) {
  const game=room.game, player=game.players[color], hand=player?.themeHand;
  if (color!==game.activePlayer || game.phase!=='hospitality' || game.encounterStep!=='oracle' || game.helenLook || !isThemeCard(card,'news-from-teukros') || !hand?.includes(card) || !room.decks.theme || !room.decks.gifts) return false;
  const payment=teukrosPayments(room,color).find(option=>option.source===source && option.rootId===rootId && option.partId===partId);
  if (!payment || !startHelenLook(room,'news-from-teukros',3)) return false;
  const cargo=player.cargo, boardRoot=room.boardGifts?.[rootId], root=source==='ship' ? cargo.find(g=>g.id===rootId) : boardRoot;
  const remaining=giftComponents(root).filter(part=>(part.id ?? rootId)!==partId);
  returnToPool(room,payment.gift);
  if (source==='ship') keepCargoRemainder(cargo,root,remaining,{slot:root.slot},root.id);
  else keepBoardRemainder(room,rootId,boardRoot,remaining);
  game.helenLook.card=card;
  discardTheme(room,hand,card);
  return true;
}

export function playSeaPeoplesRaid(room: Room, color: string, card: string, selections: TokenSelection[]) {
  const game=room.game, player=game.players[color], hand=player?.themeHand;
  if (color!==game.activePlayer || !sackPalaceScheduleAvailable(game) || game.helenLook || !isThemeCard(card,'sea-peoples-raid') || !hand?.includes(card) || !room.decks.theme) return false;
  const plan=planSeaPeoplesRaid(room,color,selections);
  if (!plan) return false;
  for (const entry of plan) {
    const root=room.boardGifts[entry.rootId];
    const parts=giftComponents(root), part=parts.find(gift=>(gift.id ?? entry.rootId)===entry.partId);
    keepBoardRemainder(room,entry.rootId,root,parts.filter(gift=>(gift.id ?? entry.rootId)!==entry.partId));
    const token={...detachedGift(part),id:entry.partId,slot:entry.slot}; recordGiftFame(token); player.cargo.push(token);
  }
  discardTheme(room,hand,card);
  return true;
}

// Return physical soldier tokens from the chosen side, preserving any remaining stack.
export function playDesertion(room: Room, color: string, card: string, target: string, random = randomInt) {
  const game=room.game, hand=game.players[color]?.themeHand, palace=palaceById(game.palaceId);
  if (color!==game.activePlayer || !sackPalaceScheduleAvailable(game) || game.helenLook || !palace || !['attacker','defender'].includes(target) || !isThemeCard(card,'desertion') || !hand?.includes(card) || !room.decks.theme || !room.decks.gifts) return false;
  const dice=[random(1,7),random(1,7)]; let remaining=dice[0]+dice[1], removed=0;
  const cargo=game.players[color].cargo;
  const entries: [string, Gift][] = target==='attacker' ? cargo.filter(g=>g.slot).map(g=>[g.id,g]) : Object.entries(room.boardGifts || {}).filter(([,g])=>atPalace(g,palace));
  for (const [key,root] of entries) {
    const kept: Gift[]=[];
    for (const part of giftComponents(root)) {
      if (remaining && isPalaceSoldier(part)) { discardGift(room,part); remaining--; removed++; }
      else kept.push(part);
    }
    if (kept.length===giftComponents(root).length) continue;
    if (target==='attacker') keepCargoRemainder(cargo,root,kept,{slot:root.slot},root.id);
    else {
      const board=root as BoardGift, replacement=remainingGift<BoardGift>(kept,{x:board.x,y:board.y,palaceArea:board.palaceArea},root.id);
      if (replacement) room.boardGifts[key]=replacement; else delete room.boardGifts[key];
    }
  }
  game.sack.desertion={target,dice,removed};
  discardTheme(room,hand,card);
  return true;
}

// Apply a dice card only while the result is still awaiting resolution.
export function playDiceTheme(room: Room, color: string, card: string, target: string, die: number, delta: number, random = randomInt) {
  const game=room.game, hand=game.players[color]?.themeHand, deck=room.decks.theme;
  const kind=themeCardName(card);
  if (!['will-of-zeus','divine-patroness','kothar','kinyras','hermes'].includes(kind) || !hand?.includes(card) || !deck || game.helenLook || !diceScheduleAvailable(game)) return false;
  const modifier=kind==='will-of-zeus' ? 2 : kind==='divine-patroness' ? 1 : 0;
  if (modifier ? ![-modifier,modifier].includes(delta) : delta!==0) return false;
  if (kind!=='hermes' && ![0,1].includes(die)) return false;
  const apply=(dice: number[]) => {
    if (kind==='hermes') { dice[0]=random(1,7); dice[1]=random(1,7); }
    else if (modifier) dice[die]=((dice[die]-1+delta)%6+6)%6+1;
    else dice[die]=random(1,7);
    return dice;
  };
  let ok=false;
  if (game.trialMeeting?.simple) ok=changeSimpleTrialRoll(game.trialMeeting.simple,target as PlayerColor,apply);
  else if (game.stormGroup) {
    if (game.stormGroup.stage!=='preparing' || !game.stormGroup.players[target]) return false;
    ok=adjustStormDie(playerStormRoom(room,target as PlayerColor),0,random,apply);
  } else if (game.stormEncounter) {
    if (target!==game.activePlayer) return false;
    ok=adjustStormDie(room,0,random,apply);
  } else {
    if (target!==game.activePlayer) return false;
    if (game.palaceChoice==='diplomacy' || game.palaceChoice==='sack') ok=updatePalaceDice(room,apply);
    else {
      const e=game.encounter;
      if (game.palaceChoice!=='hospitality' || !(e?.drawPending || e?.waylaidStage==='result' || e?.hostageStage==='result')) return false;
      if (e.hostageRoll) { const roll=e.hostageRoll, dice=apply([...roll.dice]), difference=Math.abs(dice[0]-dice[1]); e.hostageRoll={...roll,dice,difference,total:difference}; ok=true; }
      else if (e.waylaidRoll) { const roll=e.waylaidRoll, dice=apply([...roll.dice]), difference=Math.abs(dice[0]-dice[1]), total=Math.max(0,difference+roll.modifiers.reduce((n,m)=>n+m.value,0)); e.waylaidRoll={...roll,dice,difference,total}; e.requested=total; ok=true; }
      else if (e.contestRoll) { e.contestRoll=apply([...e.contestRoll]); e.requested=e.contestRoll[0]+e.contestRoll[1]+e.rank; ok=true; }
      else if (e.warriorPoetRoll) { const roll=e.warriorPoetRoll, dice=apply([...roll.dice]), difference=Math.abs(dice[0]-dice[1]), total=difference+roll.modifiers.reduce((n,m)=>n+m.value,0); e.warriorPoetRoll={...roll,dice,difference,total}; e.requested=total; ok=true; }
    }
  }
  if (!ok) return false;
  discardTheme(room,hand,card);
  room.log.unshift(`${color} played ${kind.replaceAll('-', ' ')} on ${target}'s dice`);
  return true;
}

// Man Overboard applies only to a hero currently resolving an actual storm.
export function playManOverboard(room: Room, color: string, card: string, target: string, expertId?: string, random = randomInt) {
  const game=room.game, hand=game.players[color]?.themeHand, deck=room.decks.theme;
  if (!isThemeCard(card,'man-overboard') || !hand?.includes(card) || !deck || game.helenLook || game.stormResponse) return false;
  const group=game.stormGroup;
  if (group && (group.stage!=='preparing' || group.leviathan || group.intercept || !group.players[target])) return false;
  if (!group && target!==game.activePlayer) return false;
  const local=group ? playerStormRoom(room,target as PlayerColor) : room;
  const encounter=local.game.stormEncounter, cargo=game.players[target]?.cargo;
  if (!encounter || encounter.source || !['roll','result'].includes(encounter.stage) || !cargo) return false;
  const experts=cargo.filter(gift=>gift.kind==='expert');
  if (experts.length) {
    const expert=experts.find(gift=>gift.id===expertId);
    if (!expert || !room.decks.experts) return false;
    cargo.splice(cargo.indexOf(expert),1); discardGift(room,expert);
    if (encounter.stage==='result' && expert.front==='/experts/expert-helmsman.webp' && expert.slot && encounter.roll) {
      encounter.roll.modifiers=encounter.roll.modifiers.filter(modifier=>modifier.label!=='Expert Helmsman');
      adjustStormDie(local,0,random,dice=>dice);
    }
  } else {
    if (expertId || !addStormToken(local,random)) return false;
  }
  discardTheme(room,hand,card);
  room.log.unshift(`${color} played Man Overboard on ${target}`);
  return true;
}

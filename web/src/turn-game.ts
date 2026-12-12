import { helenPalaces, helenSetupPlayers } from './helen-setup.ts';
import { waylaidEligibleGift, waylaidGiftSelections } from './waylaid.ts';
import { fairWindPlayable, encounterOrder, nextEncounterPlayer, sittingOut, upkeepController, upkeepCanAct, upkeepEntries, upkeepEntry, upkeepGenerating, upkeepOwner, upkeepTradeWindow } from './game-state.ts';
import { tradeNeighbors, upkeepTraders, placeTradedGift, validTradeOffer } from './upkeep-trade.ts';
import { asyncEncountersEnabled, applyContext, captureContext, enterAsyncEncounter, settleAsyncEncounters } from './async-encounters.ts';
import { playerColors } from './heroes.ts';
import type { AsyncEncounters, BoardGift, Deck, Destination, Game, Gift, HelenLook, HelenOptions, HelenReveal, HelenToken, HospitalityCard, HospitalityEncounter, Palace, PalaceAttempt, Player, PlayerColor, PublicRoom, Room, TokenSelection } from '../contracts.ts';
import { randomInt, newId, shuffle } from './random.ts';
import { startSites, stormSites, normalized, pixels, nearestTo } from './board-sites.ts';
import { finishVoyageThemes, needsThemeDiscard, checkThemeHandLimit, discardExcessTheme } from './theme-cards.ts';
import sites from './board-sites.json' with {type:'json'};
import hospitalityData from './hospitality-data.json' with {type:'json'};
import seasonColors from './season-colors.json' with {type:'json'};
import { voyageCardById, voyageCardPriority, gridNodes, exitNodes } from './voyage.ts';
import { newStormEncounter, shipWater } from './storm-resolution.ts';
import { palaces, palaceById, palaceGeography, isAllied, isAlliedWith, isSacked } from './palaces.ts';
import { seaAt } from './sea-geometry.ts';
import { interceptTargets } from './intercept.ts';
import { atPalace, palaceBoardGifts, palaceGiftArea, canStorePalaceGift, isPalaceSoldier, canTradeAtPalace, canRepairAtPalace } from './palace-gifts.ts';
import { nextStormSite } from './storm-cycle.ts';
import { canPlaceCargo, canReplaceCargo, canReorderCargo, isRepairTarget, giftSlots, giftWeight, loadingOrder, isRats, isShipBound, unstowedRats } from './ship-slots.ts';
import { catalogGift, giftComponents, giftFame, recordGiftFame, canStackGifts, canRepairWithRope, remainingGift } from './gift-stacks.ts';
import { stackGifts, cargoLoading } from './gift-actions.ts';
import { marketCount, pendingMarketIds } from './harbor-market.ts';
import { hospitalityGiftBreakdown, giftBreakdownTotal } from './hospitality-gifts.ts';
import { hospitalityThemeSearches } from './hospitality-search.ts';
import { expertCatalog, expertName, hasExpert, hasExpertHealer, hasMasterArcher } from './experts.ts';
import { allianceCard, diplomacyGiftWithAlliance, diplomacyPaymentTotal, allianceGiftValue, allianceAllyPayments, allianceAllyPaymentGifts } from './alliance-payment.ts';
import { paymentGift, selectedPaymentReferences } from './gift-payments.ts';
import { rumorsRegions, rumorsRegion, canLookRumorsHelen } from './rumors-of-helen.ts';
import { dedicationValue, validDedication } from './gift-to-gods.ts';
import { ORACLE_COST } from './payment-costs.ts';
import { damageToken, hasUnplacedDamage, loadedDamage, canFlipDamage, wrecksShip } from './damage-rules.ts';
import { voyageFinishing, turnOrder } from './game-state.ts';
import { captureExitSources, helenFame, publicFame } from './fame.ts';
import { seasonOf, yearCardSeason } from './seasons.ts';
import { isThemeCard, isThemePlayable, themeScheduleOptions } from './theme-implementation.ts';
import { leviathanTargets } from './leviathan.ts';
import { equipStartingArsenal, loadRandomGifts } from './arsenal.ts';

const hospitality: Record<string, HospitalityCard> = hospitalityData;
const expertsByFront = new Map(expertCatalog.map(expert => [expert.front, expert]));
function hydrateGift(gift: Gift) { const source=catalogGift(gift) || expertsByFront.get(gift.front); if(source) { gift.weights=source.weights; gift.fame=source.fame; gift.themeFame=source.themeFame; } for (const part of gift.components || []) hydrateGift(part); recordGiftFame(gift); }

export function discardGift(room: Room, gift: Gift) {
  for (const part of giftComponents(gift)) {
    const {id, slot, faceUp, components, ...token} = part;
    hydrateGift(token);
    room.decks[part.kind === 'expert' ? 'experts' : 'gifts'].discard.push(token);
  }
}

// Keep expert cards out of circulation while their tokens occupy ship slots.
export function syncExpertHospitality(room: Room) {
  const deck=room.decks?.hospitality;
  if (!deck || !room.game) return;
  const aboard=new Set(Object.values(room.game.players).flatMap(player => (player.cargo || [])
    .filter(gift => gift.kind === 'expert' && gift.slot)
    .map(expertName)));
  const isHeld=(path: string) => {
    const expert=hospitality[path]?.expert;
    return (!!expert && aboard.has(expert)) || Object.values(room.game.players).some(player => player.pirateAllies?.includes(path));
  };
  const held=deck.held ??= [];
  for (const pile of [deck.draw, deck.discard]) {
    for (let i=pile.length-1; i>=0; i--) if (isHeld(pile[i])) held.push(...pile.splice(i,1));
  }
  for (let i=held.length-1; i>=0; i--) if (!isHeld(held[i])) deck.discard.push(...held.splice(i,1));
}

function newPlayer(): Player { return {voyageHand:[],cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:true}; }
export const playerShip = 'blue';
const activePlayer = (room: Room) => room.game.players[room.game.activePlayer];
function take<T>(room: Room, deck: Deck<T>): T | null { if (!deck.draw.length && deck.discard.length) deck.draw = shuffle(room, deck.discard.splice(0)); return deck.draw.pop() || null; }
/** Draw gifts, setting aside rejected Rats until replacements have been drawn. */
function drawCargo(room: Room, cargo: Gift[], count: number, ids: string[], replaceRats = cargo === activePlayer(room)?.cargo, rejected: Gift[] = []) {
  for (let i=0;i<count;i++) {
    let gift=take(room,room.decks.gifts);
    while (gift && replaceRats && catAboard(cargo) && isRats(gift)) {
      rejected.push(gift);
      gift=take(room,room.decks.gifts);
    }
    if (!gift) break;
    const giftId=newId(); cargo.push({...gift,id:giftId,faceUp:false}); ids.push(giftId);
  }
  for (const gift of rejected) discardGift(room,gift);
}

function cardId(path: string) { const m=path?.match(/\/(?:\d+)-(winter|spring|summer|autumn)-(\d+)\.webp$/); return m ? `${m[1]}-${Number(m[2])}` : null; }
function discard(room: Room, path: string) { const card=voyageCardById(cardId(path)); if (card) room.decks[`voyage-${card.season}`].discard.push(path); }
/** Only the committed voyage card can advance the storm when it is consumed. */
export function advancesStorm(room: Room) {
  const game=room.game, color=game.activePlayer, player=game.players[color];
  return !!voyageCardById(room.voyages?.[color])?.storm && !game.doldrums && !player.fairWind &&
    player.preappliedStormPath !== room.voyageInPlay?.[color];
}
function finishPlayed(room: Room) {
  const player=activePlayer(room), path=room.voyageInPlay[room.game.activePlayer];
  if(path) { const index=player.voyageHand.indexOf(path); if(index!==-1) { player.voyageHand.splice(index,1); room.game.voyagePlay=Math.min(4,(room.game.voyagePlay ?? 1)+1); } discard(room,path); }
  if(advancesStorm(room)) room.storm=nextStormSite(room.storm, !!room.game.stormReversed);
  delete player.preappliedStormPath; delete player.stormChoice; delete room.voyageInPlay[room.game.activePlayer]; delete room.voyages[room.game.activePlayer];
}
export function flushVoyageHand(room: Room, color: string=room.game.activePlayer || playerShip) {
  const player=room.game.players[color];
  if (!player) return;
  const hand=player.voyageHand || [], selected=room.voyageInPlay?.[color];
  for (const path of hand) discard(room,path);
  if (selected && !hand.includes(selected)) discard(room,selected);
  player.voyageHand=[];
  delete player.stormChoice; delete player.preappliedStormPath;
  if (room.voyages) delete room.voyages[color];
  if (room.voyageInPlay) delete room.voyageInPlay[color];
}
/** Clear the per-palace encounter state shared by every phase change. */
function clearEncounter(game: Game) {
  game.helenLook=null; game.oracleChoice=null; delete game.helenPending; game.diplomacy=null; game.sack=null; game.encounter=null; game.palaceChoice=null;
}
function enterBoard(room: Room) {
  room.pieces ??= {};
  room.pieces[room.game.activePlayer] ??= normalized(startSites[0]);
}
function deal(room: Room, allPlayers=true) {
  enterBoard(room);
  const game=room.game, player=activePlayer(room), season=seasonOf(game.turn);
  flushVoyageHand(room);
  game.upkeep=null;
  clearEncounter(game); game.season=season; game.seasonColor=seasonColors[season]; game.voyagePlay=1; game.phase='voyage'; game.palaceId=null; game.encounterStep=null; game.helenResult=null;
  player.voyageStarted=true; player.voyageDone=false; player.shipwrecked=false; player.voyagePlay=1; player.encounterPalace=null;
  delete player.priorityVoyage; delete player.voyageFinishPending; delete player.skipInterVoyage;
  player.voyageHand=[]; player.voyageSeas=[]; player.voyageThemePending=true; player.lastThemeDraw=null;
  const baseHandSize=player.nextVoyageTwoCards ? 2 : 4;
  const handSize=baseHandSize-Math.min(player.voyageDelayTotal || 0, baseHandSize - 1);
  delete player.nextVoyageTwoCards;
  for(let i=0;i<handSize;i++) { const path=take(room, room.decks[`voyage-${season}`] as Deck<string>); if(path) player.voyageHand.push(path); }
  if (!player.voyageHand.length) game.phase='end';
  else selectFirstVoyage(room);
  if (allPlayers && room.lobby && (!room.lobby.solo || room.gameConfiguration?.simpleVoyage) && game.voyageStage==='select') {
    const active=game.activePlayer;
    for (const color of turnOrder(game)) if (!game.players[color].voyageStarted) { game.activePlayer=color; deal(room,false); }
    game.activePlayer=active;
  }
}
function normalizePalaceStorage(room: Room, palace: Palace) {
  const accepted: Gift[]=[];
  for (const gift of palaceBoardGifts(room,palace)) {
    gift.palaceArea=palaceGiftArea(gift)==='stored' && canStorePalaceGift(gift,accepted,palace.rank) ? 'stored' : 'circulating';
    if (gift.palaceArea==='stored') accepted.push(gift);
  }
}
function startVoyage(room: Room, allPlayers=true) {
  // Settle every player's Delay cards up front so delayed players sit out the opening weeks.
  for (const color of turnOrder(room.game)) {
    const player=room.game.players[color];
    player.voyageDelayTotal=player.voyageDelays=Math.min(player.nextVoyageDelays || 0, (player.nextVoyageTwoCards ? 2 : 4) - 1);
    delete player.nextVoyageDelays;
  }
  deal(room,allPlayers);
  skipEmptyWeeks(room.game);
  const game=room.game;
  // Holders of Voyage cards may play them before week 1.
  if (allPlayers && game.phase==='voyage' && game.voyageStage==='select' && beginInterVoyage(room,true)) return;
  if (allPlayers && !room.gameConfiguration?.simpleVoyage && game.phase==='voyage' && game.voyageStage==='select' && sittingOut(game,game.activePlayer)) {
    const next=voyageParticipants(game)[0];
    if (next && !(room.lobby && !room.lobby.solo)) { activateVoyage(room,next); return; }
    if (next) game.activePlayer=next;
  }
  if (allPlayers && room.gameConfiguration?.simpleVoyage && room.game.voyageStage==='select') beginVoyageRound(room);
}
// Preserve the opening storm for games saved during the former Paris setup.
function startParisSetupStorm(room: Room) {
  const game=room.game, sea=seaAt(room.storm);
  const node=nearestTo(gridNodes.filter(node=>!node.palace && shipWater(normalized(node),sea)?.sea===sea),pixels(room.storm));
  if (!node) throw new Error('No water site for the opening storm');
  room.pieces.yellow=normalized(node);
  game.stormEncounter=newStormEncounter(shipWater(room.pieces.yellow,sea));
}
export function finishParisSetup(room: Room) {
  if (room.game.phase !== 'paris' || !room.game.initialParisStorm || room.game.stormEncounter) return false;
  delete room.game.initialParisStorm;
  startTurn(room);
  return true;
}
// The window before week 1 is an ordinary inter-voyage window, opened once the voyage hands are dealt.
function beginPreVoyage(room: Room) {
  room.game.upkeep=null;
  startVoyage(room);
}
/** Older clients end the window before week 1 with this action. */
export function finishPreVoyage(room: Room) {
  return !!room.game.preVoyage && finishInterVoyage(room);
}
// Upkeep runs once per numbered turn, before the first player's voyage.
function clearSeasonTrails(room: Room) {
  if (room.trailClearing !== 'never') for (const player of Object.values(room.game.players)) player.voyageTrail=[];
}
function faceUpYearSeason(room: Room) {
  const {helenYearSeasonCard, helenYearCard}=room.game;
  if (helenYearSeasonCard) return helenYearSeasonCard;
  // Recover the last season from revealed cards in rooms saved before this field existed.
  if (helenYearCard && yearCardSeason(helenYearCard)) return helenYearCard;
  const deck=room.decks?.['helen-year'] as Deck<string> | undefined;
  return deck?.discard.findLast(card => yearCardSeason(card));
}
function startTurn(room: Room, showEmpty=false) {
  delete room.game.helenYearReady;
  if (room.game.season !== seasonOf(room.game.turn)) clearSeasonTrails(room);
  room.game.season=seasonOf(room.game.turn);
  room.game.seasonColor=seasonColors[room.game.season];
  const deck=room.decks['helen-year'] as Deck<string> | undefined;
  if (deck && !room.disableHelens && room.gameConfiguration?.voyage !== false) {
    const previousSeasonCard=faceUpYearSeason(room);
    if (room.game.helenYearCard) deck.discard.push(room.game.helenYearCard);
    room.game.helenYearCard=take(room,deck);
    const seasonCard=room.game.helenYearCard && yearCardSeason(room.game.helenYearCard) ? room.game.helenYearCard : previousSeasonCard;
    if (seasonCard) room.game.helenYearSeasonCard=seasonCard;
    if (room.game.helenYearCard) {
      if (/-unwilling\.webp$/.test(room.game.helenYearCard)) room.game.helenWilling=false;
      else if (/-willing\.webp$/.test(room.game.helenYearCard)) room.game.helenWilling=true;
      room.game.phase='helen-year'; return;
    }
  }
  startTurnAfterHelen(room,showEmpty);
}
export function finishHelenYear(room: Room, color: PlayerColor = room.game.activePlayer) {
  if (room.game.phase !== 'helen-year' || room.game.helenLook) return false;
  if (room.lobby && !room.lobby.solo) {
    const players=turnOrder(room.game);
    const ready=room.game.helenYearReady ??= [];
    if (!players.includes(color) || ready.includes(color)) return false;
    ready.push(color);
    if (players.some(player=>!ready.includes(player))) return true;
  }
  delete room.game.helenYearReady;
  const escape=room.game.helenYearCard?.match(/-escape-([1-4])\.webp$/);
  const hero=escape && ({'1':'green','2':'yellow','3':'red','4':'blue'} as const)[escape[1] as '1' | '2' | '3' | '4'];
  if (hero && room.game.helenWilling === false && !room.game.players[hero]?.exitedBoard && room.game.players[hero] && room.game.helens.some(token=>token.owner || token.palaceId)) {
    room.game.helenLook={source:'escape',player:hero,tokenId:null};
    return true;
  }
  startTurnAfterHelen(room);
  return true;
}
function startTurnAfterHelen(room: Room, showEmpty=false) {
  const game=room.game;
  game.doldrums=false;
  game.shiftingWind=false;
  delete game.fairWindQueue;
  game.hiddenPalaces={};
  for (const player of Object.values(game.players)) { delete player.voyageBonus; delete player.fairWind; delete player.fairWindCard; }
  if (game.roundPhase) {
    game.roundPhase='voyage'; game.palaceArrivals=[]; resetVoyageSelection(game);
    for (const player of Object.values(game.players)) { player.voyageStarted=false; player.voyageDone=!!player.exitedBoard; player.encounterPalace=null; }
  }
  const allied=palaces.filter(palace=>isAllied(game,palace.id) && !isSacked(game,palace.id) && game.alliances?.[palace.id]?.some(color=>!game.players[color]?.exitedBoard));
  if (room.disableTrade || (!allied.length && !showEmpty && room.gameConfiguration?.voyage !== false)) { beginPreVoyage(room); return; }
  flushVoyageHand(room);
  game.phase='upkeep'; game.season=seasonOf(game.turn); game.seasonColor=seasonColors[game.season];
  clearEncounter(game); game.encounterStep=null; game.palaceId=null;
  game.upkeep={stage:'generate',cursors:{},ready:[],palaces:allied.map(palace=> {
    normalizePalaceStorage(room,palace);
    const giftIds: string[]=[];
    for (let i=0;i<palace.rank;i++) {
      const gift=take(room,room.decks.gifts); if (!gift) break;
      const giftId=newId();
      const generated={...gift,...normalized(palace),faceUp:false,palaceArea:'circulating' as 'stored' | 'circulating'};
      (room.boardGifts ??= {})[giftId]=generated;
      if (isRats(generated) && canStorePalaceGift(generated,palaceBoardGifts(room,palace),palace.rank)) generated.palaceArea='stored';
      giftIds.push(giftId);
    }
    return {palaceId:palace.id,giftIds};
  })};
}
/** Circulating gifts return to the pool once trade ends. */
function completeUpkeep(room: Room) {
  const game=room.game;
  if (game.upkeep?.turnPlayer) game.activePlayer=game.upkeep.turnPlayer;
  for (const [id,gift] of Object.entries(room.boardGifts || {})) {
    if (palaceGiftArea(gift)!=='circulating' || !palaces.some(palace=>atPalace(gift,palace))) continue;
    delete room.boardGifts[id];
    if (gift.kind!=='damage') discardGift(room,gift);
  }
  if (room.gameConfiguration?.voyage === false) {
    if (game.turn >= 12) game.phase='complete';
    else { game.turn++; game.activePlayer=(game.playerOrder || [playerShip])[0]; startTurn(room); }
  } else beginPreVoyage(room);
}
/** Once every hero has generated gifts, heroes with neighboring allies trade in turn order. */
function beginUpkeepTrade(room: Room) {
  const upkeep=room.game.upkeep;
  upkeep.stage='trade'; upkeep.traders=upkeepTraders(room.game); upkeep.trader=0; upkeep.offer=null;
  if (!upkeep.traders.length) { completeUpkeep(room); return; }
  // Each trader holds the active turn so Trade-schedule cards like Intercept follow the usual rules.
  upkeep.turnPlayer=room.game.activePlayer; room.game.activePlayer=upkeep.traders[0];
}
/** Advance a hero's own generation, or end the current trader's turn. */
export function finishUpkeep(room: Room, color: PlayerColor | undefined=upkeepController(room.game)) {
  const game=room.game, upkeep=game.upkeep;
  if (game.phase!=='upkeep' || !color || !upkeepCanAct(game,color)) return false;
  if (!upkeep?.palaces.length) { completeUpkeep(room); return true; }
  if (upkeep.stage==='trade') {
    upkeep.trader=(upkeep.trader ?? 0)+1;
    if (upkeep.trader>=(upkeep.traders?.length ?? 0)) completeUpkeep(room);
    else if (upkeep.turnPlayer) game.activePlayer=upkeep.traders[upkeep.trader];
    return true;
  }
  const cursors=upkeep.cursors ??= {}, cursor=cursors[color] ?? 0;
  if (cursor+1<upkeepEntries(game,color).length) { cursors[color]=cursor+1; return true; }
  (upkeep.ready ??= []).push(color);
  if (!upkeepGenerating(game).length) beginUpkeepTrade(room);
  return true;
}
/** The palace a hero manages now: their generating palace, or any of their allies while trading. */
function upkeepPalace(room: Room, color: string, palaceId?: string) {
  const game=room.game;
  if (!upkeepCanAct(game,color as PlayerColor)) return null;
  if (game.upkeep?.stage==='trade') return palaceId && upkeepOwner(game,palaceId)===color ? palaceById(palaceId) : null;
  return palaceById(upkeepEntry(game,color as PlayerColor)?.palaceId);
}
/** The trader moves a gift between two of their own neighboring allies. */
export function tradeUpkeepGift(room: Room, giftId: string, palaceId: string, color: PlayerColor) {
  const game=room.game, gift=typeof giftId==='string' ? room.boardGifts?.[giftId] : null, target=palaceById(palaceId);
  if (game.upkeep?.stage!=='trade' || !upkeepCanAct(game,color) || !gift || gift.kind==='damage' || !target) return false;
  const source=palaces.find(palace=>atPalace(gift,palace));
  if (!source || upkeepOwner(game,source.id)!==color || upkeepOwner(game,target.id)!==color || !tradeNeighbors(source.id,target.id,game)) return false;
  placeTradedGift(room,giftId,gift,target);
  return true;
}
/** The trader offers gifts to another hero's neighboring ally; nothing moves until they accept. */
export function proposeUpkeepTrade(room: Room, color: PlayerColor, raw: unknown) {
  const game=room.game;
  if (game.upkeep?.stage!=='trade' || !upkeepCanAct(game,color)) return false;
  const offer=validTradeOffer(room,color,raw);
  if (!offer) return false;
  game.upkeep.offer=offer;
  return true;
}
export function answerUpkeepTrade(room: Room, color: PlayerColor, accept: boolean) {
  const game=room.game, offer=game.upkeep?.offer;
  if (game.phase!=='upkeep' || !offer || offer.to!==color) return false;
  game.upkeep.offer=null;
  // Both sides are checked again so a stale offer never moves gifts that have left.
  if (!accept || !validTradeOffer(room,offer.from,offer)) return true;
  const moving=[...offer.give.map(id=>[id,offer.toPalace]),...offer.take.map(id=>[id,offer.fromPalace])].map(([id,palaceId])=>({id,gift:room.boardGifts[id],palace:palaceById(palaceId)}));
  for (const {id} of moving) delete room.boardGifts[id];
  for (const {id,gift,palace} of moving) placeTradedGift(room,id,gift,palace);
  return true;
}
export function cancelUpkeepTrade(room: Room, color: PlayerColor) {
  const offer=room.game.upkeep?.offer;
  if (room.game.phase!=='upkeep' || !offer || offer.from!==color) return false;
  room.game.upkeep.offer=null;
  return true;
}
export function flipUpkeepGift(room: Room, giftId: string, color: string=upkeepController(room.game)) {
  const game=room.game, palace=game.upkeep?.stage==='trade' ? null : upkeepPalace(room,color);
  if (!palace || !upkeepEntry(game,color as PlayerColor)?.giftIds.includes(giftId)) return false;
  const cargo=game.players[color]?.cargo || [];
  const aboard=canTradeAtPalace(room,palace,color) ? cargo.find(g=>g.id===giftId) : null;
  const gift=aboard || room.boardGifts?.[giftId];
  if (!gift || gift.components || (!aboard && !atPalace(gift,palace))) return false;
  gift.faceUp=!gift.faceUp;
  if (aboard && !canPlaceCargo(cargo,gift,gift.slot)) { gift.faceUp=!gift.faceUp; return false; }
  if (!aboard && palaceGiftArea(gift)==='stored' && !canStorePalaceGift(gift,palaceBoardGifts(room,palace).filter(g=>g!==gift),palace.rank)) gift.palaceArea='circulating';
  return true;
}
export function moveAllUpkeepGifts(room: Room, palaceId: string, destination: string, color: string=upkeepController(room.game)) {
  const palace=upkeepPalace(room,color,palaceId);
  if (!palace || palace.id!==palaceId || !['stored','circulating'].includes(destination)) return false;
  let changed=false;
  if (destination==='stored') {
    // Merge stored stacks first, then add circulating commodities to them before
    // using any remaining storage spaces. Keep ship cargo and other palaces out.
    const entries=()=>Object.entries(room.boardGifts || {}).filter(([,gift])=>atPalace(gift,palace));
    for (const [sourceId] of entries().filter(([,gift])=>palaceGiftArea(gift)==='stored')) {
      const source=room.boardGifts[sourceId]; if (!source) continue;
      const target=entries().find(([id,gift])=>id!==sourceId && palaceGiftArea(gift)==='stored' && canStackGifts({...source,id:sourceId},{...gift,id}));
      if (target && stackGifts(room,sourceId,target[0],color)) changed=true;
    }
    for (const [sourceId] of entries().filter(([,gift])=>palaceGiftArea(gift)==='circulating')) {
      const source=room.boardGifts[sourceId]; if (!source || source.kind==='damage' || giftWeight(source)==='light') continue;
      const target=entries().find(([id,gift])=>palaceGiftArea(gift)==='stored' && canStackGifts({...source,id:sourceId},{...gift,id}));
      if (target && stackGifts(room,sourceId,target[0],color)) changed=true;
      else if (canStorePalaceGift(source,entries().map(([,gift])=>gift),palace.rank)) { source.palaceArea='stored'; changed=true; }
    }
  } else {
    for (const gift of palaceBoardGifts(room,palace)) if (gift.kind!=='damage' && palaceGiftArea(gift)!=='circulating') { gift.palaceArea='circulating'; changed=true; }
  }
  return changed;
}
const catAboard = (cargo: Gift[]) => cargo.some(gift=>gift.slot && gift.names?.[gift.faceUp ? 'front' : 'back']==='Cat');
// Loading the Cat discards every Rats gift on the ship, along with Rats about to be stowed.
function catchRats(room: Room, cargo: Gift[], hadCat: boolean) {
  if (hadCat || !catAboard(cargo)) return;
  const marketIds=pendingMarketIds(room.game.encounter);
  for (const rats of cargo.filter(gift=>isRats(gift) && (gift.slot || !marketIds.includes(gift.id)))) { cargo.splice(cargo.indexOf(rats),1); discardGift(room,rats); }
}
export function moveUpkeepGift(room: Room, giftId: string, destination: string, color: string=upkeepController(room.game)) {
  const game=room.game;
  if (typeof giftId!=='string') return false;
  // While trading, a hero may still choose what each of their allies keeps, but cannot load ships.
  const site=game.upkeep?.stage==='trade' ? palaces.find(palace=>atPalace(room.boardGifts?.[giftId],palace)) : null;
  const palace=upkeepPalace(room,color,site?.id);
  if (!palace) return false;
  const trading=game.upkeep?.stage!=='trade' && canTradeAtPalace(room,palace,color);
  const cargo=game.players[color]?.cargo || [];
  const aboard=cargo.find(g=>g.id===giftId), boardGift=room.boardGifts?.[giftId];
  const gift=aboard || boardGift;
  if (!gift || gift.kind==='damage' || (!aboard && !atPalace(gift,palace))) return false;
  const area=destination==='stored' || destination==='circulating';
  if ((!area || aboard) && !trading) return false;
  if (area) {
    if (aboard && isRats(gift)) return false;
    if (destination==='stored' && !canStorePalaceGift(gift,Object.entries(room.boardGifts || {}).filter(([key,g])=>key!==giftId && atPalace(g,palace)).map(([,g])=>g),palace.rank)) return false;
    if (aboard) cargo.splice(cargo.indexOf(aboard),1);
    (room.boardGifts ??= {})[giftId]={...gift,...normalized(palace),slot:null,palaceArea:destination};
  } else {
    const target=cargo.find(other=>other.id!==giftId && other.slot===destination && canStackGifts({...gift,id:giftId},other));
    if (target) return stackGifts(room,giftId,target.id,color);
    if (!giftSlots.some(slot=>slot.id===destination) || !canPlaceCargo(cargo,gift,destination)) return false;
    const hadCat=catAboard(cargo);
    if (aboard) aboard.slot=destination;
    else {
      const {x,y,palaceArea,...loaded}=boardGift;
      cargo.push({...loaded,id:giftId,slot:destination});
      delete room.boardGifts[giftId];
    }
    catchRats(room,cargo,hadCat);
  }
  return true;
}
// Saved rooms predate several fields and flows; bring them up to date in place.
function migrateGame(room: Room) {
  const game=room.game;
  if (game.phase === 'starting-cargo') game.phase='paris'; // Migrate saved setup phases.
  game.palaceArrivals ??= [];
  for (const gift of Object.values(room.boardGifts || {})) hydrateGift(gift);
  for (const player of Object.values(game.players)) for (const gift of player.cargo || []) hydrateGift(gift);
  // Resume upkeep saved before palace areas were tracked.
  for (const entry of game.upkeep?.palaces || []) for (const giftId of entry.giftIds) {
    const gift=room.boardGifts?.[giftId]; if (gift && !gift.palaceArea) gift.palaceArea='circulating';
  }
  // Upkeep once advanced through every palace in turn; resume each hero where that left off.
  if (game.upkeep && !game.upkeep.stage) {
    const upkeep=game.upkeep, index=upkeep.index ?? 0;
    upkeep.stage='generate'; upkeep.cursors={}; upkeep.ready=[];
    for (const color of new Set(upkeep.palaces.map(entry=>upkeepOwner(game,entry.palaceId)).filter(Boolean) as PlayerColor[])) {
      const entries=upkeepEntries(game,color), done=entries.filter(entry=>upkeep.palaces.indexOf(entry)<index).length;
      if (done>=entries.length) upkeep.ready.push(color); else upkeep.cursors[color]=done;
    }
    delete upkeep.index;
    if (game.phase==='upkeep' && upkeep.palaces.length && !upkeepGenerating(game).length) beginUpkeepTrade(room);
  }
  for (const palace of palaces) normalizePalaceStorage(room,palace);
  for (const statuses of [game.sackedPalaces, game.alliances]) for (const [palace, colors] of Object.entries(statuses || {})) { if (colors.length > 1) statuses[palace]=colors.slice(0,1); }
  for (const [palace,colors] of Object.entries(game.sackedPalaces || {})) if (colors.length && game.alliances) delete game.alliances[palace];
  for (const token of game.helens || []) if (token.palaceId === undefined && !token.owner) token.palaceId=(nearestTo(palaces,pixels(token as {x: number; y: number})) ?? palaces[0]).id;
  if (game.phase==='hospitality' && !game.encounterStep) game.encounterStep='hosting';
  // Older saves could be paused at the formerly manual Waylaid card.
  if (game.phase==='hospitality' && game.encounterStep==='hosting' && game.palaceChoice==='hospitality' && game.encounter?.name==='Waylaid' && !game.encounter.waylaidStage) {
    game.encounter.manual=false; game.encounter.drawPending=true; game.encounter.waylaidStage='roll';
    if (game.palacePreviouslyVisited === false) game.players[game.activePlayer].visitedPalaces=(game.players[game.activePlayer].visitedPalaces || []).filter(id=>id!==game.palaceId);
  }
  // Waylaid formerly chose gifts to lose; resume such saves at the damage step.
  if (game.encounter?.name==='Waylaid' && game.encounter.waylaidStage==='payment') game.encounter.waylaidStage='result';
  // Earlier versions removed a selected card from the hand and applied its storm immediately.
  const player=game.players?.[game.activePlayer], path=room.voyageInPlay?.[game.activePlayer];
  if (player) {
    player.themeHand ??= []; player.voyageSeas ??= [];
    player.voyageThemePending ??= game.phase==='voyage';
    const cargo=player.cargo ??= [];
    const placements=cargo.map(gift=>gift.slot);
    for (const gift of cargo) { hydrateGift(gift); gift.slot=null; }
    cargo.forEach((gift,i)=>{ if (placements[i] && canPlaceCargo(cargo,gift,placements[i])) gift.slot=placements[i]; });
  }
  if (player && path && !player.voyageHand.includes(path)) {
    player.voyageHand.push(path);
    if (voyageCardById(room.voyages?.[game.activePlayer])?.storm) player.preappliedStormPath=path;
  }
  game.seasonColor=seasonColors[game.season] ?? seasonColors.winter;
  // Games saved in the former pre-voyage phase reopen that window inside the voyage.
  if (game.phase === 'pre-voyage') { delete game.preVoyageQueue; delete game.preVoyageFirst; if (game.roundPhase) game.voyageStage ??= 'select'; startVoyage(room); }
  if (!Number.isInteger(game.voyagePlay)) game.voyagePlay=Math.max(1,Math.min(4,5-(player?.voyageHand?.length ?? 4)));
  if (game.phase === 'palace') {
    game.phase='hospitality';
    game.palaceChoice = game.encounter ? 'hospitality' : null;
  }
  if (!game.roundPhase) for (const color of Object.keys(game.players)) if (game.phase !== 'voyage' || color !== game.activePlayer) flushVoyageHand(room,color);
  // Resume saved handoffs now that player rotation is automatic.
  if (game.phase==='handoff') acceptHandoff(room);
  if (game.roundPhase==='voyage' && !game.voyageStage && !['welcome','paris'].includes(game.phase)) {
    resetVoyageSelection(game);
    if (game.stormEncounter || player?.stormChoice) {
      game.voyageStage='resolve'; game.voyageResolution=[game.activePlayer];
      if (path) game.voyageCommitted[game.activePlayer]=path;
    }
  }
  // Recover simple voyages left between automatic rounds by an interrupted handoff.
  if (room.gameConfiguration?.simpleVoyage && game.roundPhase==='voyage' && game.phase==='end' && game.voyageStage==='select' && !game.voyageFinish && !game.stormEncounter && !game.stormGroup && !game.stormResponse && !game.helenLook && voyageParticipants(game).some(color=>game.players[color].voyageStarted && game.players[color].voyageHand.length)) beginVoyageRound(room);
  // Older saves could pause a Fair Wind palace arrival for confirmation.
  if (game.roundPhase==='voyage' && game.voyageStage==='fair-wind' && game.voyageFinish?.player===game.activePlayer && game.players[game.activePlayer]?.encounterPalace && !game.stormEncounter && !game.stormGroup && !game.stormResponse && !game.helenLook) handoffVoyage(room);
  if (!resumeConsumedVoyage(room) && game.phase === 'voyage' && !room.voyages[game.activePlayer]) selectFirstVoyage(room);
}
export function initializeTurnGame(room: Room) {
  room.decks.experts ??= {draw:expertCatalog.map(expert=>({...expert})),discard:[]};
  for (const deck of [room.decks.gifts, room.decks.experts]) if (deck) for (const gift of [...deck.draw,...deck.discard]) hydrateGift(gift);
  if (room.game) { migrateGame(room); const e=room.game.encounter; if (room.game.phase==='hospitality' && room.game.encounterStep==='hosting' && e?.name==='Hostage' && !e.hostageStage) { e.hostageStage='choice'; e.manual=false; }
    // Older saves waited for a summer gift at Hostage; hostile encounters give none.
    if (e?.name==='Hostage' && e.drawPending) e.drawPending=false;
    return; }
  // Return any legacy selected cards before starting the single-player flow.
  for(const [ship,path] of Object.entries(room.voyageInPlay)) { discard(room,path); delete room.voyageInPlay[ship]; }
  room.voyages={};
  const helenSites=helenPalaces(helenSetupPlayers(room.lobby?.seats)).map(id=>palaces.find(palace=>palace.id===id)!);
  // Trial setup deals both ships face-up tokens in beginGame. A normal Paris
  // token here could take the real Helen out of that deal and hide it aboard.
  const paris=!room.gameConfiguration?.trial && !!room.lobby?.seats.some(seat=>seat.color==='yellow');
  const identities=shuffle(room, ['helen', ...Array(helenSites.length-(paris ? 0 : 1)).fill('illusion')]);
  const helens: HelenToken[]=helenSites.map((palace,index)=>({id:`helen-${palace.id}`, ...normalized(palace),identity:identities[index],palaceId:palace.id}));
  if (paris) helens.push({id:'helen-paris',identity:identities[helenSites.length],owner:'yellow'});
  room.game={helenWilling:true,turn:1,season:seasonOf(1),phase:'voyage',activePlayer:playerShip,players:{[playerShip]:newPlayer()},palaceId:null,encounter:null,helens,cyprusOneRegion:true};
  if (room.lobby) {
    const order: PlayerColor[]=shuffle(room,room.lobby.seats.map(seat=>seat.color).filter(color=>color!=='yellow'));
    if (room.lobby.seats.some(seat=>seat.color==='yellow')) order.unshift('yellow');
    room.game.playerOrder=order; room.game.activePlayer=order[0];
    room.game.players=Object.fromEntries(order.map(color=>[color,newPlayer()]));
    room.game.roundPhase='voyage'; room.game.palaceArrivals=[]; room.game.phase='welcome'; room.pieces={};
  } else if (room.gameConfiguration?.trial) room.game.phase='trial-unimplemented';
  else if (room.gameConfiguration?.voyage === false) {
    room.game.alliances={[palaces[0].id]:[playerShip]}; startTurn(room);
  } else startTurn(room);
}
export function beginGame(room: Room) {
  if (room.game.phase!=='welcome') return false;
  if (room.gameConfiguration?.trial) {
    // Trial combat games start each hero with one random weapon and one random armor aboard, plus random cargo to test spoils.
    for (const player of Object.values(room.game.players || {})) if (room.decks.gifts) { equipStartingArsenal(room.decks.gifts.draw, player.cargo, randomInt, newId); loadRandomGifts(room.decks.gifts.draw, player.cargo, 4, randomInt, newId); }
    // The first hero carries the real Helen and the second a phantom, both face up.
    const [first, second] = room.game.playerOrder || Object.keys(room.game.players || {}) as PlayerColor[];
    for (const [color, identity] of [[first, 'helen'], [second, 'illusion']] as const) {
      const token = color && room.game.helens.find(item => item.identity === identity && !item.owner);
      if (token) { token.owner = color; token.faceUp = true; token.palaceId = null; delete token.x; delete token.y; }
    }
    room.game.phase='trial-unimplemented'; return true;
  }
  if (room.gameConfiguration?.voyage === false) {
    room.game.alliances=Object.fromEntries((room.game.playerOrder || [playerShip]).map((color,index)=>[palaces[index].id,[color]]));
    startTurn(room); return true;
  }
  if (room.game.players.yellow) {
    const game=room.game, tokens=room.disableHelens ? room.disabledHelenTokens || [] : game.helens;
    // Older rooms have no Paris token, so Paris takes one from the board.
    const token=tokens.some(item=>item.owner==='yellow') ? null : tokens[randomInt(tokens.length)];
    if (token) { token.owner='yellow'; delete token.palaceId; delete token.x; delete token.y; }
    for (const name of room.gameConfiguration?.themes === false ? [] : ['master-shipwork','night-attack']) {
      const source=[room.decks.theme.draw, room.excludedThemeCards || []].find(cards=>cards.some(path=>path.endsWith(`-${name}.webp`)));
      const index=source?.findIndex(path=>path.endsWith(`-${name}.webp`)) ?? -1;
      if (source && index!==-1) game.players.yellow.themeHand.push(...source.splice(index,1));
    }
    game.startingGiftIds=[];
    drawCargo(room,game.players.yellow.cargo,6,game.startingGiftIds);
    game.activePlayer='yellow'; game.phase='paris';
    for (const player of Object.values(game.players)) player.voyageThemePending=false;
    game.startingMasterShipwork=game.players.yellow.themeHand.find(path=>path.endsWith('-master-shipwork.webp'));
    return true;
  }
  startTurn(room); return true;
}
export function finishStartingCargo(room: Room) {
  if (room.game.phase !== 'paris' || room.game.stormEncounter || room.game.startingMasterShipwork || unstowedRats(activePlayer(room).cargo) || hasUnplacedDamage(activePlayer(room).cargo)) return false;
  clearCargo(room); delete room.game.startingGiftIds;
  if (room.game.initialParisStorm) startParisSetupStorm(room); else startTurn(room);
  return true;
}

function resetVoyageSelection(game: Game) {
  game.voyageStage='select'; game.voyageCommitted={}; game.voyageResolution=[]; delete game.voyageResolutionOrder;
}
function activateVoyage(room: Room, color: PlayerColor) {
  room.game.handoff={player:color,phase:'voyage'}; room.game.phase='handoff';
  return acceptHandoff(room);
}
function voyagePriority(path: string, player: Player) {
  return voyageCardPriority(path, player) ?? Infinity;
}
// Stable sorting keeps the saved player order as a deterministic tie-breaker.
function beginResolution(room: Room, participants: PlayerColor[]) {
  const game=room.game;
  game.voyageResolution=participants.sort((a,b)=>voyagePriority(game.voyageCommitted[a],game.players[a])-voyagePriority(game.voyageCommitted[b],game.players[b]));
  game.voyageResolutionOrder=[...game.voyageResolution];
  game.voyageStage='resolve';
  return activateVoyage(room,game.voyageResolution[0]);
}
const voyageParticipants = (game: Game) => turnOrder(game).filter(color=>!game.players[color].voyageDone && !sittingOut(game,color));
// Each Delay card makes its player sit out one of the opening weeks.
function passDelayedWeek(game: Game) {
  for (const color of turnOrder(game)) if (sittingOut(game,color)) game.players[color].voyageDelays!--;
}
function skipEmptyWeeks(game: Game) {
  while (!voyageParticipants(game).length && turnOrder(game).some(color=>sittingOut(game,color))) passDelayedWeek(game);
}
export function commitVoyage(room: Room, path: string=room.voyageInPlay[room.game.activePlayer], color: PlayerColor=room.game.activePlayer) {
  const game=room.game;
  if (game.phase!=='voyage' || game.voyageStage!=='select' || game.stormEncounter || !game.players[color] || game.players[color].voyageDone || sittingOut(game,color) || game.voyageCommitted[color]) return false;
  if (!playVoyage(room,path,color)) return false;
  game.voyageCommitted[color]=path;
  const participants=voyageParticipants(game);
  const next=participants.find(color=>!game.voyageCommitted[color]);
  if (next) return room.lobby && !room.lobby.solo ? true : activateVoyage(room,next);
  return beginResolution(room,participants);
}
// Simple voyages use the same committed-card resolution as chosen voyages.
function beginVoyageRound(room: Room) {
  const game=room.game, participants=voyageParticipants(game);
  if (!room.gameConfiguration?.simpleVoyage) return activateVoyage(room,participants[0]);
  game.phase='voyage';
  for (const color of participants) {
    const hand=game.players[color].voyageHand;
    const path=hand.length ? hand[randomInt(hand.length)] : undefined;
    if (path && playVoyage(room,path,color)) game.voyageCommitted[color]=path;
  }
  const ready=participants.filter(color=>game.voyageCommitted[color]);
  return ready.length ? beginResolution(room,ready) : false;
}
// Only cards that could actually be played open the window: Intercept and Leviathan need a target,
// Repairs at Sea needs damage, Divine Patroness is idle in the Doldrums, Storm Reverses only answers storms,
// Doldrums lasts the turn, and Fair Wind needs voyage cards left to play.
function hasInterVoyageCard(room: Room, color: PlayerColor) {
  const game=room.game, player=game.players[color];
  if (player?.skipInterVoyage) return false;
  return player?.themeHand?.some(card => isThemePlayable(card) && themeScheduleOptions[card]?.includes('voyage') && !isThemeCard(card,'storm-reverses')
    && (!isThemeCard(card,'doldrums') || !game.doldrums)
    && (!isThemeCard(card,'fair-wind-and-smooth-seas') || fairWindPlayable(game,color))
    && (!isThemeCard(card,'intercept') || interceptTargets(room,color).length > 0)
    && (!isThemeCard(card,'leviathan') || leviathanTargets(room).length > 0)
    && (!isThemeCard(card,'divine-patroness') || !room.game.doldrums)
    && (!isThemeCard(card,'repairs-at-sea') || room.game.players[color].cargo?.some(gift=>gift.kind==='damage' && gift.slot)));
}
// Let card holders act before week 1 and after everyone has moved, before the next selection.
function beginInterVoyage(room: Room, preVoyage=false) {
  const game=room.game;
  // Set the flag first: before week 1, Fair Wind does not need a dealt voyage hand.
  if (preVoyage) game.preVoyage=true; else delete game.preVoyage;
  const queue=turnOrder(game).filter(color=>hasInterVoyageCard(room,color));
  if (!queue.length) { delete game.preVoyage; return false; }
  game.interVoyageQueue=queue; game.voyageStage='inter-voyage'; game.phase='voyage'; game.activePlayer=queue[0];
  return true;
}
/** After a card resolves, a hero with no other playable Voyage card continues automatically. */
export function continueAfterVoyageCard(room: Room) {
  const game=room.game;
  if (game.phase === 'voyage' && game.voyageStage === 'inter-voyage' && game.interVoyageQueue?.[0] === game.activePlayer && !game.stormResponse && !hasInterVoyageCard(room,game.activePlayer)) finishInterVoyage(room);
}
/** Continue now and skip this player's remaining inter-voyage windows for the rest of the voyage. */
export function skipInterVoyage(room: Room) {
  const game=room.game, player=game.players[game.activePlayer];
  if (!player || game.phase !== 'voyage' || game.voyageStage !== 'inter-voyage' || game.interVoyageQueue?.[0] !== game.activePlayer) return false;
  player.skipInterVoyage=true;
  if (finishInterVoyage(room)) return true;
  delete player.skipInterVoyage; return false;
}
export function finishInterVoyage(room: Room) {
  const game=room.game;
  if (game.seaRepair || game.phase !== 'voyage' || game.voyageStage !== 'inter-voyage' || game.interVoyageQueue?.[0] !== game.activePlayer || game.stormEncounter || game.stormGroup || game.zeusResponse || game.helenLook) return false;
  game.interVoyageQueue.shift();
  while (game.interVoyageQueue.length && !hasInterVoyageCard(room,game.interVoyageQueue[0])) game.interVoyageQueue.shift();
  if (game.interVoyageQueue.length) game.activePlayer=game.interVoyageQueue[0];
  else return closeInterVoyage(room);
  return true;
}
function closeInterVoyage(room: Room) {
  const game=room.game;
  delete game.interVoyageQueue; delete game.preVoyage; resetVoyageSelection(game);
  // Fair Wind players sail their remaining cards before the next priority round.
  if (game.fairWindQueue?.length) {
    game.voyageStage='fair-wind'; activateVoyage(room,game.fairWindQueue[0]);
    if (!activePlayer(room).voyageHand.length) handoffVoyage(room);
    return true;
  }
  // A card in the window (Leviathan) can wreck the last ship still sailing.
  if (!voyageParticipants(game).length) return endVoyageRound(room);
  // The window is closed even when no hero can play a card yet; the heroes then choose in the select stage.
  beginVoyageRound(room);
  return true;
}
/**
 * Keep the inter-voyage window with a hero who can act. A card played in the window (a storm from
 * Divine Patroness, Leviathan, Intercept) can wreck the hero who holds it, and the storm that follows
 * can leave another hero active. Wrecked heroes leave the queue, the hero at its head is active, and
 * an empty queue closes the window. True when the window changed.
 */
export function settleInterVoyageWindow(room: Room) {
  const game=room.game;
  if (game?.phase==='voyage' && game.voyageStage==='fair-wind') return settleFairWind(room);
  if (game?.phase!=='voyage' || game.voyageStage!=='inter-voyage' || !game.interVoyageQueue) return false;
  if (game.stormEncounter || game.stormGroup || game.zeusResponse || game.stormResponse || game.beggingResponse || game.diceResponse || game.soloStormResponse || game.helenLook || game.seaRepair || game.interceptPlunder || game.trialMeeting || game.insideInformation || game.handoff) return false;
  const queue=game.interVoyageQueue, length=queue.length;
  while (queue.length && (game.players[queue[0]]?.shipwrecked || game.players[queue[0]]?.exitedBoard)) queue.shift();
  if (!queue.length) { closeInterVoyage(room); return true; }
  if (game.activePlayer!==queue[0]) { game.activePlayer=queue[0]; return true; }
  return queue.length!==length;
}
/**
 * A storm in the Fair Wind stage can wreck the hero who sails, or the Fair Wind hero's voyage ended before the stage.
 * That hero has no action left, so the stage moves on to the next Fair Wind hero (or ends) as soon as nothing else waits.
 */
function settleFairWind(room: Room) {
  const game=room.game, head=game.fairWindQueue?.[0];
  if (!head || game.stormEncounter || game.stormGroup || game.zeusResponse || game.stormResponse || game.beggingResponse || game.diceResponse || game.soloStormResponse || game.helenLook || game.seaRepair || game.interceptPlunder || game.trialMeeting || game.insideInformation || game.handoff) return false;
  const player=game.players[head];
  // Also a hero whose voyage already ended (arrived at a palace in the window before) with no card left to sail.
  const finished=player?.voyageDone && !player.voyageHand?.length;
  if (!player?.shipwrecked && !player?.exitedBoard && !finished) return false;
  game.activePlayer=head; flushVoyageHand(room,head);
  handoffVoyage(room);
  return true;
}
// Called only after a voyage card and all of its storm effects have resolved.
export function handoffVoyage(room: Room): boolean {
  const game=room.game;
  if (game.seaRepair || game.roundPhase!=='voyage' || game.stormEncounter || game.interceptPlunder || game.handoff || (game.phase==='voyage' && game.voyageStage==='select' && !activePlayer(room).shipwrecked && !activePlayer(room).voyageDone)) return false;
  // Only finishInterVoyage moves the inter-voyage window. A late handoff (after a storm or a card) must not
  // pass the turn to the next player in order, or the queue's holder can never act and the game stalls.
  if (game.phase==='voyage' && game.voyageStage==='inter-voyage') return false;
  const player=activePlayer(room);
  player.voyagePlay=game.voyagePlay;
  // Finished voyages continue without a separate confirmation; arrivals resolve once every ship is done.
  delete game.voyageFinish; delete player.voyageFinishPending;
  if (game.voyageStage==='fair-wind') {
    if (game.phase!=='end' && !player.encounterPalace && player.voyageHand.length) return true;
    player.voyageDone=true; flushVoyageHand(room);
    game.fairWindQueue?.shift();
    if (game.fairWindQueue?.length) {
      const next=game.fairWindQueue[0];
      if (game.players[next].voyageStarted) return activateVoyage(room,next);
      game.activePlayer=next; deal(room,false);
      if (game.phase==='end') return handoffVoyage(room);
      return true;
    }
    delete game.fairWindQueue;
    const next=voyageParticipants(game)[0];
    if (next) { resetVoyageSelection(game);
      if (room.gameConfiguration?.simpleVoyage) { game.activePlayer=next; for (const color of voyageParticipants(game)) if (!game.players[color].voyageStarted) { game.activePlayer=color; deal(room,false); } }
      return beginVoyageRound(room); }
    game.voyageStage='resolve'; game.voyageResolution=[];
  }

  if (game.phase==='hospitality' || game.phase==='end') {
    if (game.phase==='hospitality') player.encounterPalace=game.palaceId;
    player.voyageDone=true; flushVoyageHand(room);
  }
  if (game.voyageStage==='select') {
    delete game.voyageCommitted[game.activePlayer];
    if (game.fairWindQueue?.length && player.voyageDone) {
      game.voyageStage='fair-wind';
      return activateVoyage(room,game.fairWindQueue[0]);
    }
    const participants=voyageParticipants(game);
    const next=participants.find(color=>!game.voyageCommitted[color]);
    if (next) return activateVoyage(room,next);
    if (participants.length) return beginResolution(room,participants);
  } else if (game.voyageStage==='resolve') {
    game.voyageResolution=game.voyageResolution.filter(color=>color!==game.activePlayer);
    if (game.voyageResolution.length) return activateVoyage(room,game.voyageResolution[0]);
    passDelayedWeek(game); skipEmptyWeeks(game);
    const next=voyageParticipants(game)[0];
    if (next && beginInterVoyage(room)) return true;
    resetVoyageSelection(game);
    if (next) return beginVoyageRound(room);
  } else {
    // Retain the previous flow for older rooms without priority selection state.
    const order=turnOrder(game), index=order.indexOf(game.activePlayer);
    const next=Array.from({length:order.length},(_,i)=>order[(index+i+1)%order.length]).find(color=>!game.players[color].voyageDone);
    if (next===game.activePlayer) return true;
    if (next) return activateVoyage(room,next);
  }
  return endVoyageRound(room);
}
// Every ship is done: arrivals draw their theme cards and the encounters begin.
function endVoyageRound(room: Room) {
  const game=room.game;
  for (const color of game.playerOrder) if (game.players[color].shipwrecked) finishVoyageThemes(room,color,false);
  const order=encounterOrder(game);
  if (!order.length) { game.phase='complete'; return true; }
  // Arrival draws are simultaneous in multiplayer; no encounter starts until
  // every eligible player has drawn and resolved their hand limit.
  if (room.lobby && !room.lobby.solo && order.some(color=>game.players[color].voyageThemePending && !game.players[color].shipwrecked)) {
    for (const color of order) delete game.players[color].voyageFinishPending;
    game.arrivalDrawsPending=true; game.roundPhase='encounter'; game.voyageStage=undefined;
    game.voyageCommitted={}; game.voyageResolution=[]; game.activePlayer=order.find(color=>!game.players[color].shipwrecked) || order[order.length-1];
    game.phase='end'; game.palaceId=null; game.encounterStep=null;
    return true;
  }
  // One person controls every hero in solo play, so show each arrival before
  // starting the first encounter. Multiplayer clients draw independently.
  const soloArrivals=room.lobby?.solo ? order.filter(color=>game.players[color].voyageThemePending && !game.players[color].shipwrecked) : [];
  if (soloArrivals.length) {
    game.soloArrivalQueue=soloArrivals; game.roundPhase='encounter'; game.voyageStage=undefined;
    game.voyageCommitted={}; game.voyageResolution=[]; game.activePlayer=soloArrivals[0];
    game.palaceId=game.players[game.activePlayer].encounterPalace || null;
    game.phase=game.palaceId ? 'hospitality' : 'end'; game.encounterStep=game.palaceId ? 'arrival' : null;
    return true;
  }
  if (beginAsyncEncounters(room)) return true;
  game.handoff={player:order.find(color=>!game.players[color].shipwrecked) || order[order.length-1],phase:'encounter'};
  game.phase='handoff'; return acceptHandoff(room);
}
// A storm may interrupt after a committed card was already consumed.
export function resumeConsumedVoyage(room: Room) {
  const game=room.game, color=game.activePlayer, card=game.voyageCommitted?.[color];
  if (game.roundPhase !== 'voyage' || game.phase !== 'voyage' || game.voyageStage !== 'resolve' || game.voyageResolution?.[0] !== color || !card || game.stormEncounter || game.stormGroup || game.stormResponse || game.zeusResponse || game.diceResponse || game.trialMeeting || game.handoff || room.voyageInPlay?.[color] || game.players[color]?.voyageHand.includes(card)) return false;
  return handoffVoyage(room);
}
export function finishVoyage(room: Room, color: PlayerColor = room.game.activePlayer) {
  const game=room.game;
  if (game.seaRepair) return false;
  if (room.lobby && !room.lobby.solo && game.players[color]?.voyageFinishPending) {
    delete game.players[color].voyageFinishPending;
    return true;
  }
  if (!voyageFinishing(game) || game.stormEncounter || game.stormGroup || game.stormResponse || game.helenLook || needsThemeDiscard(game)) return false;
  game.voyageFinish.confirmed=true;
  return handoffVoyage(room);
}
export function acceptHandoff(room: Room) {
  const game=room.game, target=game.handoff;
  if (game.phase!=='handoff' || !target || game.stormEncounter) return false;
  game.handoff=null; game.activePlayer=target.player;
  clearEncounter(game); game.encounterStep=null; game.helenResult=null; game.helenLooked=null; game.palaceId=null;
  const player=activePlayer(room);
  if (target.phase==='voyage') {
    if (!player.voyageStarted) deal(room);
    else {
      enterBoard(room); game.phase='voyage'; game.voyagePlay=player.voyagePlay || 1;
      const committed=game.voyageCommitted?.[game.activePlayer];
      if (game.voyageStage==='resolve' && committed) { room.voyageInPlay[game.activePlayer]=committed; room.voyages[game.activePlayer]=cardId(committed); }
      else selectFirstVoyage(room);
    }
    if (game.phase === 'voyage' && game.voyageStage === 'select' && room.lobby && !room.lobby.solo) {
      for (const color of game.playerOrder) selectFirstVoyage(room,color);
    }
  } else {
    game.hiddenPalaces={}; game.roundPhase='encounter'; game.voyageStage=undefined; game.voyageCommitted={}; game.voyageResolution=[]; game.phase='end';
    const palace=palaceById(player.encounterPalace);
    if (palace && room.gameConfiguration?.encounter !== false) arriveAtPalace(room,palace);
  }
  return true;
}
const visitedBefore = (game: Game) => game.palacePreviouslyVisited ?? game.players[game.activePlayer].visitedPalaces?.includes(game.palaceId);
export function themeSchedule(game: Game) {
  if (game.phase === 'paris') return 'paris';
  if (game.phase === 'end' && !game.arrivalDrawsPending && game.roundPhase !== 'voyage') return 'repair';
  if (game.stormEncounter || game.stormGroup) return 'storm-resolution';
  if (game.interceptPlunder) return null;
  if (game.phase === 'voyage' && game.voyageStage === 'inter-voyage' || voyageFinishing(game)) return 'voyage';
  if (upkeepTradeWindow(game)) return 'trade';
  if (game.phase === 'hospitality' && game.encounterStep === 'hosting' && game.palaceChoice === 'hospitality' && game.encounter && !game.encounter.needsValue && !game.encounter.drawPending) return 'hospitality';
  if (game.phase === 'hospitality' && game.encounterStep !== 'arrival') return game.encounterStep === 'oracle' ? 'oracle' : game.encounterStep === 'hosting' && game.palaceChoice === 'diplomacy' && !game.diplomacy?.roll && !game.diplomacy?.automatic && !game.diplomacy?.beggedOff ? 'diplomacy' : 'encounter';
  return null;
}
export function publicRoom(room: Room): PublicRoom {
  const {disabledHelenTokens, ...visibleRoom}=room;
  return {...visibleRoom,game:{...room.game,helenYearSeasonCard:faceUpYearSeason(room),themeSchedule:themeSchedule(room.game),helens:room.game.helens.map(({identity,...token})=>token.owner && (token.faceUp || room.openPlay) ? {...token,identity} : token),helenOptions:room.game.encounterStep==='helen' ? helenOptions(room) : null}};
}
function selectFirstVoyage(room: Room, color: PlayerColor = room.game.activePlayer) {
  const hand=room.game.players[color]?.voyageHand || [];
  const first=[...hand].sort((a,b)=>(voyageCardById(cardId(a))?.priority ?? Infinity)-(voyageCardById(cardId(b))?.priority ?? Infinity))[0];
  if(first && !room.voyages[color]) playVoyage(room,first,color);
}
export function playVoyage(room: Room, path: string, color: PlayerColor=room.game.activePlayer) {
  const game=room.game, player=game.players[color];
  if(game.phase!=='voyage' || (game.voyageStage==='resolve' || game.voyageStage==='inter-voyage') || !player || player.voyageDone || game.voyageCommitted?.[color] || !player.voyageHand.includes(path) || (player.stormChoice && room.voyageInPlay[color] !== path)) return false;
  const card=voyageCardById(cardId(path)); if(!card) return false;
  if (room.voyageInPlay[color] !== path) player.voyageRotation=0;
  room.voyages[color]=card.id; room.voyageInPlay[color]=path;
  return true;
}
export function rotateVoyage(room: Room, color: PlayerColor, rotation: number) {
  const game=room.game, player=game.players[color];
  if (game.phase !== 'voyage' || game.voyageStage === 'inter-voyage' || game.stormEncounter || !player || player.voyageDone || player.stormChoice || (game.voyageStage === 'resolve' && game.activePlayer !== color) || (game.voyageStage !== 'resolve' && game.voyageCommitted?.[color]) || !room.voyageInPlay[color] || !hasExpert(player.cargo, 'Master Navigator') || ![-90, 0, 90].includes(rotation)) return false;
  player.voyageRotation=rotation as -90 | 0 | 90;
  return true;
}
type HandKind = 'theme' | 'voyage';
const handOf = (player: Player | undefined, kind: string) => player?.[`${kind as HandKind}Hand`];
// Hand operations use indices so reordering and discarding remain unambiguous.
export function reorderHand(room: Room, kind: string, from: number, to: number) {
  if (!['theme','voyage'].includes(kind)) return false;
  const hand=handOf(activePlayer(room),kind);
  if (!Array.isArray(hand) || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= hand.length || to >= hand.length || from === to) return false;
  hand.splice(to,0,hand.splice(from,1)[0]); return true;
}
export function adminDrawHand(room: Room, kind: string) {
  if (!['theme','voyage'].includes(kind) || (kind === 'voyage' && room.game.phase !== 'voyage')) return false;
  const hand=handOf(activePlayer(room),kind);
  const deck=room.decks[kind === 'theme' ? 'theme' : `voyage-${room.game.season}`] as Deck<string>;
  if (!Array.isArray(hand) || !deck || (kind === 'theme' && hand.length >= 7)) return false;
  const path=take(room, deck); if (!path) return false;
  hand.push(path);
  if (kind === 'voyage' && room.game.phase === 'voyage' && !room.voyages[room.game.activePlayer]) selectFirstVoyage(room);
  return true;
}
export function adminDrawHospitality(room: Room) {
  const deck=room.decks.hospitality;
  if (!deck || (!deck.draw.length && !deck.discard.length)) return false;
  room.game.stormEncounter=null;
  if (!adminSetPhase(room,'hospitality','hosting')) return false;
  room.game.encounter=null; room.game.palaceChoice='hospitality';
  return drawHospitality(room, randomInt, true);
}
/** Determine whether the storm can still be moved before the ship. */
function stormOrderPending(room: Room) {
  const player=activePlayer(room), path=room.voyageInPlay[room.game.activePlayer];
  const card=voyageCardById(room.voyages[room.game.activePlayer]);
  return {player, path, card, pending:!!card?.storm && !room.game.doldrums && !player.fairWind && !player.stormChoice && player.preappliedStormPath!==path};
}
export function canMoveShip(room: Room) {
  const {player, card}=stormOrderPending(room);
  return room.game.phase==='voyage' && room.game.voyageStage!=='select' && room.game.voyageStage!=='inter-voyage' && !player.encounterPalace && !!card;
}
export function chooseStormOrder(room: Room, choice: string) {
  const {player, path, pending}=stormOrderPending(room);
  if(room.game.phase!=='voyage' || room.game.voyageStage==='select' || room.game.voyageStage==='inter-voyage' || player.encounterPalace || !pending || !['before','after'].includes(choice)) return false;
  player.stormChoice=choice;
  if(choice==='before') { room.storm=nextStormSite(room.storm, !!room.game.stormReversed); player.preappliedStormPath=path; }
  return true;
}
export function finishMovement(room: Room, destination: Destination) {
  const game=room.game, player=activePlayer(room);
  finishPlayed(room);
  if (exitNodes.has(destination.id) && game.turn >= 10) {
    // Leaving the board doubles all fame, Helen included. Helen fame stays hidden (src/fame.ts).
    captureExitSources(room, game.activePlayer);
    player.exitFame=2 * publicFame(room,game.activePlayer);
    player.exitHelenFame=2 * helenFame(room,game.activePlayer);
    player.exitedBoard=true; player.voyageDone=true; player.voyageThemePending=false;
    delete room.pieces[game.activePlayer];
    flushVoyageHand(room);
    game.phase=game.roundPhase === 'voyage' ? 'end' : 'complete';
    return;
  }
  const palace=palaces.find(p=>p.node===destination.id);
  if(palace) {
    arriveAtPalace(room, palace);
  } else if (!player.voyageHand.length) game.phase='end';
  else selectFirstVoyage(room);
}
export function consumeInterruptedVoyage(room: Room) { if (room.voyageInPlay[room.game.activePlayer]) finishPlayed(room); }
export function arriveAtPalace(room: Room, palace: Palace) {
  const game=room.game, player=activePlayer(room);
  player.lastPalace=palace.id;
  if (game.roundPhase==='voyage' && game.voyageStage) {
    // The first arrival parks the ship for this voyage; remaining cards still resolve.
    if (!player.encounterPalace) {
      player.encounterPalace=palace.id;
      const arrivals=game.palaceArrivals ??= [];
      if (!arrivals.some(arrival=>arrival.player===game.activePlayer)) arrivals.push({player:game.activePlayer,palaceId:palace.id});
    }
    game.phase=!player.voyageDone && player.voyageHand.length ? 'voyage' : 'end';
    return;
  }
  game.hiddenPalaces={};
  flushVoyageHand(room);
  game.palacePreviouslyVisited=!!player.visitedPalaces?.includes(palace.id);
  if (!game.palacePreviouslyVisited) (player.visitedPalaces ??= []).push(palace.id);
  clearEncounter(game); game.palaceId=palace.id; game.phase='hospitality'; game.encounterStep=player.voyageThemePending ? 'arrival' : 'hosting'; game.helenResult=null; game.helenLooked=null;
}
export function drawArrivalThemes(room: Room, color: PlayerColor = room.game.activePlayer) {
  const game=room.game, player=game.players[color];
  if (player?.voyageFinishPending || game.soloArrivalQueue && game.soloArrivalQueue[0] !== color) return false;
  if (!(game.roundPhase === 'encounter' || !game.roundPhase && game.phase === 'hospitality' && game.encounterStep === 'arrival' && game.activePlayer === color) || !player || player.shipwrecked || !player.voyageThemePending || !finishVoyageThemes(room,color,game.roundPhase === 'encounter' && !player.encounterPalace)) return false;
  if (game.arrivalDrawsPending) {
    finishArrivalDraws(room);
  } else if (game.soloArrivalQueue) {
    if (!needsThemeDiscard(game,color)) advanceSoloArrival(room);
  } else if (color === game.activePlayer && game.phase === 'hospitality' && game.encounterStep === 'arrival') game.encounterStep='hosting';
  else if (game.roundPhase === 'encounter' && game.phase === 'end' && !game.players[game.activePlayer]?.encounterPalace && !game.players[game.activePlayer]?.voyageThemePending && !needsThemeDiscard(game)) nextTurn(room);
  return true;
}
function finishArrivalDraws(room: Room) {
  const game=room.game, order=encounterOrder(game);
  if (order.some(color => !game.players[color].shipwrecked && (game.players[color].voyageThemePending || needsThemeDiscard(game,color)))) return;
  delete game.arrivalDrawsPending;
  if (beginAsyncEncounters(room)) return;
  game.handoff={player:order.find(color=>!game.players[color].shipwrecked) || order[order.length-1],phase:'encounter'};
  game.phase='handoff'; acceptHandoff(room);
  if (game.phase === 'end' && !game.players[game.activePlayer].encounterPalace) nextTurn(room);
}
/** Experimental: every hero starts their encounter at once; the round ends when all have finished Helen. */
function beginAsyncEncounters(room: Room) {
  const game=room.game, players=encounterOrder(game).filter(color=>!game.players[color].shipwrecked);
  if (!asyncEncountersEnabled(room) || players.length<2) return false;
  const base=captureContext(game), contexts: AsyncEncounters['contexts']={};
  for (const color of players) {
    applyContext(game,structuredClone(base));
    game.handoff={player:color,phase:'encounter'}; game.phase='handoff'; acceptHandoff(room);
    contexts[color]=captureContext(game);
  }
  const [first]=players;
  applyContext(game,contexts[first]); delete contexts[first];
  game.asyncEncounters={players,done:[],current:first,contexts};
  // Heroes who finished at sea have nothing to resolve.
  for (const color of players) {
    if (!game.asyncEncounters) break;
    enterAsyncEncounter(game,color);
    if (game.phase==='end' && !game.players[color].encounterPalace) nextTurn(room);
  }
  if (game.asyncEncounters) settleAsyncEncounters(game);
  return true;
}
/** Park a hero who finished Helen; returns true once every hero has finished. */
function finishAsyncEncounter(room: Room) {
  const game=room.game, state=game.asyncEncounters;
  if (!state.done.includes(game.activePlayer)) state.done.push(game.activePlayer);
  clearEncounter(game); game.encounterStep=null; game.palaceId=null; game.helenResult=null; game.helenLooked=null; game.phase='encounter-wait';
  const next=state.players.find(color=>!state.done.includes(color));
  if (next) { enterAsyncEncounter(game,next); return false; }
  delete game.asyncEncounters;
  return true;
}
function advanceSoloArrival(room: Room) {
  const game=room.game;
  game.soloArrivalQueue.shift();
  if (game.soloArrivalQueue.length) {
    game.activePlayer=game.soloArrivalQueue[0]; game.palaceId=game.players[game.activePlayer].encounterPalace || null;
    game.phase=game.palaceId ? 'hospitality' : 'end'; game.encounterStep=game.palaceId ? 'arrival' : null;
  } else {
    delete game.soloArrivalQueue;
    const order=encounterOrder(game);
    game.handoff={player:order.find(candidate=>!game.players[candidate].shipwrecked) || order[order.length-1],phase:'encounter'};
    game.phase='handoff'; acceptHandoff(room);
  }
}
export function discardArrivalTheme(room: Room, index: number, color: PlayerColor = room.game.activePlayer) {
  if (!discardExcessTheme(room,index,color)) return false;
  const game=room.game, player=game.players[color];
  if (game.arrivalDrawsPending) { finishArrivalDraws(room); return true; }
  if (game.soloArrivalQueue?.[0] === color && !player.voyageThemePending && !needsThemeDiscard(game,color)) { advanceSoloArrival(room); return true; }
  if (color === game.activePlayer && game.phase === 'end' && game.oracleChoice === 'theme' && !needsThemeDiscard(game,color)) return continueAfterEncounter(room);
  if (color === game.activePlayer && game.roundPhase === 'encounter' && game.phase === 'end' && !player.encounterPalace && !player.voyageThemePending && !needsThemeDiscard(game,color)) nextTurn(room);
  return true;
}
export function discardArrivalThemes(room: Room, cards: unknown, color: PlayerColor = room.game.activePlayer) {
  const hand = room.game.players[color]?.themeHand;
  if (!needsThemeDiscard(room.game, color) || !room.decks.theme || !Array.isArray(cards) || cards.length !== hand.length - 7 || new Set(cards).size !== cards.length || cards.some(card => typeof card !== 'string' || !hand.includes(card))) return false;
  for (const card of cards) {
    if (!discardArrivalTheme(room, hand.indexOf(card), color)) return false;
  }
  return true;
}
export function canPassVoyage(room: Room) {
  const game = room.game;
  return game.phase === 'voyage' && game.voyageStage !== 'select' && game.voyageStage !== 'inter-voyage' && !!room.voyages[game.activePlayer];
}
export function passVoyage(room: Room) {
  if (!canPassVoyage(room)) return false;
  finishPlayed(room); if(!activePlayer(room).voyageHand.length) room.game.phase='end'; else selectFirstVoyage(room); return true;
}
function drawGifts(room: Room, amount: number) {
  const player=activePlayer(room), encounter=room.game.encounter, before=encounter.drawnGiftIds.length;
  drawCargo(room,player.cargo,amount,encounter.drawnGiftIds);
  const drawn=encounter.drawnGiftIds.length-before;
  // Expert hospitality grants its named token in addition to the printed gifts.
  // Keep experts out of ordinary gift draws, including after they are discarded.
  const name=encounter.expert ?? hospitality[encounter.path]?.expert;
  if (name) {
    const deck=room.decks.experts;
    const pool=[deck.draw,deck.discard].find(pool=>pool.some(expert=>expert.name===name));
    if (pool) {
      const [expert]=pool.splice(pool.findIndex(expert=>expert.name===name),1), expertId=newId();
      player.cargo.push({...expert,id:expertId,faceUp:true});
      encounter.drawnGiftIds.push(expertId);
    }
  }
  return drawn;
}
/** Gifts awarded by a palace action rather than a hospitality card. */
function awardGifts(room: Room, name: string, palace: Palace, amount: number) {
  const encounter: HospitalityEncounter={path:'',name,gifts:'',text:'',palace:palace.name,rank:palace.rank,requested:amount,drawn:null,drawPending:false,needsValue:false,manual:false,drawnGiftIds:[]};
  room.game.encounter=encounter;
  encounter.drawn=drawGifts(room,amount); encounter.portPending=true;
}
export function choosePalaceAction(room: Room, choice: string, nightAttack = false) {
  const game=room.game;
  const shortage=choice==='diplomacy' && game.palaceChoice==='hospitality' && game.encounter?.name==='Supply Shortage' && !game.encounter.needsValue && !game.encounter.drawPending;
  const parisSack=nightAttack && choice==='sack' && game.palaceChoice==='hospitality' && game.encounter && game.encounter.name!=='Ambush' && !game.encounter.needsValue && !game.encounter.drawPending;
  if(needsThemeDiscard(game) || game.sack?.ambush || game.phase!=='hospitality' || game.encounterStep!=='hosting' || (game.encounter && !parisSack && !shortage) || (game.diplomacy?.roll || game.diplomacy?.automatic || game.diplomacy?.cautionBonus || game.diplomacy?.marriageBonus || game.diplomacy?.alliancePayments?.length || game.diplomacy?.beggedOff || game.sack?.roll) || ![null,'hospitality','diplomacy','sack','stay-outside'].includes(choice)) return false;
  // Choosing the action already chosen changes nothing; refuse it so it is not a move.
  if(choice===game.palaceChoice) return false;
  if(choice==='stay-outside') {
    if(game.palaceChoice || !isAllied(game,game.palaceId) || hasUnplacedDamage(activePlayer(room).cargo)) return false;
    game.phase='end'; return true;
  }
  if((choice==='hospitality' || choice==='diplomacy') && isAllied(game,game.palaceId)) return false;
  if(parisSack && game.encounter?.name==='Gift to the Gods' && (game.encounter.portPending || (!game.encounter.dedicationComplete && dedicationValue(activePlayer(room).cargo)!==null))) return false;
  if(parisSack && game.encounter?.name==="Kothar's Gift" && !game.encounter.kotharsGiftComplete) return false;
  if(parisSack && game.encounter?.name==='Elite Merchant' && !game.encounter.eliteMerchant?.complete) return false;
  if(parisSack && game.encounter?.name==='Harbor Market' && !game.encounter.market?.complete) return false;
  if(choice==='hospitality' && visitedBefore(game)) return false;
  if((choice==='sack' || choice==='diplomacy') && isSacked(game,game.palaceId)) return false;
  if(shortage && game.encounter?.portPending && !departPort(room)) return false;
  game.palaceChoice=choice; game.diplomacy=choice==='diplomacy' ? {roll:null,...(shortage ? {supplyShortage:true} : {})} : null; game.sack=choice==='sack' ? {roll:null, surprise:!!parisSack} : null;
  if(choice==='hospitality') drawHospitality(room);
  return true;
}
export function addPalaceGift(room: Room, palaceId: string) {
  const palace=palaceById(palaceId), deck=room.decks.gifts;
  if (!palace || !deck?.draw.length) return false;
  const gift=deck.draw.pop();
  (room.boardGifts ??= {})[newId()]={...gift, ...normalized(palace), faceUp:!!deck.faceUp,palaceArea:canStorePalaceGift({...gift,faceUp:!!deck.faceUp},palaceBoardGifts(room,palace),palace.rank) ? 'stored' : 'circulating'};
  deck.faceUp=false;
  return true;
}
export function setPalaceStatus(room: Room, palaceId: string, status: string, color: string, enabled: boolean) {
  if (!palaceById(palaceId) || !['allied','sacked','hidden'].includes(status) || !playerColors.includes(color as PlayerColor) || typeof enabled !== 'boolean') return false;
  if (enabled && status==='allied' && (!room.game.players[color] || isSacked(room.game,palaceId))) return false;
  const key=status==='allied' ? 'alliances' : status==='hidden' ? 'hiddenPalaces' : 'sackedPalaces';
  const statuses=room.game[key] ??= {}, colors=statuses[palaceId] ??= [];
  const player=color as PlayerColor;
  if (enabled && colors.length && !colors.includes(player)) return false;
  if (enabled && !colors.includes(player)) colors.push(player);
  if (!enabled) { const index=colors.indexOf(player); if (index!==-1) colors.splice(index,1); }
  if (!colors.length) delete statuses[palaceId];
  if (enabled && status==='sacked' && room.game.alliances) delete room.game.alliances[palaceId];
  return true;
}
const rollDice = (random: (min: number, max: number) => number) => [random(1,7),random(1,7)];
const modifierTotal = (modifiers: {value: number}[]) => modifiers.reduce((sum,modifier)=>sum+modifier.value,0);
export function rollDiplomacy(room: Room, giftIds: string[] = [], random = randomInt, allySelections: TokenSelection[] = []) {
  const game=room.game, palace=palaceById(game.palaceId), diplomacy=game.diplomacy;
  if(game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='diplomacy' || !diplomacy || diplomacy.roll || diplomacy.automatic || diplomacy.beggedOff || game.helenLook || !palace || isSacked(game,palace.id)) return false;
  const cargo=activePlayer(room).cargo, staged=diplomacy.alliancePayments || [];
  const cards=diplomacy.allianceCards || [];
  const normal=giftPaymentValue(room,giftIds,'alliance');
  if (normal === null || !Array.isArray(allySelections) || giftIds.some(id=>!diplomacyGiftWithAlliance(paymentGift(cargo,id),cards))) return false;
  const allIds=[...giftIds,...staged.flatMap(payment=>payment.giftIds)];
  if (!selectedPaymentReferences(cargo,allIds)) return false;
  const entries = giftIds.map(id=>({gift:paymentGift(cargo,id),cards}));
  const allyParts: {rootId:string; partId:string}[]=[];
  const usedAlly=new Set<string>();
  for (const payment of staged) {
    const kind=allianceCard(payment.card);
    if (!kind || kind==='diplomatic-marriage' || !selectedPaymentReferences(cargo,payment.giftIds)) return false;
    const parts=payment.giftIds.map(id=>paymentGift(cargo,id));
    if (parts.some(gift=>!gift || giftComponents(gift).some(part=>!allianceGiftValue(part,kind)))) return false;
    entries.push(...parts.map(gift=>({gift,cards:[payment.card]})));
    const options=allianceAllyPayments(room,game.activePlayer,kind), selected=[];
    for (const ref of payment.selections) {
      const key=JSON.stringify([ref.rootId,ref.partId]), option=options.find(item=>item.rootId===ref.rootId && item.partId===ref.partId);
      if (!option || usedAlly.has(key)) return false;
      usedAlly.add(key); selected.push(option); allyParts.push(ref);
    }
    entries.push(...allianceAllyPaymentGifts(selected,kind).map(gift=>({gift,cards:[payment.card]})));
  }
  const allyOptions=cards.flatMap(card=>allianceAllyPayments(room,game.activePlayer,allianceCard(card)));
  const selectedAllies=[];
  for (const ref of allySelections) {
    const key=JSON.stringify([ref?.rootId,ref?.partId]), option=allyOptions.find(item=>item.rootId===ref?.rootId && item.partId===ref?.partId);
    if (!option || usedAlly.has(key)) return false;
    usedAlly.add(key); selectedAllies.push(option); allyParts.push(ref);
  }
  entries.push(...allianceAllyPaymentGifts(selectedAllies,null).map(gift=>({gift,cards})));
  const total=diplomacyPaymentTotal(entries);
  if (total>0 && total<3) return false;
  if (allIds.length && !payGifts(room,allIds,0,'alliance')) return false;
  for (const rootId of new Set(allyParts.map(ref=>ref.rootId))) {
    const root=room.boardGifts[rootId], ids=new Set(allyParts.filter(ref=>ref.rootId===rootId).map(ref=>ref.partId));
    const parts=giftComponents(root);
    for (const part of parts) if (ids.has(part.id ?? rootId)) discardGift(room,part);
    const kept=remainingGift<BoardGift>(parts.filter(part=>!ids.has(part.id ?? rootId)),{x:root.x,y:root.y,palaceArea:root.palaceArea},rootId);
    if (kept) room.boardGifts[rootId]=kept; else delete room.boardGifts[rootId];
  }
  const held=room.decks.theme.held || [];
  for (const card of diplomacy.allianceCards || []) {
    const index=held.indexOf(card);
    if (index!==-1) room.decks.theme.discard.push(...held.splice(index,1));
  }
  delete diplomacy.allianceCards;
  const bonus=Math.floor(total/3), dice=rollDice(random), difference=Math.abs(dice[0]-dice[1]);
  const modifiers=bonus ? [{label:'Gifts',value:bonus}] : [];
  if (game.season==='autumn') modifiers.push({label:'Seasonal bonus',value:1});
  if (diplomacy.cautionBonus) modifiers.push({label:'A Caution to All',value:diplomacy.cautionBonus});
  if (diplomacy.marriageBonus) modifiers.push({label:'Diplomatic Marriage',value:diplomacy.marriageBonus});
  if (game.activePlayer==='blue') modifiers.push({label:'Talthybius',value:1});
  if (hasExpert(activePlayer(room).cargo,'Chief Herald')) modifiers.push({label:'Chief Herald',value:1});
  const roll={dice,difference,modifiers,total:difference+modifierTotal(modifiers)};
  diplomacy.hadAlliance=isAlliedWith(game,palace.id,game.activePlayer);
  diplomacy.previousAlliance=game.alliances?.[palace.id]?.[0] ?? null;
  diplomacy.roll=roll; diplomacy.spent=total; diplomacy.rank=diplomacy.supplyShortage ? Math.max(0,palace.rank-1) : palace.rank; diplomacy.success=roll.total>diplomacy.rank*2;
  if (diplomacy.success) {
    game.alliances ??= {};
    game.alliances[palace.id]=[game.activePlayer];
  }
  return true;
}
export function finishDiplomacy(room: Room) {
  const game=room.game;
  if (hasUnplacedDamage(activePlayer(room).cargo)) return false;
  if(game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='diplomacy' || !(game.diplomacy?.roll || game.diplomacy?.automatic || game.diplomacy?.beggedOff)) return false;
  const attempt=game.diplomacy;
  if (game.activePlayer==='blue' && attempt.success && !attempt.hadAlliance && !attempt.heroGiftsDrawn) {
    attempt.heroGiftsDrawn=true;
    const amount=Object.values(game.alliances || {}).filter(colors=>colors.includes(game.activePlayer)).length;
    awardGifts(room,'Diplomacy',palaceById(game.palaceId),amount); return true;
  }
  if (game.encounter?.portPending) return false;
  return startAfterHosting(room);
}
// Begging Off cancels the attempt before anything is spent; the attempting hero
// draws gifts equal to the palace rank instead.
export function begOffAlliance(room: Room, color: PlayerColor) {
  const game=room.game, palace=palaceById(game.palaceId), attempt=game.diplomacy;
  if(color===game.activePlayer || game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='diplomacy' || !attempt || attempt.roll || attempt.beggedOff || !palace) return false;
  const hand=game.players[game.activePlayer].themeHand, held=room.decks.theme.held || [];
  for (const card of attempt.allianceCards || []) {
    const index=held.indexOf(card);
    if (index !== -1) hand.push(...held.splice(index,1));
  }
  delete attempt.allianceCards; delete attempt.alliancePayments;
  attempt.beggedOff=color; attempt.rank=palace.rank;
  awardGifts(room,'Begging Off',palace,palace.rank);
  return true;
}
function sackPalace(game: Game, palace: Palace, sack: PalaceAttempt) {
  (game.sackedPalaces ??= {})[palace.id]=sack.previousSacked?.length ? [...sack.previousSacked] : [game.activePlayer];
  if (game.alliances) delete game.alliances[palace.id];
}
export function rollSack(room: Room, random = randomInt, giftIds: string[] = []) {
  const game=room.game, palace=palaceById(game.palaceId), sack=game.sack;
  if(game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='sack' || !sack || sack.roll || game.encounter?.portPending || !palace || (isSacked(game,palace.id) && !sack.ambush)) return false;
  if (giftIds.length) return false;
  const cargo=activePlayer(room).cargo;
  const soldiers=cargo.filter(g=>g.slot).flatMap(giftComponents).filter(isPalaceSoldier).length;
  const defenders=sack.surprise ? 0 : palaceBoardGifts(room,palace).flatMap(giftComponents).filter(isPalaceSoldier).length;
  const dice=rollDice(random), difference=Math.abs(dice[0]-dice[1]);
  const modifiers=soldiers ? [{label:'Sea Peoples aboard',value:soldiers}] : [];
  if (game.season==='winter') modifiers.push({label:'Seasonal bonus',value:1});
  if (hasMasterArcher(cargo)) modifiers.push({label:'Master Archer',value:1});
  if (sack.ambush) modifiers.push({label:'Ambush',value:-1});
  // Switching Sides turns defenders into attackers for this roll only.
  const switched=Math.min(sack.switchingSides?.switched || 0, defenders);
  if (switched) modifiers.push({label:'Switching Sides',value:switched});
  // Palace defenders lower the attacker's roll rather than raising the printed difficulty.
  if (defenders-switched) modifiers.push({label:'Defending Sea Peoples',value:-(defenders-switched)});
  const total=difference+modifierTotal(modifiers);
  sack.removedAlliance=[...(game.alliances?.[palace.id] || [])];
  sack.previousSacked=[...(game.sackedPalaces?.[palace.id] || [])];
  sack.roll={dice,difference,modifiers,total}; sack.rank=palace.rank; sack.target=(sack.surprise ? palace.rank : 2*palace.rank); sack.defenders=defenders;
  sack.success=total>sack.target;
  if (sack.success) sackPalace(game,palace,sack);
  else setSackDamage(room,sack,Math.max(0,sack.target-total));
  return true;
}
function setSackDamage(room: Room, sack: PalaceAttempt, count: number) {
  const player=activePlayer(room), ids=new Set(sack.damageIds || []);
  player.cargo=player.cargo.filter(g=>!ids.has(g.id));
  sack.damageIds=[];
  // Damage waits off the ship until the player chooses to load it, so dice cards can still change the roll.
  for(let i=0;i<count;i++) { const damageId=newId(); sack.damageIds.push(damageId); if (sack.loading) player.cargo.push(damageToken(damageId)); }
}
export function updatePalaceDice(room: Room, makeDice: (dice: number[]) => number[]) {
  const game=room.game, palace=palaceById(game.palaceId);
  const action=game.palaceChoice==='diplomacy' ? game.diplomacy : game.palaceChoice==='sack' ? game.sack : null;
  if(game.phase!=='hospitality' || game.encounterStep!=='hosting' || !palace || !action?.roll || action.loading || action.heroGiftsDrawn || action.giftsDrawn) return false;
  // Older saved attempts do not record which side effects they created.
  if(game.palaceChoice==='sack' && !action.success && !Array.isArray(action.damageIds)) return false;
  if(game.palaceChoice==='diplomacy' && action.hadAlliance===undefined) return false;
  const dice=makeDice([...action.roll.dice]);
  const difference=Math.abs(dice[0]-dice[1]), total=difference+modifierTotal(action.roll.modifiers);
  const target=game.palaceChoice==='sack' ? (action.target ?? palace.rank) : (action.rank ?? palace.rank)*2;
  const success=total>target;
  if(game.palaceChoice==='diplomacy' && success!==action.success) {
    if(success) (game.alliances ??= {})[palace.id]=[game.activePlayer];
    else if(action.previousAlliance) (game.alliances ??= {})[palace.id]=[action.previousAlliance as PlayerColor];
    else if(!action.hadAlliance && game.alliances) delete game.alliances[palace.id];
  } else if(game.palaceChoice==='sack') {
    if (success) {
      setSackDamage(room,action,0);
      sackPalace(game,palace,action);
    } else {
      if (action.success) {
        if(action.previousSacked?.length) (game.sackedPalaces ??= {})[palace.id]=[...action.previousSacked] as PlayerColor[];
        else if(game.sackedPalaces?.[palace.id]?.includes(game.activePlayer)) delete game.sackedPalaces[palace.id];
        if (action.removedAlliance?.length) (game.alliances ??= {})[palace.id]=[...action.removedAlliance] as PlayerColor[];
      }
      setSackDamage(room,action,Math.max(0,target-total));
    }
  }
  action.roll={...action.roll,dice,difference,total}; action.success=success; return true;
}
export function adjustPalaceDie(room: Room, index: number) {
  if (![0,1].includes(index)) return false;
  return updatePalaceDice(room, dice => { dice[index]=dice[index]%6+1; return dice; });
}
export function rerollPalaceDice(room: Room, random = randomInt) {
  return updatePalaceDice(room, () => rollDice(random));
}
export function drawSackGifts(room: Room) {
  const game=room.game, sack=game.sack, palace=palaceById(game.palaceId);
  if (game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='sack' || !sack?.roll || !sack.success || sack.giftsDrawn || !palace || game.encounter?.portPending) return false;
  awardGifts(room,'Sack palace',palace,palace.rank*3); sack.giftsDrawn=true;
  return true;
}
export function loadSackDamage(room: Room) {
  const game=room.game, sack=game.sack;
  if(game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='sack' || !sack?.roll || sack.success || sack.loading) return false;
  sack.loading=true;
  const cargo=activePlayer(room).cargo, aboard=new Set(cargo.map(g=>g.id));
  for (const id of sack.damageIds || []) if (!aboard.has(id)) cargo.push(damageToken(id));
  return true;
}
// Return discarded gifts to their deck; damage tokens are not gifts.
export function clearCargo(room: Room, all = false) {
  const player=room.game.players[room.game.activePlayer || 'blue'], kept: Gift[]=[];
  for (const gift of player.cargo) {
    if (!all && gift.slot) kept.push(gift);
    else if (gift.kind !== 'damage') discardGift(room, gift);
  }
  player.cargo=kept;
}
/** Return unplaceable Rats when the current loading step ends. */
export function returnUnstowedRats(room: Room) {
  const cargo=activePlayer(room).cargo, marketIds=pendingMarketIds(room.game.encounter);
  for (const rats of cargo.filter(gift=>isRats(gift) && !gift.slot && !marketIds.includes(gift.id))) {
    cargo.splice(cargo.indexOf(rats),1);
    discardGift(room,rats);
  }
}
// After a successful sack, Sea Peoples may be left behind to garrison the palace, and taken back aboard before moving on.
function garrisonSack(room: Room) {
  const game=room.game, sack=game.sack, palace=palaceById(game.palaceId);
  if (game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='sack' || !sack?.roll || !sack.success || !sack.giftsDrawn || game.encounter?.portPending || !palace) return null;
  return {sack, palace};
}
export function leaveSackSeaPeoples(room: Room, giftId: string) {
  const context=garrisonSack(room), cargo=activePlayer(room).cargo, gift=cargo.find(g=>g.id===giftId);
  if (!context || !gift || !giftComponents(gift).every(isPalaceSoldier)) return false;
  const {sack, palace}=context, {slot,...left}=gift;
  cargo.splice(cargo.indexOf(gift),1);
  (room.boardGifts ??= {})[giftId]={...left,...normalized(palace),slot:null,palaceArea:canStorePalaceGift(gift,palaceBoardGifts(room,palace),palace.rank) ? 'stored' : 'circulating'};
  (sack.garrisonIds ??= []).push(giftId);
  return true;
}
export function reclaimSackSeaPeoples(room: Room, giftId: string) {
  const context=garrisonSack(room), cargo=activePlayer(room).cargo, boardGift=room.boardGifts?.[giftId];
  if (!context || !boardGift || !context.sack.garrisonIds?.includes(giftId) || !atPalace(boardGift,context.palace)) return false;
  const {x,y,palaceArea,...gift}=boardGift;
  const slot=giftSlots.find(slot=>!cargo.some(other=>other.slot===slot.id) && canPlaceCargo(cargo,{...gift,id:giftId},slot.id));
  if (!slot) return false;
  cargo.push({...gift,id:giftId,slot:slot.id});
  delete room.boardGifts[giftId];
  context.sack.garrisonIds=context.sack.garrisonIds.filter(id=>id!==giftId);
  return true;
}
export function finishSack(room: Room) {
  const game=room.game, sack=game.sack, player=activePlayer(room);
  if (hasUnplacedDamage(player.cargo)) return false;
  if(game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='sack' || !sack?.roll || (!sack.success && wrecksShip(game,player.cargo)) || (sack.success && (!sack.giftsDrawn || game.encounter?.portPending)) || (!sack.success && (!sack.loading || unstowedRats(player.cargo) || hasUnplacedDamage(player.cargo)))) return false;
  if (sack.loading) {
    sack.loading=false;
    returnUnstowedRats(room);
  }
  return startAfterHosting(room);
}
/** Printed gift counts: a number, `rank`, `rank + n` or `rank × n`; `X` and other text need a value. */
function hospitalityAmount(expr: string, rank: number) {
  if (/^\d+(?:\.0+)?$/.test(expr)) return Number(expr);
  if (/^rank$/i.test(expr)) return rank;
  if (/^rank\s*\+\s*\d+$/i.test(expr)) return rank+Number(expr.match(/\d+/)[0]);
  if (/^rank\s*[x×*]\s*\d+$/i.test(expr)) return rank*Number(expr.match(/\d+/)[0]);
  return null;
}
export function drawHospitality(room: Room, random = randomInt, adminOverride = false) {
  const game=room.game; if(game.phase!=='hospitality'||game.palaceChoice!=='hospitality'||game.encounter||(!adminOverride && (isAllied(game,game.palaceId) || visitedBefore(game)))) return false;
  syncExpertHospitality(room);
  const palace=palaceById(game.palaceId), deck=room.decks.hospitality;
  if(!palace || !deck.draw.length && !deck.discard.length) return false;
  const path=take(room, deck), card=hospitality[path]; if(!card) { if(path) deck.draw.push(path); return false; }
  if (card.name==='Pirate Ally') { (game.players[game.activePlayer].pirateAllies ??= []).push(path); (deck.held ??= []).push(path); }
  else deck.discard.push(path);
  const expr=card.gifts.trim(), rank=palace.rank;
  let amount=hospitalityAmount(expr,rank);
  if (card.name==='Elite Merchant') amount=12;
  if (card.name==='Nepenthe') amount+=2;
  const contestRoll=card.name === 'Contest' ? rollDice(random) : null;
  if (contestRoll) amount=contestRoll[0]+contestRoll[1]+rank;
  game.encounter={path,...card,palace:palace.name,rank,requested:amount,drawn:null,drawPending:amount!==null && card.name!=='Ambush',needsValue:expr==='X' && !contestRoll,manual:amount===null && expr!=='X',...(contestRoll ? {contestRoll} : {})};
  const player=activePlayer(room);
  if (card.name === 'Hostage') { game.encounter.manual=false; game.encounter.hostageStage='choice'; }
  if (card.name === 'Waylaid') {
    game.encounter.manual=false; game.encounter.drawPending=true; game.encounter.waylaidStage='roll';
    if (!game.palacePreviouslyVisited) player.visitedPalaces=(player.visitedPalaces || []).filter(id=>id!==palace.id);
  }
  if (card.name === 'Wrath of Baal') {
    // Inland palaces belong to the sea nearest their region's coast.
    const sea=palaceGeography[palace.id]?.seas[0] || ({nerabos:'issikon-pelagos',thebes:'aigyption-pelagos'} as Record<string,string>)[palace.id];
    const site=stormSites.find(site=>seaAt(normalized(site))===sea);
    if (site) room.storm=normalized(site);
    game.stormReversed=!game.stormReversed;
  }
  if (card.name === 'Old Windbag' || card.name === 'Nepenthe') player.nextVoyageDelays=(player.nextVoyageDelays || 0)+2;
  if (card.name === 'New Ship') player.cargo=player.cargo.filter(gift=>gift.kind!=='damage');
  const themeDraws=card.name === 'Wise Elder' ? 3 : ['Old Windbag','Favorable Omen'].includes(card.name) ? 2 : 0;
  if (themeDraws) {
    for (let i=0; i<themeDraws; i++) { const found=take(room,room.decks.theme); if (found) player.themeHand.push(found); }
    checkThemeHandLimit(player);
  }
  return true;
}
export function rollWarriorPoet(room: Room, random = randomInt) {
  const game=room.game, encounter=game.encounter;
  if (game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || encounter?.name!=='Warrior Poet' || !encounter.needsValue || encounter.warriorPoetRoll) return false;
  const dice=rollDice(random), damage=loadedDamage(activePlayer(room).cargo).length;
  const base=Math.abs(dice[0]-dice[1]), modifiers=[{label:'Ship damage',value:damage}];
  encounter.warriorPoetRoll={dice,difference:base,modifiers,total:base+damage};
  encounter.requested=encounter.warriorPoetRoll.total; encounter.needsValue=false; encounter.drawPending=true;
  return true;
}
/** Waylaid resolves as an Intercept: the two-die differential plus Palace Rank, less Sea Peoples aboard and the Master Archer. */
export function rollWaylaid(room: Room, random = randomInt) {
  const game=room.game, e=game.encounter;
  if (game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || e?.name!=='Waylaid' || e.portPending || e.waylaidStage!=='roll') return false;
  const dice=rollDice(random), soldiers=activePlayer(room).cargo.filter(gift=>gift.slot).flatMap(giftComponents).filter(isPalaceSoldier).length;
  const difference=Math.abs(dice[0]-dice[1]), modifiers=[{label:'Palace Rank',value:e.rank}];
  if (soldiers) modifiers.push({label:'Sea Peoples',value:-soldiers});
  if (hasMasterArcher(activePlayer(room).cargo)) modifiers.push({label:'Master Archer',value:-1});
  e.waylaidRoll={dice,difference,modifiers,total:Math.max(0,difference+modifierTotal(modifiers))};
  e.requested=e.waylaidRoll.total; e.waylaidStage='result'; return true;
}
/** Take the Waylaid damage and its Theme Card; the palace is left unvisited once the damage is loaded. */
export function applyWaylaidDamage(room: Room) {
  const game=room.game, e=game.encounter, player=activePlayer(room);
  if (game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || e?.name!=='Waylaid' || e.waylaidStage!=='result' || game.diceResponse || game.zeusResponse) return false;
  e.damageIds=[];
  for (let i=0;i<e.waylaidRoll.total;i++) { const id=newId(); e.damageIds.push(id); player.cargo.push(damageToken(id)); }
  const theme=room.decks.theme && take(room,room.decks.theme); if (theme) player.themeHand.push(theme);
  checkThemeHandLimit(player);
  e.waylaidStage='complete'; e.portPending=e.waylaidRoll.total>0;
  if (!e.portPending) game.phase='end';
  return true;
}
export function chooseHostage(room: Room, choice: string, random = randomInt) {
  const game=room.game, e=game.encounter, cargo=activePlayer(room).cargo;
  if (game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || e?.name!=='Hostage' || e.drawPending || e.portPending) return false;
  if (choice==='cancel' && e.hostageStage==='payment') { e.hostageStage='choice'; return true; }
  if (e.hostageStage!=='choice') return false;
  if (choice==='gifts' && waylaidGiftSelections(cargo).length>=e.rank) { e.hostageStage='payment'; return true; }
  if (choice!=='damage') return false;
  const dice=rollDice(random), difference=Math.abs(dice[0]-dice[1]);
  e.hostageRoll={dice,difference,modifiers:[],total:difference}; e.hostageStage='result'; return true;
}
export function payHostage(room: Room, giftIds: string[]) {
  const game=room.game, e=game.encounter, cargo=activePlayer(room).cargo;
  if (game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || e?.name!=='Hostage' || e.hostageStage!=='payment') return false;
  const refs=selectedPaymentReferences(cargo,giftIds,true);
  if (!refs || refs.length!==e.rank || refs.some(([root,id])=>!waylaidEligibleGift(giftComponents(cargo.find(g=>g.id===root)).find(part=>part.id===id))) || !payGifts(room,giftIds,0,'waylaid')) return false;
  e.hostageStage='complete'; return true;
}
export function applyHostageDamage(room: Room) {
  const game=room.game, e=game.encounter;
  if (game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || e?.name!=='Hostage' || e.hostageStage!=='result' || game.diceResponse || game.zeusResponse) return false;
  e.damageIds=[];
  for (let i=0;i<e.hostageRoll.total;i++) { const id=newId(); e.damageIds.push(id); activePlayer(room).cargo.push(damageToken(id)); }
  e.hostageStage='complete'; e.portPending=e.hostageRoll.total>0; return true;
}
// The breakdown is kept on the encounter so the staging area can explain the draw.
export function drawHospitalityGifts(room: Room) {
  const e=room.game.encounter;
  if(room.game.phase!=='hospitality'||!e?.drawPending) return false;
  // Hostile encounters give no gifts, not even the summer gift.
  if (e.name==='Waylaid' || e.name==='Hostage') return false;
  if (e.name==='Elite Merchant') {
    if (room.game.season==='summer') { e.drawnGiftIds=[]; drawGifts(room,1); e.portPending=true; }
    const drawn: Gift[]=[]; drawCargo(room,drawn,12,[]);
    const offers: Gift[]=[];
    for (const gift of drawn) {
      const weights=gift.weights || catalogGift(gift)?.weights;
      if (weights?.front==='light' || weights?.back==='light') {
        gift.weights=weights; gift.faceUp=weights.front==='light'; offers.push(gift);
      } else discardGift(room,gift);
    }
    e.drawn=drawn.length; e.drawPending=false; e.eliteMerchant={offers};
    return true;
  }
  if (e.name==='Harbor Market') {
    // The Rank gifts are the merchant's wares, offered as drawn for one exchange.
    if (room.game.season==='summer') { e.drawnGiftIds=[]; drawGifts(room,1); e.portPending=true; }
    const offers: Gift[]=[]; drawCargo(room,offers,e.rank,[]);
    e.drawn=offers.length; e.drawPending=false; e.eliteMerchant={offers,single:true};
    return true;
  }
  if (e.name==='New Ship') takeMasterShipwork(room);
  const search=hospitalityThemeSearches[e.name];
  if (search) {
    const theme=room.decks.theme, player=activePlayer(room);
    const index=theme.draw.findIndex(card=>search.test(card));
    const found=index<0 ? take(room,theme) : theme.draw.splice(index,1)[0];
    if (found) { player.themeHand.push(found); checkThemeHandLimit(player); }
  }
  e.giftBreakdown=hospitalityGiftBreakdown(room.game,e); e.drawnGiftIds=[]; e.drawn=drawGifts(room,giftBreakdownTotal(e.giftBreakdown)); e.drawPending=false; e.portPending=true; return true;
}
/** New Ship takes Master Shipwork from the Theme Deck, or else from another player's hand or ship. */
function takeMasterShipwork(room: Room) {
  const game=room.game, player=activePlayer(room), deck=room.decks.theme;
  if (player.masterShipwork || player.themeHand.some(card=>isThemeCard(card,'master-shipwork'))) return;
  const index=deck?.draw.findIndex(card=>isThemeCard(card,'master-shipwork')) ?? -1;
  let found=index<0 ? null : deck.draw.splice(index,1)[0];
  for (const color of turnOrder(game)) {
    const other=game.players[color];
    if (found || color===game.activePlayer || !other) continue;
    const held=other.themeHand.findIndex(card=>isThemeCard(card,'master-shipwork'));
    if (held>=0) found=other.themeHand.splice(held,1)[0];
    else if (other.masterShipwork) { found=other.masterShipwork; delete other.masterShipwork; }
  }
  if (found) { player.themeHand.push(found); checkThemeHandLimit(player); }
}
export function departPort(room: Room) {
  const e=room.game.encounter;
  const cargo=activePlayer(room).cargo;
  const pendingMarket=e?.market && !e.market.complete;
  if(room.game.phase!=='hospitality'||!e?.portPending || ((e.name==='Hostage' || e.name==='Waylaid') && wrecksShip(room.game,cargo)) || hasUnplacedDamage(cargo) || unstowedRats(pendingMarket ? cargo.filter(g=>!e.market.giftIds.includes(g.id)) : cargo) || (pendingMarket && marketCount(cargo)<(e.market.initialCount ?? e.market.giftIds.length))) return false;
  if (!pendingMarket) returnUnstowedRats(room);
  if (pendingMarket) { clearCargo(room); activePlayer(room).cargo.push(...(e.market.savedStaging || [])); delete e.market.savedStaging; }
  e.portPending=false;
  if (e.market) e.market.complete=true;
  return true;
}
/** Finish loading and advance the encounter when no further choice is required. */
export function finishLoadingGifts(room: Room) {
  if (!departPort(room)) return false;
  const game=room.game;
  if (game.palaceChoice==='hospitality') finishHospitality(room);
  else if (game.palaceChoice==='diplomacy') finishDiplomacy(room);
  else if (game.palaceChoice==='sack' && game.sack?.giftsDrawn) finishSack(room);
  return true;
}
export function resolveVariable(room: Room, value: number) {
  const e=room.game.encounter; if(room.game.phase!=='hospitality'||!e?.needsValue||e.name==='Warrior Poet'||!Number.isInteger(value)||value<0||value>200) return false;
  e.requested=value; e.giftBreakdown=hospitalityGiftBreakdown(room.game,e); e.drawnGiftIds=[]; e.drawn=drawGifts(room,giftBreakdownTotal(e.giftBreakdown)); e.needsValue=false; e.portPending=true; return true;
}
function palaceToken(game: Game, palaceId: string) { return game.helens.find(token=>token.palaceId===palaceId && !token.owner); }
function shipToken(game: Game) { return game.helens.find(token=>token.owner===(game.activePlayer || playerShip)); }
function putAtPalace(token: HelenToken, palace: Palace) { token.palaceId=palace.id; delete token.faceUp; delete token.owner; Object.assign(token,normalized(palace)); }
function putOnShip(token: HelenToken, game: Game, faceUp = false) { token.faceUp=faceUp; token.owner=game.activePlayer; token.palaceId=null; delete token.x; delete token.y; }
export function nearestHelen(game: Game, current: Palace) {
  return game.helens.filter(token=>token.palaceId && token.palaceId!==current.id && !token.owner)
    .map(token=>({token,palace:palaceById(token.palaceId)})).filter(item=>item.palace)
    .sort((a,b)=>((a.palace.x-current.x)**2+(a.palace.y-current.y)**2)-((b.palace.x-current.x)**2+(b.palace.y-current.y)**2) || a.palace.id.localeCompare(b.palace.id))[0];
}
function helenOptions(room: Room): HelenOptions {
  const game=room.game, current=palaceToken(game,game.palaceId), aboard=shipToken(game);
  const palace=palaceById(game.palaceId);
  // Sacking a palace destroys its oracle, so the hero skips the Oracle step there.
  const hasOracle=!!palace && !isSacked(game,palace.id) && sites.layers.oracle.some(site=>site.x===palace.x && site.y===palace.y);
  return {hasOracle, canCompare:game.helenMode==='compare' && !!current && !!aboard, canSwap:game.helenMode==='compare' && !!(current || aboard), canLook:game.helenMode==='look' && !current && !aboard,
    palaces:game.helens.filter(t=>t.palaceId && !t.owner).map(t=>({id:t.palaceId,name:palaceById(t.palaceId)?.name})).filter(p=>p.name)};
}
export function setDivineOption(room: Room, option: 'helens' | 'trade', disabled: boolean) {
  const game=room.game;
  if (option==='trade') {
    room.disableTrade=disabled;
    if (disabled && game.phase==='upkeep') while (game.phase==='upkeep') finishUpkeep(room);
  } else {
    if (!!room.disableHelens===disabled) return;
    room.disableHelens=disabled;
    if (disabled) {
      room.disabledHelenTokens=game.helens; game.helens=[];
      const source=game.helenLook?.source; game.helenLook=null;
      if (game.phase==='hospitality' && game.encounterStep==='helen') { game.phase='end'; delete game.helenPending; nextTurn(room); }
      else if (source==='hospitality-rumors' || source==='hospitality-omen' || source==='useful-contact') startAfterHosting(room);
      else if (source==='oracle') game.phase='end';
    } else {
      game.helens=room.disabledHelenTokens || []; delete room.disabledHelenTokens;
    }
  }
}
function startAfterHosting(room: Room) {
  const game=room.game, player=activePlayer(room);
  if (hasUnplacedDamage(player.cargo)) return false;
  if (game.palaceId && !(player.visitedPalaces ??= []).includes(game.palaceId)) player.visitedPalaces.push(game.palaceId);
  game.helenPending=!room.disableHelens;
  if (helenOptions(room).hasOracle) { game.encounterStep='oracle'; return true; }
  game.phase='end';
  return continueAfterEncounter(room);
}
export function startHelen(room: Room, successfulSack = false) {
  const game=room.game;
  const player=activePlayer(room);
  game.phase='hospitality'; delete game.helenPending;
  if (game.palaceId && !(player.visitedPalaces ??= []).includes(game.palaceId)) player.visitedPalaces.push(game.palaceId);
  if (room.disableHelens) {
    game.helenSourcePalaceId=null;
    if (helenOptions(room).hasOracle) game.encounterStep='oracle'; else game.phase='end';
    return true;
  }
  game.encounterStep='helen';
  game.helenSourcePalaceId=null; game.helenRedeemed=false;
  const palace=palaceById(game.palaceId), current=palaceToken(game,game.palaceId), aboard=shipToken(game);
  game.helenCase=aboard ? (current ? 'both' : 'ship') : (current ? 'palace' : 'neither');
  game.helenMode=current && aboard ? 'compare' : !current && !aboard ? 'look' : 'transfer';
  if (!palace) { game.helenResult='Palace not found.'; return true; }
  if (successfulSack) {
    if (current && aboard) game.helenResult='You may compare the two Helens and choose whether to swap.';
    else if (current) { game.helenMode='transfer'; game.helenSourcePalaceId=palace.id; putOnShip(current,game); game.helenResult=`You took the Helen from ${palace.name}.`; }
    else { game.helenMode='none'; game.helenResult=aboard ? 'You keep the Helen on your ship.' : 'Neither your ship nor the palace has a Helen.'; }
    return true;
  }
  if (!!current !== !!aboard) {
    const nearest=nearestHelen(game,palace);
    if (!nearest) game.helenResult='No other palace has a Helen to exchange.';
    else { game.helenSourcePalaceId=nearest.palace.id; if (aboard) putAtPalace(aboard,palace); putOnShip(nearest.token, game); game.helenResult=`A Helen was brought aboard from ${nearest.palace.name}.` + (aboard ? ' Your previous Helen remains at this palace.' : ''); }
  } else { game.helenResult=current ? 'You may compare the two Helens and choose whether to swap.' : 'You may look at a Helen at any palace.'; if (!current) startHelenLook(room, 'helen'); }
  return true;
}
export function finishHospitality(room: Room) {
  const game=room.game, e=game.encounter;
  if (hasUnplacedDamage(activePlayer(room).cargo)) return false;
  if (e?.name==='Waylaid' && e.waylaidStage==='complete' && !e.portPending && game.phase==='hospitality' && !needsThemeDiscard(game)) { game.phase='end'; return true; }
  if(needsThemeDiscard(game)||game.helenLook||game.phase!=='hospitality'||game.encounterStep!=='hosting'||game.palaceChoice!=='hospitality'||!e||e.name==='Waylaid'||(e.name==='Hostage' && e.hostageStage!=='complete')||e.needsValue||e.drawPending||e.portPending || (['Elite Merchant','Harbor Market'].includes(e.name) && !e.eliteMerchant?.complete && !e.market?.complete) || (e.name==='Gift to the Gods' && !e.dedicationComplete && dedicationValue(activePlayer(room).cargo)!==null)) return false;
  if (e.name==="Kothar's Gift" && !e.kotharsGiftComplete) return false;
  if (e.name==='Useful Contact' && !e.usefulContactChoice) return false;
  if (e.name==='Ambush') { game.palaceChoice='sack'; game.sack={roll:null,ambush:true}; return true; }
  if (e.name==='Favorable Omen' && startHelenLook(room,'hospitality-omen')) {
    game.helenLook.card=e.path; return true;
  }
  const regions=rumorsRegions(e.path);
  if (regions && !game.helenLook) {
    const probe: HelenLook={source:'hospitality-rumors',tokenId:null,viewed:[],regions};
    const count=new Set(game.helens.filter(token=>canLookRumorsHelen(probe,token,game.helens)).map(token=>rumorsRegion(token.palaceId))).size;
    if (count && startHelenLook(room,'hospitality-rumors',count)) { Object.assign(game.helenLook,{regions,card:e.path}); return true; }
  }
  return startAfterHosting(room);
}
// Resolve the discard-pile search only after hospitality gifts are loaded.
/** Exchange merchant offers for selected ship gifts with at least the same total Fame; Harbor Market allows one exchange. */
export function exchangeEliteMerchant(room: Room, offerIds: string[], giftIds: string[]) {
  const game=room.game, e=game.encounter, market=e?.eliteMerchant, cargo=activePlayer(room).cargo;
  if (needsThemeDiscard(game) || game.helenLook || game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || !['Elite Merchant','Harbor Market'].includes(e?.name) || !market || market.complete || !Array.isArray(offerIds) || !offerIds.length || new Set(offerIds).size!==offerIds.length || !Array.isArray(giftIds) || !giftIds.length) return false;
  const offers=offerIds.map(id=>market.offers.find(gift=>gift.id===id));
  if (offers.some(gift=>!gift || (!market.single && giftWeight(gift)!=='light'))) return false;
  const payment=giftIds.map(id=>paymentGift(cargo,id));
  if (payment.some(gift=>!gift || gift.kind==='expert' || gift.kind==='damage') || !selectedPaymentReferences(cargo,giftIds)) return false;
  const cost=offers.reduce((sum,gift)=>sum+giftFame(gift),0);
  if (!payGifts(room,giftIds,cost,'fame')) return false;
  const hadCat=catAboard(cargo);
  for (const offer of offers) { market.offers.splice(market.offers.indexOf(offer),1); if (market.single) delete offer.slot; else offer.slot='gift-1'; cargo.push(offer); }
  if (market.single) { e.drawnGiftIds=offers.map(gift=>gift.id); e.portPending=true; finishEliteMerchant(room); }
  catchRats(room,cargo,hadCat); return true;
}
export function finishEliteMerchant(room: Room) {
  const game=room.game, e=game.encounter, market=e?.eliteMerchant;
  if (needsThemeDiscard(game) || game.helenLook || game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || !['Elite Merchant','Harbor Market'].includes(e?.name) || !market || market.complete) return false;
  for (const offer of market.offers) discardGift(room,offer);
  market.offers=[]; market.complete=true; return true;
}
export function chooseKotharsGift(room: Room, choice: string) {
  const game=room.game, e=game.encounter, deck=room.decks.theme;
  if (needsThemeDiscard(game) || game.helenLook || game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || e?.name!=="Kothar's Gift" || e.needsValue || e.drawPending || e.portPending || e.kotharsGiftComplete || !deck) return false;
  const candidates=deck.discard.filter(card=>isThemeCard(card,'kothar') || isThemeCard(card,'kinyras'));
  if (candidates.length ? !candidates.includes(choice) : choice!=='draw') return false;
  const card=candidates.length ? deck.discard.splice(deck.discard.indexOf(choice),1)[0] : take(room,deck);
  if (card) activePlayer(room).themeHand.push(card);
  checkThemeHandLimit(activePlayer(room)); e.kotharsGiftComplete=true; return true;
}
export function useAsaminthos(room: Room) {
  const game=room.game, e=game.encounter, hand=activePlayer(room).themeHand;
  if (needsThemeDiscard(game) || game.helenLook || game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || e?.name!=='Asaminthos' || e.needsValue || e.drawPending || e.portPending || e.asaminthosComplete || isAllied(game,game.palaceId) || !room.decks.theme) return false;
  const index=hand.findIndex(card=>isThemeCard(card,'divine-patroness'));
  if (index<0) return false;
  room.decks.theme.discard.push(...hand.splice(index,1));
  if (game.sackedPalaces) delete game.sackedPalaces[game.palaceId];
  (game.alliances ??= {})[game.palaceId]=[game.activePlayer]; e.asaminthosComplete=true;
  if (game.activePlayer==='blue') {
    e.drawnGiftIds=[]; drawCargo(room,activePlayer(room).cargo,Object.values(game.alliances).filter(colors=>colors.includes('blue')).length,e.drawnGiftIds);
    e.portPending=true;
  }
  return true;
}
export function chooseUsefulContact(room: Room, choice: string) {
  const game=room.game, e=game.encounter;
  if (needsThemeDiscard(game) || game.helenLook || game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || e?.name!=='Useful Contact' || e.needsValue || e.drawPending || e.portPending || e.usefulContactChoice || !['themes','helens'].includes(choice)) return false;
  e.usefulContactChoice=choice;
  if (choice==='themes') {
    const player=activePlayer(room);
    for (let i=0; i<2; i++) { const card=take(room,room.decks.theme); if (card) player.themeHand.push(card); }
    checkThemeHandLimit(player);
  } else if (startHelenLook(room,'useful-contact',2)) {
    game.helenLook.card=e.path;
  }
  return true;
}
export function dedicateGift(room: Room, giftIds: string[]) {
  const game=room.game, e=game.encounter, cargo=activePlayer(room).cargo;
  if (game.phase!=='hospitality' || game.encounterStep!=='hosting' || game.palaceChoice!=='hospitality' || e?.name!=='Gift to the Gods' || e.drawPending || e.needsValue || e.portPending || e.dedicationComplete || !validDedication(cargo,giftIds)) return false;
  if (!payGifts(room,giftIds,0,'fame')) return false;
  e.dedicationComplete=true;
  return true;
}
// Admin navigation starts a fresh voyage without advancing upkeep or player order.
function restartVoyage(room: Room) {
  const game=room.game;
  game.stormEncounter=null;
  if (game.roundPhase) { game.roundPhase='voyage'; resetVoyageSelection(game); }
  startVoyage(room);
  return true;
}
export function adminCycleSeason(room: Room) {
  const game=room.game;
  game.turn=(game.turn-1+3)%12+1;
  clearSeasonTrails(room);
  return restartVoyage(room);
}
export function adminCyclePlayer(room: Room) {
  const game=room.game;
  const order=turnOrder(game).filter(color=>game.players[color]);
  if (order.length<2) return false;
  flushVoyageHand(room);
  game.activePlayer=order[(order.indexOf(game.activePlayer)+1)%order.length];
  return restartVoyage(room);
}

const clearRepair = (game: Game) => { delete game.repairComplete; delete game.repairDelayPending; delete game.repairDamageRemoved; delete game.repairHealerUsed; delete game.repairCredit; };
export function adminSetPhase(room: Room, phase: string, step?: string) {
  if (!['upkeep','voyage','hospitality','end'].includes(phase)) return false;
  if (phase!=='end') clearRepair(room.game);
  if (phase==='hospitality' && step != null && !['hosting','helen','oracle'].includes(step)) return false;
  const game=room.game;
  if (phase!=='hospitality') { game.helenLook=null; game.oracleChoice=null; }
  if (game.encounter?.portPending) game.encounter.portPending=false;
  if (phase==='voyage') {
    if (game.phase !== 'voyage') { if (game.roundPhase) { game.roundPhase='voyage'; resetVoyageSelection(game); } startVoyage(room); return true; }
    if (!room.voyages[room.game.activePlayer]) selectFirstVoyage(room); return true;
  }
  if (phase==='upkeep') { if (game.phase!=='upkeep') startTurnAfterHelen(room,true); return true; }
  game.upkeep=null;
  if (game.phase === 'voyage') flushVoyageHand(room);
  if (phase==='hospitality') {
    const palace=nearestTo(palaces,pixels(room.pieces[room.game.activePlayer])) ?? palaces[0];
    if (game.phase==='hospitality' && game.palaceId===palace.id && game.encounterStep===(step || 'hosting')) return true;
    if (game.phase!=='hospitality' || game.palaceId!==palace.id) {
      game.palaceId=palace.id; game.encounter=null; game.palaceChoice=null; game.helenLooked=null; game.helenResult=null;
    }
    game.phase='hospitality';
    game.helenLook=null; game.oracleChoice=null;
    if (step==='helen') { game.helenLooked=null; return startHelen(room); }
    game.encounterStep=step || 'hosting'; return true;
  }
  game.phase=phase; return true;
}

export function revealHelens(room: Room, palaceId: string, side?: string): HelenReveal | null {
  const game=room.game; if(game.phase!=='hospitality'||game.encounterStep!=='helen') return null;
  const options=helenOptions(room);
  if(game.helenMode==='compare' && palaceId===game.palaceId) {
    if (side === 'ship' || side === 'palace') { const token=side==='ship' ? shipToken(game) : palaceToken(game,palaceId); return token ? {tokenId:token.id,identity:token.identity} : null; }
    if (!options.canCompare) return null;
    if (side !== undefined) return null;
    return {palace:palaceToken(game,palaceId).identity,ship:shipToken(game).identity};
  }
  if(options.canLook && typeof palaceId==='string') { const token=palaceToken(game,palaceId), reveal=token && lookAtHelen(room,token.id); if(reveal) { game.helenLooked=palaceId; return {palace:reveal.identity,name:palaceById(palaceId)?.name}; } }
  return null;
}
export function redeemPhantom(room: Room, tokenId: string) {
  const game=room.game;
  if (game.phase!=='hospitality' || game.encounterStep!=='helen' || game.helenMode!=='compare' || game.helenLook || game.helenRedeemed || typeof tokenId!=='string') return false;
  let token=game.helens.find(t=>t.id===tokenId && t.identity==='illusion' && (t.owner===game.activePlayer || (!t.owner && t.palaceId===game.palaceId)));
  if (!token) return false;
  // Only one phantom may be redeemed per Helen phase; with two, the palace one goes.
  const atPalace=palaceToken(game,game.palaceId);
  if (atPalace?.identity==='illusion') token=atPalace;
  game.helenRedeemed=true;
  game.helens.splice(game.helens.indexOf(token),1);
  const player=activePlayer(room); player.redeemedPhantomFame=(player.redeemedPhantomFame || 0)+5;
  return true;
}
export function swapHelens(room: Room) {
  const game=room.game; if(game.phase!=='hospitality'||game.encounterStep!=='helen'||!helenOptions(room).canSwap) return false;
  const palace=palaceById(game.palaceId), current=palaceToken(game,palace.id), aboard=shipToken(game);
  if (aboard) putAtPalace(aboard,palace);
  if (current) putOnShip(current, game);
  game.helenResult='The Helens were swapped.'; return true;
}
export function finishHelen(room: Room, swap = false) { if(room.game.phase!=='hospitality'||room.game.encounterStep!=='helen'||room.game.helenLook) return false; if (swap && !swapHelens(room)) return false; room.game.phase='end'; return true; }
// A pending look can be started by any effect, and resolves only after a board token is selected.
export function startHelenLook(room: Room, source: string, count = 1) {
  const game=room.game;
  const available=game.helens.filter(token=>!token.owner && token.palaceId).length;
  if (room.disableHelens || game.helenLook || !available || !Number.isInteger(count) || count < 1) return false;
  game.helenLook={source,tokenId:null,remaining:Math.min(count,available),viewed:[]}; return true;
}
export function selectEscapeHelen(room: Room, tokenId: string) {
  const game=room.game, look=game.helenLook;
  if (game.phase!=='helen-year' || game.helenWilling!==false || look?.source!=='escape' || typeof tokenId!=='string' || !game.helens.some(token=>token.id===tokenId && (token.owner || token.palaceId))) return false;
  look.tokenId=tokenId;
  return true;
}
export function lookAtHelen(room: Room, tokenId: string, actor?: PlayerColor) {
  const look=room.game.helenLook;
  if (look?.source==='caution' && look.cautionPlayers) {
    const selection=actor && look.cautionPlayers[actor];
    const token=room.game.helens.find(item=>item.id===tokenId && !item.owner && item.palaceId);
    if (!selection || !token || (selection.tokenId && selection.tokenId!==tokenId)) return null;
    selection.tokenId=token.id; return {tokenId:token.id,identity:token.identity};
  }
  if (!look || look.source==='escape' || typeof tokenId!=='string' || look.viewed?.includes(tokenId)) return null;
  const token=room.game.helens.find(item=>item.id===tokenId && !item.owner && item.palaceId);
  if (!token || (look.source==='hospitality-rumors' && !canLookRumorsHelen(look,token,room.game.helens))) return null;
  if (look.tokenId && look.tokenId!==tokenId) {
    if ((look.remaining ?? 1) <= 1) return null;
    (look.viewed ??= []).push(look.tokenId); look.remaining--;
  }
  look.tokenId=token.id;
  if (look.source==='fugitive-diviner') activePlayer(room).fugitiveDivinerTurn=room.game.turn;
  return {tokenId:token.id,identity:token.identity};
}
export function finishHelenLook(room: Room, actor?: PlayerColor) {
  const look=room.game.helenLook;
  if (look?.source==='caution' && look.cautionPlayers) {
    if (!actor || !look.cautionPlayers[actor]) return false;
    delete look.cautionPlayers[actor];
    const remaining=Object.keys(look.cautionPlayers) as PlayerColor[];
    if (remaining.length) look.player=remaining[0]; else room.game.helenLook=null;
    return true;
  }
  if (!look || (!look.tokenId && !['helen','caution','hospitality-rumors','fugitive-diviner','useful-contact','escape'].includes(look.source))) return false;
  if (look.source==='escape') {
    if (room.game.phase!=='helen-year' || room.game.helenWilling!==false) return false;
    if (look.tokenId) {
      const index=room.game.helens.findIndex(token=>token.id===look.tokenId && (token.owner || token.palaceId));
      if (index<0) return false;
      room.game.helens.splice(index,1);
    }
    room.game.helenLook=null; startTurnAfterHelen(room); return true;
  }
  if (look.source==='caution' && look.queue?.length) {
    look.player=look.queue.shift(); look.tokenId=null; look.viewed=[]; return true;
  }
  const source=look.source; room.game.helenLook=null;
  if (source==='hospitality-rumors' || source==='hospitality-omen' || source==='useful-contact') return startAfterHosting(room);
  if (source==='helen') return finishHelen(room);
  return true;
}
export function giftPaymentValue(room: Room, giftIds: string[], purpose: string) {
  const cargo=activePlayer(room).cargo;
  const allowStaging=['repair','look','theme','waylaid'].includes(purpose) && (room.game.phase==='hospitality' || room.game.phase==='end' && room.game.roundPhase!=='voyage');
  if (!selectedPaymentReferences(cargo, giftIds,allowStaging)) return null;
  const selected=giftIds.map(id=>paymentGift(cargo,id,allowStaging));
  if (!['waylaid','alliance'].includes(purpose) && selected.some(gift => giftComponents(gift).some(isPalaceSoldier))) return null;
  return selected.reduce((sum,gift)=>sum + giftFame(gift,purpose),0);
}
export function payGifts(room: Room, giftIds: string[], cost: number, purpose: string) {
  const total=giftPaymentValue(room,giftIds,purpose);
  if (total === null || !Number.isFinite(cost) || cost < 0 || total < cost) return false;
  const cargo=activePlayer(room).cargo;
  const allowStaging=['repair','look','theme','waylaid'].includes(purpose) && (room.game.phase==='hospitality' || room.game.phase==='end' && room.game.roundPhase!=='voyage');
  const selected=selectedPaymentReferences(cargo,giftIds,allowStaging);
  for (const parentId of new Set(selected.map(([parent])=>parent))) {
    const index=cargo.findIndex(gift=>gift.id===parentId), root=cargo[index];
    const ids=new Set(selected.filter(([parent])=>parent===parentId).map(([,id])=>id));
    const remaining=giftComponents(root).filter(part=>!ids.has(part.id));
    for (const part of giftComponents(root)) if (ids.has(part.id)) discardGift(room,part);
    if (!remaining.length) cargo.splice(index,1);
    else {
      const kept={...remaining[0],slot:root.slot,...(remaining.length>1 ? {id:root.id,components:remaining} : {})};
      hydrateGift(kept); cargo[index]=kept;
    }
  }
  return true;
}
export function useFugitiveDiviner(room: Room) {
  const game=room.game, player=activePlayer(room);
  if (needsThemeDiscard(game) || game.phase !== 'hospitality' || game.encounterStep !== 'oracle' || game.oracleChoice || game.helenLook || player.fugitiveDivinerTurn === game.turn || !hasExpert(player.cargo,'Fugitive Diviner')) return false;
  return startHelenLook(room,'fugitive-diviner');
}
export function chooseOracle(room: Room, choice: string, giftIds: string[]) {
  const game=room.game, player=activePlayer(room);
  if (hasUnplacedDamage(player.cargo)) return false;
  if (needsThemeDiscard(game) || game.phase!=='hospitality' || game.encounterStep!=='oracle' || game.oracleChoice || game.helenLook) return false;
  if (choice==='look') {
    if (!game.helens.some(token=>!token.owner && token.palaceId)) return false;
  } else if (choice==='theme') {
    const deck=room.decks.theme;
    if (!deck || (!deck.draw.length && !deck.discard.length)) return false;
  } else return false;
  if (!payGifts(room,giftIds,ORACLE_COST,choice)) return false;
  if (choice==='look') startHelenLook(room,'oracle');
  else { player.themeHand.push(take(room, room.decks.theme)); checkThemeHandLimit(player); }
  game.oracleChoice=choice;
  return choice === 'theme' ? finishEncounterAndContinue(room,'oracle') : true;
}
export function finishEncounter(room: Room) { if(room.game.phase!=='hospitality'||room.game.encounterStep!=='oracle'||room.game.helenLook) return false; room.game.phase='end'; return true; }
const canRepairHere = (room: Room) => palaces.some(palace=>canRepairAtPalace(room,palace,room.game.activePlayer));
export function repairWithRope(room: Room, ropeId: string, damageId: string) {
  const game = room.game, cargo = game.players[game.activePlayer]?.cargo;
  if (game.repairDelayPending || !cargo || typeof ropeId !== 'string' || typeof damageId !== 'string' || !cargoLoading(room) || game.stormEncounter?.stage === 'result') return false;
  const rope = cargo.find(gift => gift.id === ropeId), damage = cargo.find(gift => gift.id === damageId);
  if (!canRepairWithRope(rope, damage)) return false;
  discardGift(room, rope);
  game.players[game.activePlayer].cargo = cargo.filter(gift => gift !== rope && gift !== damage);
  return true;
}
// Repairs are paid with Delay cards; only an Expert Healer grants one free repair.
const freeRepairAvailable = (room: Room) => hasExpertHealer(activePlayer(room).cargo) && !room.game.repairHealerUsed;
const repairOpen = (room: Room) => room.game.encounterStep !== 'helen' && canRepairHere(room) && activePlayer(room).cargo.some(isRepairTarget);
const canPayRepair = (room: Room) => {
  const game=room.game, player=activePlayer(room), limit=(player.nextVoyageTwoCards ? 2 : 4)-1;
  return !game.repairDelayPending && repairOpen(room) && (player.nextVoyageDelays || 0) < limit && game.turn < 12;
};
// A paid Delay is owed only while something is left to repair: a card (Master Shipwork) can remove the damage first.
const repairOwed = (room: Room) => repairOpen(room) && (!!room.game.repairDelayPending || freeRepairAvailable(room));
/** Take a Delay card to repair one token this phase. */
export function drawRepairDelay(room: Room) {
  const game=room.game, player=activePlayer(room);
  if (freeRepairAvailable(room) || !canPayRepair(room)) return false;
  player.nextVoyageDelays=(player.nextVoyageDelays || 0)+1;
  game.repairDelayPending=true;
  delete game.repairComplete;
  return true;
}
/** Remove the chosen damage or Rats after paying a Delay card or using the Healer's free repair. */
export function repairShip(room: Room, damageId: string) {
  const game=room.game;
  if (!repairOwed(room) || !repairOpen(room)) return false;
  const cargo=activePlayer(room).cargo, target=cargo.find(gift=>gift.id===damageId && isRepairTarget(gift));
  if (!target) return false;
  if (isRats(target)) discardGift(room,target);
  activePlayer(room).cargo=cargo.filter(gift=>gift.id!==damageId);
  game.repairDamageRemoved=(game.repairDamageRemoved || 0)+1;
  if (game.repairDelayPending) delete game.repairDelayPending; else game.repairHealerUsed=true;
  game.repairComplete=true;
  return true;
}
export function nextTurn(room: Room) {
  if(room.game.phase!=='end' || room.game.arrivalDrawsPending || needsThemeDiscard(room.game)) return false;
  const game=room.game, player=activePlayer(room);
  if (hasUnplacedDamage(player.cargo)) return false;
  if (game.roundPhase === 'encounter' && player.voyageDone && !player.encounterPalace && !player.shipwrecked && player.voyageThemePending) return false;
  if (repairOwed(room)) return false;
  if (game.helenPending && !room.disableHelens) { clearRepair(game); return startHelen(room, !!game.sack?.success); }
  delete game.helenPending;
  if (game.roundPhase!=='voyage') clearCargo(room);
  clearRepair(game);
  if (game.roundPhase==='voyage') return handoffVoyage(room);
  const order=game.roundPhase==='encounter' ? encounterOrder(game) : game.playerOrder || [playerShip], index=order.indexOf(game.activePlayer);
  const advanceTurn=()=>{
    if(game.turn>=12){game.phase='complete';return true;}
    game.turn++; game.activePlayer=order[0]; startTurn(room); return true;
  };
  if (game.roundPhase==='encounter') {
    if (game.asyncEncounters) return finishAsyncEncounter(room) ? advanceTurn() : true;
    const next=nextEncounterPlayer(game);
    if (next) { game.handoff={player:next,phase:'encounter'}; game.phase='handoff'; return acceptHandoff(room); }
    if (order.some(color=>game.players[color].voyageThemePending && !game.players[color].shipwrecked)) return false;
    return advanceTurn();
  }
  if(index < order.length-1) { game.activePlayer=order[index+1]; deal(room); return true; }
  return advanceTurn();
}
// Leave the encounter at repair when available; otherwise hand off immediately.
export function finishEncounterAndContinue(room: Room, step: 'oracle' | 'helen') {
  if (hasUnplacedDamage(activePlayer(room).cargo)) return false;
  const finished = step === 'oracle' ? finishEncounter(room) : finishHelen(room);
  return finished && (step === 'helen' ? nextTurn(room) : continueAfterEncounter(room));
}
export function finishHelenLookAndContinue(room: Room, actor?: PlayerColor) {
  const source = room.game.helenLook?.source;
  if (source === 'helen' && hasUnplacedDamage(activePlayer(room).cargo)) return false;
  const finished = finishHelenLook(room, actor);
  return finished && (source !== 'helen' || nextTurn(room));
}
function continueAfterEncounter(room: Room) {
  if (room.game.phase !== 'end') return true;
  if (repairOwed(room) || canPayRepair(room)) return true;
  if (needsThemeDiscard(room.game)) return true;
  return nextTurn(room);
}
export function flipCargo(room: Room, giftId: string, allowStaging=true) {
  const game=room.game, cargo=activePlayer(room).cargo, gift=cargo.find(g=>g.id===giftId);
  const canFlip=gift?.kind === 'damage' ? canFlipDamage(game,gift) : game.phase==='paris' ? game.startingGiftIds?.includes(giftId) : game.phase==='hospitality' && game.encounter?.portPending && game.encounter.drawnGiftIds?.includes(giftId);
  if(!gift || gift.components || !canFlip || (!allowStaging && !gift.slot)) return false;
  const hadCat=catAboard(cargo); gift.faceUp=!gift.faceUp;
  if(gift.slot && !canPlaceCargo(cargo,gift,gift.slot)) {
    if (!allowStaging || (isRats(gift) && game.encounter?.market && !game.encounter.market.complete)) { gift.faceUp=!gift.faceUp; return false; }
    gift.slot=null;
  }
  catchRats(room,cargo,hadCat); return true;
}

/** Light damage lands on the shared light space and destroys every gift already there (experts and other damage stay). */
function crushUnderLightDamage(room: Room, cargo: Gift[], damage: Gift) {
  if (damage.kind !== 'damage' || !damage.slot || giftWeight(damage) !== 'light') return;
  for (const gift of cargo.filter(other => other !== damage && other.slot === damage.slot && !['damage','expert'].includes(other.kind))) {
    discardGift(room, gift);
    cargo.splice(cargo.indexOf(gift), 1);
  }
}
export function moveCargo(room: Room, giftId: string, slotId: string | null, allowStaging=true) {
  const cargo=activePlayer(room).cargo, gift=cargo.find(g=>g.id===giftId);
  const target=slotId && cargo.find(other=>other.id!==giftId && other.slot===slotId && canStackGifts(gift,other));
  if (target) return stackGifts(room,giftId,target.id);
  if (!allowStaging) {
    if (!canReorderCargo(cargo,gift,slotId)) return false;
    const previous=gift.slot, occupant=cargo.find(other=>other.id!==gift.id && other.slot===slotId);
    if (occupant && !canPlaceCargo(cargo,gift,slotId)) occupant.slot=previous;
    gift.slot=slotId; if (previous !== slotId) crushUnderLightDamage(room,cargo,gift); return true;
  }
  if(!canReplaceCargo(cargo,gift,slotId)) return false;
  const market=room.game.encounter?.market;
  if (slotId && market && !market.complete && market.giftIds.includes(gift.id) && isRats(gift) && catAboard(cargo)) {
    cargo.splice(cargo.indexOf(gift),1);
    const ids: string[]=[];
    drawCargo(room,cargo,1,ids,true,[gift]);
    market.giftIds=market.giftIds.filter(id=>id!==gift.id).concat(ids);
    room.game.encounter.drawnGiftIds=market.giftIds;
    if (!ids.length) market.initialCount=Math.max(0,(market.initialCount ?? market.giftIds.length+1)-1);
    return true;
  }
  const hadCat=catAboard(cargo);
  if (slotId !== null && !canPlaceCargo(cargo,gift,slotId)) {
    for (const other of cargo) if (other.id !== gift.id && other.slot === slotId) other.slot=null;
  }
  const previous=gift.slot;
  gift.slot=slotId; if (previous !== slotId) crushUnderLightDamage(room,cargo,gift); catchRats(room,cargo,hadCat); return true;
}

export function transferCargo(room: Room, direction: string, random = randomInt) {
  if (!['dump','take'].includes(direction)) return false;
  const cargo=activePlayer(room).cargo, hadCat=catAboard(cargo);
  let moved=0;
  if (direction==='dump') {
    for (const gift of cargo) if (gift.slot && !isRats(gift)) { gift.slot=null; moved++; }
  } else {
    const slots=loadingOrder();
    const displaced=new Set<string>();
    const marketIds=pendingMarketIds(room.game.encounter);
    for (const damage of cargo.filter(gift=>isShipBound(gift) && !gift.slot && !marketIds.includes(gift.id))) {
      let slot=slots.find(slot=>canPlaceCargo(cargo,damage,slot.id));
      if (!slot) {
        const fits=(gift: Gift)=>!!gift.slot && canPlaceCargo(cargo.filter(other=>other!==gift),damage,gift.slot);
        // Damage displaces ordinary gifts first, and Rats only when no ordinary gift can make room. Rats never displace Rats.
        const gifts=cargo.filter(gift=>!isShipBound(gift) && fits(gift)), candidates=gifts.length || damage.kind!=='damage' ? gifts : cargo.filter(gift=>isRats(gift) && fits(gift));
        if (candidates.length) {
          const gift=candidates[random(candidates.length)];
          slot=slots.find(slot=>slot.id===gift.slot);
          gift.slot=null; displaced.add(gift.id);
        }
      }
      // Destroyed ships may have more damage than compatible spaces.
      if (!slot && room.game.stormEncounter?.source === 'intercept' && room.game.stormEncounter.stage === 'shipwreck') {
        slot=slots.find(candidate => cargo.some(other => other.kind === 'damage' && other.slot === candidate.id) && candidate.weights.includes(giftWeight(damage)));
      }
      if (slot) { damage.slot=slot.id; crushUnderLightDamage(room,cargo,damage); moved++; }
    }
    for (const gift of [...cargo]) if (!gift.slot && !displaced.has(gift.id)) {
      const target=cargo.find(other=>other.slot && canStackGifts(gift,other));
      if (target && stackGifts(room,gift.id,target.id)) { moved++; continue; }
      const slot=slots.find(slot=>canPlaceCargo(cargo,gift,slot.id));
      if (slot) {
        const market=room.game.encounter?.market;
        if (market && !market.complete && market.giftIds.includes(gift.id) && isRats(gift) && catAboard(cargo)) {
          if (moveCargo(room,gift.id,slot.id)) moved++;
        } else { gift.slot=slot.id; moved++; }
      }
    }
  }
  catchRats(room,cargo,hadCat);
  return moved > 0;
}

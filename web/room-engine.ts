/**
 * The room rules engine: every player action, checked and applied to a room.
 *
 * It has no sockets, timers or files. The room server (server.ts) and the headless
 * simulator (sim.ts) both call processAction, and each gives an ActionSession that says
 * what to do after a change: the server saves and sends views, the simulator only notes it.
 */
import { deckContents, type Catalog } from './src/deck-contents.ts';
import { trialCopy } from './src/room-history.ts';
import type { Deck, Gift, Player, PlayerColor, Position, Room, RoomAction, RoomView, Seat } from './contracts.ts';

import { newId, newToken, randomInt } from './src/random.ts';
import { nearestSite, normalized, stormSites, startSites } from './src/board-sites.ts';
import { reachableFor, normalizedNode, gridNodeById, voyageCardPriority, voyageSkipBlocked } from './src/voyage.ts';
import { nearestShipSite } from './src/ship-snap.ts';
import { seaAt } from './src/sea-geometry.ts';
import { canRepairAtPalace } from './src/palace-gifts.ts';
import { palaces, occupiedByOther } from './src/palaces.ts';
import { occupies } from './src/board-sites.ts';
import { advancesStorm, canPassVoyage, setDivineOption, syncExpertHospitality, initializeTurnGame, finishHelenYear, selectEscapeHelen, themeSchedule, beginGame, finishStartingCargo, finishPreVoyage, finishInterVoyage, skipInterVoyage, continueAfterVoyageCard, commitVoyage, acceptHandoff, handoffVoyage, finishUpkeep, tradeUpkeepGift, proposeUpkeepTrade, answerUpkeepTrade, cancelUpkeepTrade, flipUpkeepGift, moveUpkeepGift, moveAllUpkeepGifts, adminCycleSeason, adminCyclePlayer, playerShip, reorderHand, adminDrawHand, adminDrawHospitality, drawArrivalThemes, discardArrivalTheme, discardArrivalThemes, adminSetPhase, playVoyage, rotateVoyage, finishMovement, passVoyage, canMoveShip, chooseStormOrder, choosePalaceAction, setPalaceStatus, addPalaceGift, rollDiplomacy, finishDiplomacy, rollSack, drawSackGifts, adjustPalaceDie, rerollPalaceDice, loadSackDamage, finishSack, leaveSackSeaPeoples, reclaimSackSeaPeoples, drawHospitality, drawHospitalityGifts, rollWarriorPoet, rollWaylaid, applyWaylaidDamage, chooseHostage, payHostage, applyHostageDamage, departPort, finishLoadingGifts, resolveVariable, finishHospitality, chooseUsefulContact, chooseKotharsGift, useAsaminthos, exchangeEliteMerchant, finishEliteMerchant, dedicateGift, revealHelens, redeemPhantom, swapHelens, finishHelen, finishEncounterAndContinue, lookAtHelen, finishHelenLookAndContinue, useFugitiveDiviner, chooseOracle, repairShip, drawRepairDelay, repairWithRope, nextTurn, finishVoyage, flipCargo, moveCargo, transferCargo , publicRoom , settleInterVoyageWindow } from './src/turn-game.ts';
import { stackGifts, splitGift, autoMergeStaging, cargoLoading } from './src/gift-actions.ts';
import { selectedPaymentReferences } from './src/gift-payments.ts';
import { detectStorm, shipWater, chooseSeaGodPalace, rollStorm, adjustStormDie, advanceStorm, finishStormCargo, beginStormSweep, stepStormSweep, completeStormArrival, finishShipwreck, finishInterceptPlunder,} from './src/storm-resolution.ts';
import { createStormGroup, groupAction, chooseSweepPalace, stepStormGroup, finishStormGroup, playerStormRoom, promoteSingleSweep } from './src/storm-group.ts';
import { rearrangeHermes, adminMoveHelen, playManOverboard, playDiceTheme, recordVoyageRoute, finishVoyageThemes, needsThemeDiscard, playThemeCard, selectSeaRepair, finishSeaRepair, playUntimelyLoss, playIntercept, playLeviathan, playDivinePatroness, playBirdOmen, playTrickery, playInsideInformation, takeInsideInformation, payAllianceCard, playNewsFromTeukros, playSeaPeoplesRaid, playDesertion, cancelThemeWithZeus, playStartingMasterShipwork, undoAlliancePayment } from './src/theme-cards.ts';
import { isThemePlayable, isThemeCard, themeScheduleOptions, diceScheduleAvailable } from './src/theme-implementation.ts';
import { allianceCard } from './src/alliance-payment.ts';
import { filterImplementedThemes, setExcludeImplementedThemes } from './src/theme-filter.ts';
import { migrateBoard, boardVersion } from './src/board-migration.ts';
import { migrateHospitalityPaths } from './src/card-migration.ts';
import { isPirateIntercept } from './src/intercept.ts';
import { awaitingResponse, nextStormGroupPlayer, respondingPlayer, sittingOut, turnOrder } from './src/game-state.ts';
import { asyncEncounterView } from './src/async-encounters.ts';
import { helenFame } from './src/fame.ts';
import { defaultBotConfig, normalizeBotConfig, normalizeBotDelay } from './src/bot-config.ts';
import { readFileSync } from 'node:fs';
import { shuffle, shuffleHeroes } from './src/random.ts';
import { availableHeroes, currentPicker, pickHero, startHeroSelection } from './src/hero-selection.ts';
import { alignHelenYearSeasons } from './src/seasons.ts';
import { createTrial, actTrial } from './src/trial-multiplayer.ts';
import { startSimpleTrial, confirmSimpleTrial } from './src/trial-simple.ts';
import { giveFameToken, hasTrialSpoils, settleTrialFame, takeTrialSpoil, startLineage, takeLineageGift } from './src/trial-spoils.ts';
export const catalog: Record<string, string[]> & Catalog = JSON.parse(readFileSync(new URL('./cards.json', import.meta.url), 'utf8'));
export const gifts: Gift[] = JSON.parse(readFileSync(new URL('./gifts.json', import.meta.url), 'utf8'));
export const seasons = ['winter', 'spring', 'summer', 'autumn'];
const stormMoved = (room: Room, before: Position) => room.storm.x!==before.x || room.storm.y!==before.y;
/** Players (other than `except`) holding a Theme card that matches. */
function holders(room: Room, matches: (card: string) => boolean, except?: string) {
  // Asynchronous encounters have no cross-player response windows: each hero is busy with their own encounter.
  if (room.game.asyncEncounters) return [];
  return turnOrder(room.game).filter(color=>color!==except && room.game.players[color]?.themeHand?.some(matches));
}
// A meeting pauses the chosen route at the occupied water node. Its remaining
// route is persisted so reconnects, declines and combat all resume identically.
function moveVoyage(room: Room, destination: {route: string[]; id: string}, ignoreStorm: boolean, skipMeetings=false) {
  const game=room.game, color=game.activePlayer || playerShip, route=destination.route;
  for (let i=1; i<route.length; i++) {
    const node=gridNodeById(route[i]);
    if (!node) return;
    room.pieces[color]=normalizedNode(node);
    if (!ignoreStorm && detectStorm(room)) {
      recordVoyageRoute(room,route.slice(0,i+1));
      game.stormEncounter.pendingVoyage=true;
      return;
    }
    const others=!skipMeetings && !room.disableTrialCombat && shipWater(room.pieces[color]) ? turnOrder(game).filter(other=>other!==color && game.players[other] && room.pieces[other] && occupies(room.pieces[other],node) && shipWater(room.pieces[other])?.node===node.id && meetingDeclines(game,[color,other]).length<2) : [];
    if (others.length) {
      recordVoyageRoute(room,route.slice(0,i+1));
      game.trialMeeting={players:[color,others[0]],declined:meetingDeclines(game,[color,others[0]]),stage:'choice',turn:0,route:route.slice(i),others:others.slice(1),ignoreStorm};
      return;
    }
  }
  recordVoyageRoute(room,route);
  finishMovement(room,destination);
}
// Each hero may challenge each other hero to trial combat once per game, so a hero who already has is treated as declining.
const challengeKey=(challenger: PlayerColor, target: PlayerColor)=>`${challenger}>${target}`;
function meetingDeclines(game: Room['game'], players: [PlayerColor, PlayerColor]) {
  return players.filter((player,i)=>game.trialChallenges?.includes(challengeKey(player,players[1-i])));
}
function startTrialCombat(room: Room, challenger: PlayerColor, target: PlayerColor) {
  const meeting=room.game.trialMeeting!;
  (room.game.trialChallenges ??= []).push(challengeKey(challenger,target));
  delete meeting.challenger; meeting.stage='combat'; meeting.turn=0;
  // Advanced trial combat is a host setting; without it each hero rolls a 2d6 differential.
  if (room.advancedTrialCombat) room.trialCombat=createTrial(catalog.combat);
  else meeting.simple=startSimpleTrial(meeting.players,color=>room.game.players[color]?.cargo);
}
function resumeTrialMeeting(room: Room) {
  const game=room.game, meeting=game.trialMeeting;
  if (!meeting) return;
  delete room.trialCombat; delete meeting.simple;
  if (meeting.others.length) {
    const players: [PlayerColor, PlayerColor]=[meeting.players[0],meeting.others[0]];
    game.trialMeeting={...meeting,players,others:meeting.others.slice(1),declined:meetingDeclines(game,players),stage:'choice',turn:0};
    return;
  }
  delete game.trialMeeting;
  const route=meeting.route;
  const before=game.players[game.activePlayer].voyageHand.length, stormBefore={...room.storm};
  moveVoyage(room,{route,id:route[route.length-1]},meeting.ignoreStorm);
  if (game.trialMeeting) return;
  if (!game.doldrums && !meeting.ignoreStorm) detectStorm(room);
  if (!game.doldrums && !meeting.ignoreStorm && !game.stormEncounter && !game.stormGroup && stormMoved(room,stormBefore)) createStormGroup(room,true);
  if (game.stormEncounter && !game.stormGroup && game.stormEncounter.stage==='roll') createStormGroup(room);
  if (game.stormGroup) game.stormGroup.resumeHandoff=game.players[game.activePlayer].voyageHand.length<before || ['hospitality','end'].includes(game.phase);
  if (!game.roundPhase && !game.stormEncounter && game.phase === 'end') finishVoyageThemes(room,game.activePlayer,!game.players[game.activePlayer].shipwrecked);
  if (game.roundPhase==='voyage' && !game.stormEncounter && (game.players[game.activePlayer].voyageHand.length<before || ['hospitality','end'].includes(game.phase))) handoffVoyage(room);
}
function adminShipDestination(room: Room, color: string, position: Position) {
  const destination=nearestShipSite(position);
  const palace=palaces.find(site=>occupies(destination,site));
  return palace && occupiedByOther(room,palace,color) ? null : destination;
}
const destinationFor = (room: Room, color: string, node: string) => reachableFor(room,color).find(n=>n.id===node);
/** Choose the storm order for a storm voyage card, then move if a destination was chosen. */
function stormOrderMove(room: Room, a: RoomAction, ignoreStorm: boolean, skipMeetings=false) {
  const destination=typeof a.node==='string' ? destinationFor(room,room.game.activePlayer,a.node) : null;
  if (a.node!==undefined && !destination || !chooseStormOrder(room,a.choice)) return false;
  const interrupted=!ignoreStorm && (detectStorm(room) || (a.choice==='before' && createStormGroup(room,true)));
  if (destination && !interrupted) moveVoyage(room,destination,ignoreStorm,skipMeetings);
  return true;
}

function voyageMovesStorm(room: Room, action: RoomAction, ignoreStorm: boolean) {
  // Docked ships still burn storm cards, and other heroes may respond to that storm.
  if (room.game.phase!=='voyage' || room.game.doldrums || (room.game.players[room.game.activePlayer]?.encounterPalace && action.type!=='discard-voyage') || !['choose-storm-order','move-ship','discard-voyage'].includes(action.type)) return false;
  // A storm symbol on some other card in hand cannot affect this move. Burning the
  // current card follows finishPlayed directly, without a route that could be interrupted.
  if (!advancesStorm(room)) return false;
  if (action.type==='discard-voyage') return canPassVoyage(room);
  const copy=trialCopy(room) as Room, before={...copy.storm}, color=copy.game.activePlayer;
  if (action.type==='choose-storm-order') {
    if (!stormOrderMove(copy,action,ignoreStorm,true)) return false;
  } else {
    if (action.ship!==color || !canMoveShip(copy) || typeof action.node!=='string') return false;
    const destination=destinationFor(copy,color,action.node);
    if (!destination) return false;
    moveVoyage(copy,destination,ignoreStorm,true);
  }
  return stormMoved(copy,before);
}

// Match legacy cards by name and copy number: sequence numbers change when counts change.
function migrateThemeCatalog(room: Room) {
  const available = new Map<string, string[]>();
  const name = (path: string) => path.replace(/^.*\/\d+-/, '');
  for (const path of catalog.theme) {
    if (!available.has(name(path))) available.set(name(path), []);
    available.get(name(path)).push(path);
  }
  const migrate = (cards: string[]) => cards.flatMap(path => {
    const replacement=available.get(name(path))?.shift();
    return replacement ? [replacement] : [];
  });
  for (const player of Object.values(room.game.players)) player.themeHand=migrate(player.themeHand || []);
  const deck=room.decks.theme;
  room.excludedThemeCards=migrate(room.excludedThemeCards || []);
  deck.discard=migrate(deck.discard);
  deck.draw=migrate(deck.draw);
  const added=[...available.values()].flat();
  shuffle(room, added);
  deck.draw.push(...added);
  room.themeCatalogVersion=6;
}
export function initialize(room: Room) {
  if (!room.game && !room.gameConfiguration) room.gameConfiguration={trade:true,voyage:true,encounter:true,helen:true,themes:true,trial:false,simpleVoyage:true};
  migrateBoard(room);
  room.decks ??= {};
  room.boardGifts ??= {};
  room.pieces ??= {};
  room.giftLock ??= false;
  room.voyages ??= {};
  room.voyageInPlay ??= {};
  // Migrate the former orange seat without overwriting an existing yellow ship.
  if (room.pieces?.orange && !room.pieces.yellow) { room.pieces.yellow = room.pieces.orange; delete room.pieces.orange; }
  // Single-player ships begin in the departure box, one at a time.
  if (!room.lobby && !room.game?.players?.[room.game?.activePlayer || playerShip]?.exitedBoard && !room.pieces[room.game?.activePlayer || playerShip]) room.pieces[room.game?.activePlayer || playerShip] = normalized(startSites[0]);
  if (!room.storm) room.storm = normalized(stormSites.find(site => seaAt(normalized(site)) === 'lykion-pelagos')!);
  for (const [name, cards] of Object.entries(catalog)) {
    if (name !== 'voyage' && !room.decks[name]) {
      const draw=shuffle(room, [...cards]);
      room.decks[name]={draw:name === 'helen-year' ? alignHelenYearSeasons(draw) : draw,discard:[]};
    }
  }
  const old = room.decks.voyage as Deck<string> | undefined;
  for (const season of seasons) {
    const matches = (card: string) => card.includes(`-${season}-`);
    room.decks[`voyage-${season}`] ??= old
      ? { draw: old.draw.filter(matches), discard: old.discard.filter(matches), faceUp: !!old.faceUp }
      : { draw: shuffle(room, catalog.voyage.filter(matches)), discard: [] };
  }
  // Retain the legacy deck until all cards are accounted for by the seasonal split.
  if (old && [...old.draw, ...old.discard].every(card => seasons.some(s => card.includes(`-${s}-`)))) delete room.decks.voyage;
  room.decks.gifts ??= { draw: shuffle(room, gifts.map(gift => ({...gift}))), discard: [] };
  for (const deck of Object.values(room.decks)) deck.faceUp ??= false;
  migrateHospitalityPaths(room);
  initializeTurnGame(room);
  syncExpertHospitality(room);
  if (room.themeCatalogVersion !== 6) migrateThemeCatalog(room);
  filterImplementedThemes(room);
  if (room.gameConfiguration && !room.gameConfiguration.themes) room.decks.theme={draw:[],discard:[]};
}
/** Replace a room's contents with a fresh game for the same lobby. */
export function resetRoom(room: Room, preserveSettings=false) {
  const fresh: Room={pieces:{},log:[],boardVersion,lobby:room.lobby};
  if (preserveSettings) {
    fresh.excludeImplementedThemes=room.excludeImplementedThemes;
    fresh.disableTrade=room.disableTrade;
    fresh.gameConfiguration=room.gameConfiguration;
    fresh.trailClearing=room.trailClearing;
    fresh.disableTrialCombat=room.disableTrialCombat;
    fresh.advancedTrialCombat=room.advancedTrialCombat;
    fresh.openPlay=room.openPlay;
    fresh.giftLock=room.giftLock;
  }
  initialize(fresh);
  // New games count Cyprus as one region; a reset keeps the host's choice.
  if (preserveSettings && room.game && fresh.game) fresh.game.cyprusOneRegion=!!room.game.cyprusOneRegion;
  if (preserveSettings && room.disableHelens) setDivineOption(fresh,'helens',true);
  for (const key of Object.keys(room) as (keyof Room)[]) delete room[key];
  Object.assign(room,fresh);
}
/** A finished demo starts again from a new hero selection, with the same bots and settings. */
export function restartDemo(room: Room) {
  if (!room.lobby?.demo || room.game?.phase !== 'complete') return false;
  room.lobby.heroSelection=startHeroSelection(room.lobby.seats.length,randomInt);
  resetRoom(room,true);
  return true;
}
// Parked players still resolve their committed cards in priority order, but
// have no movement decision to make. A moving storm can interrupt the handoff.
function validPosition(a: RoomAction): a is RoomAction & Position { return Number.isFinite(a.x) && Number.isFinite(a.y) && a.x >= 0 && a.x <= 1 && a.y >= 0 && a.y <= 1; }
export const colors: PlayerColor[] = ['blue','red','green','yellow'];
function availableZeus(room: Room, color: string, pending = room.game.zeusResponse) {
  const hand=[...(room.game.players[color]?.themeHand || [])];
  for (let item=pending; item; item=item.parent) if (item.actor===color) {
    const index=hand.indexOf(item.card); if (index>=0) hand.splice(index,1);
  }
  return hand.filter(card=>isThemeCard(card,'will-of-zeus'));
}
function availablePirateAlly(room: Room, color: string, pending = room.game.zeusResponse) {
  if (!pending || pending.action.type!=='play-intercept' || !isPirateIntercept(pending.action.palaceId) || !isThemeCard(pending.card,'intercept')) return [];
  return room.game.players[color]?.pirateAllies || [];
}
function availableResponse(room: Room, color: string, pending: typeof room.game.zeusResponse) {
  return [...availableZeus(room,color,pending),...availablePirateAlly(room,color,pending)];
}
function openDiceResponse(room: Room, actor?: string) {
  if (!room.lobby || room.lobby.solo || !diceScheduleAvailable(room.game)) return;
  const players=holders(room,card=>isThemePlayable(card) && themeScheduleOptions[card]?.includes('dice'));
  if (players.length) room.game.diceResponse={players,passed:actor && players.includes(actor as PlayerColor) ? [actor as PlayerColor] : []};
  else delete room.game.diceResponse;
  if (room.game.diceResponse?.players.every(color=>room.game.diceResponse.passed.includes(color))) delete room.game.diceResponse;
}
// The solo host controls whichever hero the game is waiting on.
export function controlledPlayer(room: Room, seat?: Seat) {
  if (!(room.lobby?.solo && seat === room.lobby.seats[0])) return seat?.color;
  return room.game ? respondingPlayer(room.game) : undefined;
}
/** A theme card may be played in the current schedule. */
function scheduledTheme(room: Room, path: string | undefined) {
  const schedule=themeSchedule(room.game);
  return !!schedule && !!themeScheduleOptions[path]?.includes(schedule);
}
/** Storm cards apply to the acting ship while a real storm group is preparing. */
function groupStormCard(room: Room, a: RoomAction) {
  const group=room.game.stormGroup;
  return !group.leviathan && !group.intercept && a.type==='play-theme' && isThemeCard(a.path,'sea-god','dioskouroi') && group.stage==='preparing' && !!themeScheduleOptions[a.path]?.includes('storm-resolution');
}
/** Theme card actions with explicit targets or selections. */
const targetedCardActions: Record<string, (room: Room, actor: PlayerColor, a: RoomAction) => boolean> = {
  'play-dice-theme': (room,actor,a)=>playDiceTheme(room,actor,a.path,a.target,a.index,a.delta),
  'play-man-overboard': (room,actor,a)=>playManOverboard(room,actor,a.path,a.target,a.id),
  'play-hermes': (room,actor,a)=>rearrangeHermes(room,actor,a.path,a.moves),
  'play-intercept': (room,actor,a)=>playIntercept(room,actor,a.path,a.target as PlayerColor,a.palaceId),
  'play-leviathan': (room,actor,a)=>playLeviathan(room,actor,a.path,a.target as PlayerColor),
  'play-divine-patroness': (room,actor,a)=>playDivinePatroness(room,actor,a.path,a.value),
  'play-inside-information': (room,actor,a)=>playInsideInformation(room,actor,a.path,a.target),
  'play-trickery': (room,actor,a)=>playTrickery(room,actor,a.path,a.target),
  'play-bird-omen': (room,actor,a)=>playBirdOmen(room,actor,a.path,a.cards),
  'play-desertion': (room,actor,a)=>playDesertion(room,actor,a.path,a.target),
  'play-sea-peoples-raid': (room,actor,a)=>playSeaPeoplesRaid(room,actor,a.path,a.selections),
  'play-news-from-teukros': (room,actor,a)=>playNewsFromTeukros(room,actor,a.path,a.source,a.id,a.tokenId),
  'play-untimely-loss': (room,actor,a)=>playUntimelyLoss(room,actor,a.path,a.target,a.id),
  'pay-alliance-card': (room,_actor,a)=>payAllianceCard(room,a.path,a.giftIds,a.tokenId,a.selections),
};
// Every action that plays a Theme card opens a Will of Zeus response window.
const cardActions=['play-theme',...Object.keys(targetedCardActions)];
// Validate on a copy so neither payments nor random card effects occur before the response window.
function validThemeAction(room: Room, actor: PlayerColor, a: RoomAction) {
  if (!a.path || !room.game.players[actor]?.themeHand?.includes(a.path) || !room.decks.theme || !isThemePlayable(a.path)) return false;
  if (room.game.helenLook) return false;
  // The same checks as below that only read the room, so a card that cannot be played now needs no copy.
  const now=room.game;
  if (!now.stormResponse && !now.beggingResponse && a.type!=='play-man-overboard' && !now.stormGroup) {
    if (needsThemeDiscard(now) || (a.type!=='play-dice-theme' && actor!==now.activePlayer)) return false;
    if (now.stormEncounter && !['play-theme','play-dice-theme'].includes(a.type)) return false;
    if (a.type==='play-theme' && !scheduledTheme(room,a.path)) return false;
    if (a.type==='play-dice-theme' && !diceScheduleAvailable(now)) return false;
  }
  const copy=trialCopy(room) as Room, game=copy.game;
  if (game.stormResponse) return a.type==='play-theme' && isThemeCard(a.path,'storm-reverses') && !!playThemeCard(copy,actor,a.path,a.palaceId) || a.type==='play-divine-patroness' && !!playDivinePatroness(copy,actor,a.path,a.value);
  if (game.beggingResponse) return a.type==='play-theme' && isThemeCard(a.path,'begging-off') && !!playThemeCard(copy,actor,a.path,a.palaceId);
  if (a.type==='play-man-overboard') return !!playManOverboard(copy,actor,a.path,a.target,a.id);
  if (game.stormGroup) {
    if (a.type==='play-dice-theme') return !!playDiceTheme(copy,actor,a.path,a.target,a.index,a.delta);
    if (game.stormGroup.players[actor] && groupStormCard(copy,a)) return !!playThemeCard(playerStormRoom(copy,actor),actor,a.path);
    return false;
  }
  if (needsThemeDiscard(game)) return false;
  if (a.type!=='play-dice-theme' && actor!==game.activePlayer) return false;
  if (game.stormEncounter && !['play-theme','play-dice-theme'].includes(a.type)) return false;
  if (a.type==='play-theme') return scheduledTheme(copy,a.path) && !!playThemeCard(copy,actor,a.path,a.palaceId);
  return !!targetedCardActions[a.type]?.(copy,actor,a);
}
// Validate on a copy so an invalid attempt does not open the Begging Off window.
function allianceAttempt(room: Room, a: RoomAction) {
  if (a.type !== 'roll-diplomacy') return false;
  const copy=trialCopy(room) as Room;
  if (a.type==='roll-diplomacy') return !!rollDiplomacy(copy,a.giftIds,undefined,a.selections);
  if (a.type==='pay-alliance-card') return isThemePlayable(a.path) && !!payAllianceCard(copy,a.path,a.giftIds,a.tokenId,a.selections);
  if (a.type==='play-theme' && allianceCard(a.path)==='diplomatic-marriage') return !!playThemeCard(copy,room.game.activePlayer,a.path);
  return false;
}
const allDeckContents = deckContents({}, catalog);
const voyageTotals = Object.fromEntries(seasons.map(season => [`voyage-${season}`, catalog.voyage.filter(path => path.includes(`-${season}-`)).length]));
export function lobbyView(room: Room, seat?: Seat): RoomView['lobby'] {
  const lobby = room.lobby;
  return {started:lobby.started, seats:lobby.seats.map(({color, name, bot}) => ({color, name, ...(bot ? {bot} : {})})), you:seat?.color,
    host:seat?.color === lobby.seats[0]?.color, solo:!!lobby.solo, mode:lobby.mode, heroSelection:lobby.heroSelection, ...(lobby.demo ? {demo:true} : {})};
}
/** The room as one seat sees it: what the server sends that seat's client. Hidden cards and Helens stay hidden. */
export function roomView(room: Room, seat?: Seat, compact = false, countsOnly = false): RoomView {
  // Each hero sees their own encounter while encounters run asynchronously.
  if (room.game?.asyncEncounters) room = {...room, game: asyncEncounterView(room.game, room.lobby ? controlledPlayer(room,seat) : undefined)};
  const result = (room.game ? publicRoom(room) : {...room}) as unknown as RoomView;
  result.deckCounts = Object.fromEntries(Object.entries(room.decks || {}).map(([key, deck]) => [key, deck.draw.length]));
  result.deckContents = room.excludedThemeCards?.length || room.excludedHospitalityCards?.length
    ? deckContents(room, catalog) : allDeckContents;
  result.deckTotals = {
    theme: catalog.theme.length - (room.excludedThemeCards?.length || 0),
    hospitality: catalog.hospitality.length - (room.excludedHospitalityCards?.length || 0),
    'helen-year': catalog['helen-year'].length,
    combat: catalog.combat.length,
    ...voyageTotals,
  };
  if (room.trialCombat) result.deckCounts.combat = room.trialCombat.deck.length;
  // The gameplay client only needs the theme deck; legacy clients retain all decks.
  if (compact && result.decks) {
    const theme = result.decks.theme;
    result.decks = theme ? {theme: countsOnly ? {...theme, draw:[]} : theme} : {};
    if (countsOnly && theme) result.themeDrawCount = theme.draw.length;
  }
  delete result.shuffleState;
  result.history = { canBack: (room.history?.index ?? 0) > 0, canForward: !!room.history && room.history.index < room.history.states.length - 1 };
  delete result.excludedThemeCards;
  delete result.excludedHospitalityCards;
  delete result.excludedExpertTokens;
  if (room.lobby) {
    result.lobby = lobbyView(room, seat);
    // A solo trial tester sees both hands; everyone else sees only their own.
    if (result.trialCombat && room.lobby.solo && !room.game?.trialMeeting) result.trialCombat={...result.trialCombat, deck:[]};
    else if (result.trialCombat) { const side=room.game?.trialMeeting ? room.game.trialMeeting.players.indexOf(controlledPlayer(room,seat)) : room.lobby.solo ? room.trialCombat.turn : room.lobby.seats.indexOf(seat); result.trialCombat={...result.trialCombat, deck:[], hands:result.trialCombat.hands.map((hand,i)=>i===side ? hand : hand.map(()=>'hidden')), played:result.trialCombat.played.map((card,i)=>i===side || !card ? card : 'hidden'), pendingRolls:result.trialCombat.pendingRolls?.map((roll,i)=>i===side || !roll ? roll : 'hidden' as unknown as typeof roll)}; }
    if (result.game?.helenLook?.source === 'caution' && room.game.helenLook?.cautionPlayers) {
      const {cautionPlayers, ...look}=room.game.helenLook;
      const color=controlledPlayer(room,seat);
      const selection=color && cautionPlayers[color];
      result.game.helenLook={...look, player:selection ? color : undefined, tokenId:selection?.tokenId || null, pendingPlayers:Object.keys(cautionPlayers) as PlayerColor[]};
    } else if (result.game?.helenLook && controlledPlayer(room,seat) !== (room.game.helenLook.player || room.game.activePlayer)) {
      const {tokenId, viewed, ...visibleLook}=result.game.helenLook;
      result.game.helenLook={...visibleLook, tokenId:null};
    }
    // Other seats see hand sizes, not cards, except in open play.
    const hidden=(player: Player): Player => ({...player,voyageHandCount:player.voyageHand?.length || 0,themeHandCount:player.themeHand?.length || 0,voyageHand:[],themeHand:[],priorityVoyage:undefined});
    if (result.game) result.game={...result.game,players:Object.fromEntries(Object.entries(result.game.players).map(([color,player])=>[color,room.openPlay || color===controlledPlayer(room,seat) ? player : hidden(player)]))};
  }
  // Helen fame (+150) shows only on the viewer's own hero; solo play, local rooms and the end screen show all.
  if (result.game?.players) {
    const own=room.lobby ? controlledPlayer(room,seat) : undefined, all=!room.lobby || room.lobby.solo || room.game.phase === 'complete' || !!room.game.endScreenVisible;
    result.game={...result.game,players:Object.fromEntries(Object.entries(result.game.players).map(([color,player])=>{
      const {exitHelenFame, ...visible}=player;
      return [color,{...visible,helenFame:all || color === own ? helenFame(room,color as PlayerColor) : 0}];
    }))};
  }
  if (!room.lobby && result.game?.helenLook?.source === 'caution' && room.game.helenLook?.cautionPlayers) {
    const {cautionPlayers, ...look}=room.game.helenLook;
    const color=respondingPlayer(room.game);
    result.game.helenLook={...look, tokenId:(color && cautionPlayers[color]?.tokenId) || null, pendingPlayers:Object.keys(cautionPlayers) as PlayerColor[]};
  }
  if (result.game?.insideInformation) {
    const pending=result.game.insideInformation;
    if (!room.lobby || controlledPlayer(room,seat)===pending.actor) result.game.insideInformation={...pending,themeHand:[...room.game.players[pending.target].themeHand],voyageHand:[...room.game.players[pending.target].voyageHand]};
  }
  if (result.game?.zeusResponse) {
    const {action, ignoreStorm, parent, ...visible}=result.game.zeusResponse;
    result.game.zeusResponse=visible as typeof result.game.zeusResponse;
  }
  const group=room.game?.stormGroup, color=room.lobby ? controlledPlayer(room,seat) : nextStormGroupPlayer(room.game);
  if (group?.intercept && result.game) result.game={...result.game,activePlayer:group.order[0],stormEncounter:group.players[group.order[0]]};
  else if (group?.leviathan && result.game && color !== group.order[0]) result.game={...result.game,activePlayer:group.order[0],stormEncounter:null};
  if (group && result.game && !(group.leviathan || group.intercept)) {
    // JSON persistence breaks the alias between stormEncounter and group.players.
    // Spectators still need the current group encounter rather than the stale copy.
    const visibleColor = color && group.players[color] ? color : group.players[group.activePlayer] ? group.activePlayer : group.order[0];
    if (visibleColor && group.players[visibleColor]) result.game={...result.game,activePlayer:visibleColor,stormEncounter:group.players[visibleColor]};
  } else if (group && color && group.players[color] && result.game) {
    result.game={...result.game,activePlayer:color,stormEncounter:group.players[color]};
  }
  return result;
}
/** A storm sweep waits to take its next step. */
export function sweepPending(room: Room) {
  return !room.game?.zeusResponse && (room.game?.stormGroup?.stage === 'sweeping' || ['sweeping','sweep-drop'].includes(room.game?.stormEncounter?.stage));
}
/** One step of a storm sweep. False when there is no step to take. */
export function sweepStep(room: Room) {
  if (room.game?.zeusResponse) return false;
  if (room.game?.stormGroup) {
    if (!stepStormGroup(room)) return false;
    if (room.game.stormGroup?.stage==='complete') { finishStormGroup(room); }
  } else {
    const wasSweeping=room.game?.stormEncounter?.stage==='sweeping';
    if (!stepStormSweep(room)) return false;
    if (wasSweeping) promoteSingleSweep(room);
    if (!room.game.stormEncounter && room.game.roundPhase==='voyage') handoffVoyage(room);
  }
  settleInterVoyageWindow(room);
  startSoloStormResponses(room);
  return true;
}
// Docked voyagers' leftover cards play out at once. A card that would move the storm
// waits for its player to press Burn, so storm movement always follows a visible action.
export function dockedVoyageRemains(room: Room) {
  const game=room.game;
  if (!game || game.roundPhase!=='voyage' || game.trialMeeting || game.seaRepair || game.interceptPlunder || game.helenLook || game.handoff) return false;
  if (game.stormEncounter || game.stormGroup || game.stormResponse || game.zeusResponse || game.soloStormResponse || game.beggingResponse || game.diceResponse || needsThemeDiscard(game)) return false;
  if (game.phase==='voyage' && game.voyageStage==='resolve' && game.players[game.activePlayer]?.encounterPalace && room.voyageInPlay[game.activePlayer]) return !voyageMovesStorm(room,{type:'discard-voyage'},false);
  const participants=turnOrder(game).filter(color=>game.players[color] && !game.players[color].voyageDone);
  return participants.length>0 && participants.every(color=>game.players[color].encounterPalace);
}
export function autoBurnStep(room: Room) {
  if (!dockedVoyageRemains(room)) return false;
  const game=room.game, active=game.activePlayer;
  if (game.phase==='end' && game.voyageFinish && !game.voyageFinish.confirmed) return finishVoyage(room);
  if (game.phase!=='voyage') return false;
  if (game.voyageStage==='select') {
    const color=turnOrder(game).find(c=>game.players[c] && !game.players[c].voyageDone && !game.voyageCommitted?.[c]);
    if (!color) return false;
    const hand=[...game.players[color].voyageHand].sort((a,b)=>(voyageCardPriority(a,game.players[color]) ?? Infinity)-(voyageCardPriority(b,game.players[color]) ?? Infinity));
    return !!hand[0] && commitVoyage(room,hand[0],color);
  }
  if (game.voyageStage!=='resolve' || !room.voyageInPlay[active] || !game.players[active]?.encounterPalace) return false;
  if (voyageMovesStorm(room,{type:'discard-voyage'},false)) return false;
  const stormBefore={...room.storm};
  if (!passVoyage(room)) return false;
  if (!game.doldrums && stormMoved(room,stormBefore) && createStormGroup(room,true)) { game.stormGroup.resumeHandoff=true; return true; }
  handoffVoyage(room);
  return true;
}
// In a solo game, other heroes holding Man Overboard may respond before a storm roll.
export function startSoloStormResponses(room: Room) {
  const game=room.game, group=game?.stormGroup;
  if (!room.lobby?.solo || !game || game.soloStormResponse || game.zeusResponse || game.stormResponse || (group && (group.stage!=='preparing' || group.leviathan || group.intercept))) return false;
  const targets=group ? group.order.filter(color=>group.players[color].stage==='roll' && !group.players[color].source && !group.players[color].soloResponsesStarted) : game.stormEncounter && !game.stormEncounter.source && game.stormEncounter.stage==='roll' && !game.stormEncounter.soloResponsesStarted ? [game.activePlayer] : [];
  if (!targets.length) return false;
  for (const color of targets) (group ? group.players[color] : game.stormEncounter).soloResponsesStarted=true;
  const players=holders(room,card=>isThemeCard(card,'man-overboard')).filter(color=>targets.some(target=>target!==color));
  if (players.length) game.soloStormResponse={players,passed:[],target:targets[0],targets};
  return true;
}
/** What the caller does with the result of an action. */
export interface ActionSession {
  room: Room;
  seat?: Seat;
  /** The player's connection: admin settings, and private replies (Helen reveals). */
  client: { adminMode?: boolean; ignoreStorm?: boolean; send(data: string): void };
  /** Development tools are on: all-bot demo games may start. */
  devTools?: boolean;
  /** The action changed the room. reset: clients must replace their whole view. */
  commit(reset?: boolean): void;
  /** A storm sweep may now take its next step. */
  scheduleSweep(): void;
  /** A storm sweep that waits must not run (the room was replaced). */
  cancelSweep(): void;
  save(): void;
  broadcast(): void;
  /** An action that threw. Without it the error goes to the console. */
  error?(err: unknown, action: RoomAction): void;
}
export interface Resumed { actor: PlayerColor; ignoreStorm: boolean; beggingChecked?: boolean }
/** What one game action needs to resolve. */
interface ActionContext { room: Room; a: RoomAction; actor: PlayerColor; admin: boolean; ignoreStorm: boolean; hostBeginning: boolean; session: ActionSession }
// false rejects the action; 'replied' means the handler already answered the socket.
type ActionResult = boolean | 'replied';
const adminOnly = (handler: (c: ActionContext) => ActionResult) => (c: ActionContext): ActionResult => c.admin ? handler(c) : false;
const scheduled = (handler: (c: ActionContext) => boolean) => (c: ActionContext) => { if (!handler(c)) return false; c.session.scheduleSweep(); return true; };
/** Ordinary game actions, after response windows and turn checks have passed. */
const gameActions: Record<string, (c: ActionContext) => ActionResult> = {
  'begin-game': ({room,hostBeginning}) => (!room.lobby || hostBeginning) && beginGame(room),
  'finish-starting-cargo': ({room}) => finishStartingCargo(room),
  'finish-helen-year': ({room}) => finishHelenYear(room),
  'finish-pre-voyage': ({room}) => finishPreVoyage(room),
  'finish-inter-voyage': ({room}) => finishInterVoyage(room),
  'skip-inter-voyage': ({room}) => skipInterVoyage(room),
  'accept-handoff': ({room}) => acceptHandoff(room),
  'discard-excess-theme': ({room,a}) => discardArrivalTheme(room,a.index),
  'discard-excess-themes': ({room,a}) => discardArrivalThemes(room,a.cards),
  'reorder-hand': ({room,a}) => reorderHand(room,a.kind,a.from,a.to),
  'admin-draw-hand': adminOnly(({room,a}) => adminDrawHand(room,a.kind)),
  'admin-draw-hospitality': adminOnly(({room}) => adminDrawHospitality(room)),
  'play-theme': ({room,a}) => {
    if (!scheduledTheme(room,a.path) || !playThemeCard(room,room.game.activePlayer,a.path,a.palaceId)) return false;
    continueAfterVoyageCard(room);
    return true;
  },
  // Man Overboard resolves before turn checks, so it never reaches this table.
  ...Object.fromEntries(Object.entries(targetedCardActions).filter(([type])=>type!=='play-man-overboard').map(([type,play]) => [type, ({room,actor,a}: ActionContext) => play(room,actor,a)])),
  'play-divine-patroness': scheduled(({room,actor,a}) => playDivinePatroness(room,actor,a.path,a.value)),
  'pay-alliance-card': ({room,a}) => isThemePlayable(a.path) && payAllianceCard(room,a.path,a.giftIds,a.tokenId,a.selections),
  'undo-alliance-payment': ({room,a}) => undoAlliancePayment(room,a.path),
  'take-inside-information': ({room,actor,a}) => takeInsideInformation(room,actor,a.index),
  // Sea God's chosen palace ends the voyage at once, without a separate arrival step.
  'choose-sea-god-palace': scheduled(({room,a}) => {
    const swept=room.game.stormEncounter?.stage==='sweep-choice';
    if (!chooseSeaGodPalace(room,a.palaceId) || (!swept && !beginStormSweep(room))) return false;
    if (room.game.stormEncounter?.stage === 'arrival' && !(room.game.phase === 'paris' && room.game.initialParisStorm)) completeStormArrival(room);
    return true;
  }),
  'roll-storm': ({room,admin}) => rollStorm(room, randomInt, admin),
  'admin-adjust-storm-die': adminOnly(({room,a}) => adjustStormDie(room,a.index)),
  'admin-adjust-palace-die': adminOnly(({room,a}) => adjustPalaceDie(room,a.index)),
  'admin-reroll-palace-dice': adminOnly(({room}) => rerollPalaceDice(room)),
  'advance-storm': ({room}) => advanceStorm(room),
  'finish-storm-cargo': scheduled(({room}) => finishStormCargo(room) && (room.game.stormEncounter?.stage === 'shipwreck' || beginStormSweep(room))),
  'finish-shipwreck': ({room}) => finishShipwreck(room),
  'finish-storm': scheduled(({room}) => beginStormSweep(room)),
  'finish-storm-arrival': ({room}) => completeStormArrival(room),
  'admin-set-palace-status': adminOnly(({room,a}) => setPalaceStatus(room,a.palaceId,a.status,a.color,a.enabled)),
  'admin-add-palace-gift': adminOnly(({room,a}) => addPalaceGift(room,a.palaceId)),
  'admin-set-phase': adminOnly(({room,a}) => adminSetPhase(room,a.phase,a.step)),
  'draw-arrival-themes': ({room}) => drawArrivalThemes(room),
  'finish-upkeep': ({room,actor}) => !!actor && finishUpkeep(room,actor),
  'trade-upkeep-gift': ({room,actor,a}) => !!actor && tradeUpkeepGift(room,a.id,a.palaceId,actor),
  'propose-upkeep-trade': ({room,actor,a}) => !!actor && proposeUpkeepTrade(room,actor,a.offer),
  'answer-upkeep-trade': ({room,actor,a}) => !!actor && answerUpkeepTrade(room,actor,a.choice === 'accept'),
  'cancel-upkeep-trade': ({room,actor}) => !!actor && cancelUpkeepTrade(room,actor),
  'stack-gifts': ({room,actor,a}) => stackGifts(room,a.id,a.targetId,actor),
  'split-gift': ({room,actor,a}) => splitGift(room,a.id,actor),
  'auto-merge-gifts': ({room}) => autoMergeStaging(room),
  'move-all-upkeep-gifts': ({room,actor,a}) => moveAllUpkeepGifts(room,a.palaceId,a.choice,actor),
  'move-upkeep-gift': ({room,actor,a}) => moveUpkeepGift(room,a.id,a.slot,actor),
  'flip-upkeep-gift': ({room,actor,a}) => typeof a.id === 'string' && flipUpkeepGift(room,a.id,actor),
  'admin-move-ship': adminOnly(({room,a}) => { if (!validPosition(a)) return false; const color=room.game?.activePlayer || playerShip, destination=adminShipDestination(room,color,a); if (!destination) return false; room.pieces[color]=destination; return true; }),
  'admin-move-storm': adminOnly(({room,a}) => { if (!validPosition(a)) return false; room.storm=nearestSite(a,stormSites); return true; }),
  'commit-voyage': ({room,actor,a}) => commitVoyage(room,a.path ?? room.voyageInPlay[actor],actor),
  // A hero who sits this voyage out (Delay) has no Voyage card to choose or turn.
  'rotate-voyage': ({room,actor,a}) => !sittingOut(room.game,actor) && rotateVoyage(room,actor,a.rotation),
  'play-voyage': ({room,actor,a}) => typeof a.path === 'string' && !sittingOut(room.game,actor) && playVoyage(room,a.path,actor),
  'choose-storm-order': ({room,a,ignoreStorm}) => !room.game.players[room.game.activePlayer].encounterPalace && stormOrderMove(room,a,ignoreStorm),
  'discard-voyage': ({room}) => !voyageSkipBlocked(room,room.game.activePlayer) && passVoyage(room),
  'move-ship': ({room,a,ignoreStorm}) => {
    const color=room.game.activePlayer || playerShip;
    if (a.ship !== color || !canMoveShip(room) || typeof a.node !== 'string') return false;
    const destination=destinationFor(room,color,a.node);
    if (!destination) return false;
    moveVoyage(room,destination,ignoreStorm); return true;
  },
  // The drawn hospitality card stays on screen until the player chooses to draw gifts.
  'choose-palace-action': ({room,a}) => choosePalaceAction(room,a.choice),
  'roll-diplomacy': ({room,a}) => rollDiplomacy(room,a.giftIds,undefined,a.selections),
  'finish-diplomacy': ({room}) => finishDiplomacy(room),
  'roll-sack': ({room,a}) => rollSack(room,randomInt,a.giftIds ?? []),
  'draw-sack-gifts': ({room}) => drawSackGifts(room),
  'load-sack-damage': ({room}) => loadSackDamage(room),
  'finish-sack': ({room}) => finishSack(room),
  'leave-sack-sea-peoples': ({room,a}) => typeof a.id === 'string' && leaveSackSeaPeoples(room,a.id),
  'reclaim-sack-sea-peoples': ({room,a}) => typeof a.id === 'string' && reclaimSackSeaPeoples(room,a.id),
  'draw-hospitality': ({room}) => drawHospitality(room),
  'roll-warrior-poet': ({room}) => rollWarriorPoet(room),
  'choose-hostage': ({room,a}) => chooseHostage(room,a.choice),
  'pay-hostage': ({room,a}) => payHostage(room,a.giftIds),
  'apply-hostage-damage': ({room}) => applyHostageDamage(room),
  'roll-waylaid': ({room}) => rollWaylaid(room),
  'apply-waylaid-damage': ({room}) => applyWaylaidDamage(room),
  'draw-hospitality-gifts': ({room}) => drawHospitalityGifts(room),
  'depart-port': ({room}) => departPort(room),
  'finish-loading-gifts': ({room}) => finishLoadingGifts(room),
  'resolve-hospitality': ({room,a}) => resolveVariable(room,a.value),
  // Reveals are private to the requesting seat.
  'reveal-helens': ({room,a,session}) => {
    const reveal=revealHelens(room,a.palaceId,a.side); if(!reveal) return false;
    session.save(); session.client.send(JSON.stringify({type:'helen-reveal',reveal,palaceId:a.palaceId})); return 'replied';
  },
  'look-at-helen': ({room,a,session,actor}) => {
    const reveal=lookAtHelen(room,a.tokenId,actor); if(!reveal) return false;
    session.save(); session.client.send(JSON.stringify({type:'helen-look-reveal',reveal})); session.broadcast(); return 'replied';
  },
  'select-escape-helen': ({room,a}) => selectEscapeHelen(room,a.tokenId),
  'finish-helen-look': ({room,actor}) => finishHelenLookAndContinue(room,actor),
  'preview-oracle-payment': ({room,actor,a}) => {
    if (room.game.phase !== 'hospitality' || room.game.encounterStep !== 'oracle' || room.game.helenLook || !Array.isArray(a.giftIds) || !selectedPaymentReferences(room.game.players[actor].cargo,a.giftIds,true)) return false;
    room.game.oraclePaymentPreview=[...a.giftIds]; return true;
  },
  'choose-oracle': ({room,a}) => chooseOracle(room,a.choice,a.giftIds),
  'use-fugitive-diviner': ({room}) => useFugitiveDiviner(room),
  'redeem-phantom': ({room,a}) => redeemPhantom(room,a.tokenId),
  'swap-helens': ({room}) => swapHelens(room),
  'finish-helen': ({room,a}) => finishHelen(room,a.swap === true),
  'finish-encounter': ({room}) => finishEncounterAndContinue(room,'oracle'),
  'finish-helen-and-continue': ({room}) => finishEncounterAndContinue(room,'helen'),
  'dedicate-gift': ({room,a}) => dedicateGift(room,a.giftIds),
  'exchange-elite-merchant': ({room,a}) => exchangeEliteMerchant(room,a.cards,a.giftIds),
  'finish-elite-merchant': ({room}) => finishEliteMerchant(room),
  'choose-kothars-gift': ({room,a}) => chooseKotharsGift(room,a.choice),
  'use-asaminthos': ({room}) => useAsaminthos(room),
  'choose-useful-contact': ({room,a}) => chooseUsefulContact(room,a.choice),
  'finish-hospitality': ({room}) => finishHospitality(room),
  'restart-game': ({room}) => { if (room.game.phase !== 'complete') return false; resetRoom(room); return true; },
  'select-sea-repair': ({room,actor,a}) => selectSeaRepair(room,actor,a.damageId),
  'finish-sea-repair': ({room,actor}) => finishSeaRepair(room,actor),
  'repair-ship': ({room,a}) => repairShip(room,a.damageId),
  'draw-repair-delay': ({room}) => drawRepairDelay(room),
  'repair-with-rope': ({room,a}) => repairWithRope(room,a.id,a.targetId),
  'next-turn': ({room}) => nextTurn(room),
  'finish-voyage': ({room}) => finishVoyage(room),
  'finish-intercept-plunder': ({room,a}) => finishInterceptPlunder(room,a.giftIds),
  'transfer-cargo': ({room,a}) => cargoLoading(room) && transferCargo(room,a.direction),
  'move-cargo': ({room,a}) => typeof a.id === 'string' && moveCargo(room,a.id,a.slot,cargoLoading(room)),
  'flip-cargo': ({room,a}) => typeof a.id === 'string' && flipCargo(room,a.id,cargoLoading(room)),
  'set-gift-lock': ({room,a}) => {
    if (typeof a.enabled !== 'boolean') return false;
    room.giftLock = a.enabled; if (a.enabled) for (const gift of Object.values(room.boardGifts)) Object.assign(gift, nearestSite(gift));
    return true;
  },
  'move-storm': ({room,a}) => { if (!validPosition(a)) return false; room.storm = nearestSite(a, stormSites); return true; },
  'place-gift': ({room,a}) => {
    if (!validPosition(a) || typeof a.front !== 'string' || typeof a.back !== 'string') return false;
    const deck = room.decks.gifts; const top = deck.draw.at(-1);
    if (!top || top.front !== a.front || top.back !== a.back || deck.faceUp !== a.faceUp) return false;
    deck.draw.pop(); const pos = room.giftLock ? nearestSite(a) : {x:a.x,y:a.y}; room.boardGifts[newId()] = { ...top, ...pos, faceUp: deck.faceUp }; deck.faceUp = false;
    return true;
  },
  'move-gift': ({room,a}) => {
    if (!validPosition(a) || typeof a.id !== 'string' || !Object.hasOwn(room.boardGifts, a.id)) return false;
    Object.assign(room.boardGifts[a.id], room.giftLock ? nearestSite(a) : {x:a.x,y:a.y}); return true;
  },
  'flip': ({room,a}) => {
    if (a.deck === 'hospitality' || String(a.deck).startsWith('voyage-') || !Object.hasOwn(room.decks, a.deck) || !room.decks[a.deck].draw.length) return false;
    room.decks[a.deck].faceUp = !room.decks[a.deck].faceUp; return true;
  },
  'roll': ({room}) => { room.log.unshift(`Rolled ${1 + randomInt(6)}`); room.log = room.log.slice(0,20); return true; },
};
// Actions allowed while a ship is in a storm encounter.
const stormEncounterActions=['set-admin-mode','roll-storm','admin-adjust-storm-die','advance-storm','finish-storm-cargo','finish-storm','finish-storm-arrival','finish-shipwreck','move-cargo','transfer-cargo','flip-cargo','repair-with-rope','stack-gifts','split-gift','auto-merge-gifts','play-theme','play-dice-theme','choose-sea-god-palace','admin-set-palace-status','admin-add-palace-gift','reorder-hand','admin-draw-hand','admin-draw-hospitality'];
const parisActions=['transfer-cargo','move-cargo','flip-cargo','repair-with-rope','stack-gifts','split-gift','auto-merge-gifts','finish-starting-cargo','play-starting-master-shipwork','play-theme','pass-zeus-response','cancel-with-zeus','continue-zeus-cancellation'];
const upkeepTradeActions=['finish-upkeep','trade-upkeep-gift','propose-upkeep-trade','answer-upkeep-trade','cancel-upkeep-trade','move-upkeep-gift','move-all-upkeep-gifts','flip-upkeep-gift','stack-gifts','split-gift'];
const helenLookActions=['look-at-helen','select-escape-helen','finish-helen-look'];
// The intercepting player loads displaced gifts before Voyage card play resumes.
const interceptPlunderActions=['transfer-cargo','move-cargo','flip-cargo','repair-with-rope','stack-gifts','split-gift','auto-merge-gifts','finish-intercept-plunder','reorder-hand'];
// Actions after which a shrunken hand or finished voyage does not hand off automatically.
const noHandoffActions=['select-sea-repair','finish-sea-repair','begin-game','finish-starting-cargo','commit-voyage','accept-handoff','finish-upkeep','trade-upkeep-gift','propose-upkeep-trade','answer-upkeep-trade','cancel-upkeep-trade','finish-helen-year','finish-pre-voyage','finish-inter-voyage','skip-inter-voyage','restart-game','finish-voyage'];

/** Check one action from a seat and apply it. A rejected action does not call session.commit. */
export function processAction(session: ActionSession, a: RoomAction, resumed?: Resumed): void {
  const {room, seat, client: socket} = session;
  const isHost = () => !room.lobby || seat === room.lobby.seats[0];
  // Every accepted action first puts the inter-voyage window back on a hero who can act.
  const commit = (reset=false) => { settleInterVoyageWindow(room); session.commit(reset); };
  const processMessage = (next: RoomAction, again?: Resumed) => processAction(session, next, again);
  try {
    const hadDice=diceScheduleAvailable(room.game);
    if (a.type === 'toggle-end-screen') {
      if (!isHost() || !room.game || (room.lobby && !room.lobby.started)) return;
      const visible=room.game.endScreenVisible ?? room.game.phase === 'complete';
      if (visible && room.game.phase !== 'complete') delete room.game.endScreenVisible;
      else room.game.endScreenVisible=!visible;
      commit(); return;
    }
    if (a.type === 'set-disable-trial-combat') {
      if (!isHost() || !room.game || typeof a.enabled !== 'boolean') return;
      room.disableTrialCombat=a.enabled;
      if (a.enabled && room.game.trialMeeting?.stage === 'choice') { room.game.trialMeeting.others=[]; resumeTrialMeeting(room); }
      commit(); return;
    }
    if (a.type === 'set-advanced-trial-combat') {
      if (!isHost() || !room.game || typeof a.enabled !== 'boolean') return;
      room.advancedTrialCombat=a.enabled;
      commit(); return;
    }
    if (a.type === 'set-open-play') {
      if (!isHost() || !room.game || typeof a.enabled !== 'boolean') return;
      room.openPlay=a.enabled;
      commit(); return;
    }
    if (a.type === 'set-cyprus-one-region') {
      if (!isHost() || !room.game || typeof a.enabled !== 'boolean') return;
      room.game.cyprusOneRegion=a.enabled;
      commit(); return;
    }
    if (a.type === 'set-trail-clearing') {
      if (!isHost() || !room.game || !['season','never'].includes(a.choice)) return;
      room.trailClearing=a.choice as 'season' | 'never'; commit(); return;
    }
    if (a.type === 'configure-game') {
      const c=a.configuration;
      if (c && c.simpleVoyage !== undefined && typeof c.simpleVoyage !== 'boolean') return;
      if (c && c.asyncEncounters !== undefined && typeof c.asyncEncounters !== 'boolean') return;
      if (!isHost() || !room.game || !c || !(['trade','voyage','encounter','helen','themes','trial'] as const).every(key => typeof c[key] === 'boolean') || (!c.trial && !c.trade && !c.voyage) || (c.encounter && !c.voyage) || (c.trial && (c.trade || c.voyage || c.encounter))) return;
      session.cancelSweep();
      room.gameConfiguration={...c}; room.disableTrade=!c.trade; room.disableHelens=!c.helen;
      resetRoom(room,true); commit(true); return;
    }
    if (a.type === 'exclude-implemented-themes' && typeof a.enabled === 'boolean') {
      if (!room.game || !isHost()) return;
      setExcludeImplementedThemes(room,a.enabled);
      if (room.gameConfiguration?.themes === false) room.decks.theme={draw:[],discard:[]};
      commit(); return;
    }
    // Seats keep their lobby colors until every hero is chosen.
    const applyHeroes=()=>{
      const selection=room.lobby?.heroSelection;
      if (!selection || currentPicker(selection) !== undefined) return false;
      room.lobby!.seats.forEach((s,i)=>{ s.color=selection.picks[i]!; });
      delete room.lobby!.heroSelection;
      return true;
    };
    if (room.lobby && !room.lobby.started) {
      if (a.type === 'rename-player') {
        if (!seat || typeof a.name !== 'string') return;
        const name=a.name.trim().slice(0,24);
        if (!name || name === seat.name) return;
        seat.name=name; commit(); return;
      }
      const launch=()=>{
        room.lobby!.started=true;
        if (room.lobby!.mode === 'trial') { room.gameConfiguration={trade:false,voyage:false,encounter:false,helen:false,themes:false,trial:true}; room.trialCombat=createTrial(catalog.combat); }
        initialize(room);
        if (room.lobby!.mode === 'trial') beginGame(room);
        commit();
      };
      if(a.type!=='start-game' || seat !== room.lobby.seats[0]) return;
      // Trial rooms start with two seats, or as a solo test where one seat plays both combatants.
      if (room.lobby.mode === 'trial' && (a.soloCount === undefined ? room.lobby.seats.length !== 2 : a.soloCount !== 2)) return;
      // A game against bots: the host plays seat 1 and the server plays the others. autoplay also gives the host seat to a bot.
      // bots is a count or a list of bot settings. A demo (autoplay) gives the host seat to a bot too, and the host watches.
      if (a.bots !== undefined) {
        const count = Array.isArray(a.bots) ? a.bots.length : a.bots;
        if (room.lobby.mode === 'trial' || a.soloCount !== undefined || !Number.isInteger(count) || count < 1 || count > 3 || room.lobby.seats.length !== 1) return;
        if (a.autoplay === true && !session.devTools) return;
        const configs = Array.isArray(a.bots) ? a.bots.map(normalizeBotConfig) : Array.from({length:count}, defaultBotConfig);
        configs.forEach((botConfig,i)=>room.lobby!.seats.push({color:colors[i+1],name:`Bot ${i+1}`,token:newToken(),bot:true,botConfig}));
        // Demo games (every seat a bot) are a development tool.
        if (a.autoplay === true) { Object.assign(room.lobby.seats[0],{bot:true,botConfig:normalizeBotConfig(a.hostBot)}); room.lobby.demo=true; }
        // heroes[i]: the hero seat i's bot picks when it is still free (the Bot lab sets them).
        if (Array.isArray(a.heroes)) room.lobby.seats.forEach((seat,i)=>{ const hero=a.heroes![i]; if (seat.bot && typeof hero === 'string' && /^[a-z]{1,16}$/.test(hero)) seat.botHero=hero as PlayerColor; });
        const delay=normalizeBotDelay(a.botDelay);
        if (delay !== undefined) room.lobby.botDelay=delay;
      }
      if (a.soloCount !== undefined) {
        if (!Number.isInteger(a.soloCount) || a.soloCount < 2 || a.soloCount > 4 || room.lobby.seats.length !== 1) return;
        room.lobby.solo=true;
        for (let i=1; i<a.soloCount; i++) room.lobby.seats.push({color:colors[i],name:`Player ${i+1}`,token:newToken()});
      }
      if (room.lobby.solo && room.lobby.mode === 'trial') {
        // Solo trial heroes are fixed.
        const heroes: PlayerColor[]=({1:['yellow'],2:['yellow','green'],3:['blue','red','yellow']} as Record<number,PlayerColor[]>)[room.lobby.seats.length] || colors;
        room.lobby.seats.forEach((s,i)=>{ s.color=heroes[i]; });
      } else if (room.lobby.mode === 'trial') shuffleHeroes(room, room.lobby.seats);
      else {
        // Each seat rolls a 2d6 differential; heroes are chosen from the highest roll down.
        // The game opens on the hero selection, with the seats' lobby colors as placeholders.
        room.lobby.heroSelection=startHeroSelection(room.lobby.seats.length,randomInt);
        applyHeroes();
      }
      launch(); return;
    }
    if (room.lobby?.heroSelection) {
      // Nothing else happens until every seat has a hero. A solo host picks for each seat in turn.
      // 'random' takes any hero that is still free.
      const free=availableHeroes(room.lobby.heroSelection);
      if (a.type !== 'pick-hero' || !seat || !pickHero(room.lobby.heroSelection,room.lobby.solo ? currentPicker(room.lobby.heroSelection) ?? -1 : room.lobby.seats.indexOf(seat),a.hero === 'random' && free.length ? free[randomInt(free.length)] : a.hero)) return;
      // The placeholder game is replaced by one for the chosen heroes, which starts at once (Paris setup).
      if (applyHeroes()) { resetRoom(room,true); beginGame(room); commit(true); } else commit();
      return;
    }
    if (room.lobby?.mode === 'trial') {
      // Resetting a trial-only room deals a fresh combat with the same two players.
      if (a.type === 'reset-game') { if (seat !== room.lobby.seats[0]) return; room.trialCombat=createTrial(catalog.combat); commit(true); return; }
      const solo=!!room.lobby.solo && seat === room.lobby.seats[0];
      const pick=(a as {side?:unknown}).side;
      const side=solo ? (pick === 0 || pick === 1 ? pick : room.trialCombat?.turn ?? -1) : room.lobby.seats.indexOf(seat);
      if (side >= 0 && room.trialCombat && actTrial(room.trialCombat,side,a.type,room.lobby.seats.map(s=>s.name),a.path,solo)) { settleTrialFame(room,room.lobby.seats.map(s=>s.color)); commit(); }
      return;
    }
    if (a.type === 'reset-game') {
      if (!room.lobby || seat !== room.lobby.seats[0]) return;
      session.cancelSweep();
      resetRoom(room,true); commit(true); return;
    }
    const game=room.game;
    if (a.type === 'solo-move-ship' && socket.adminMode && room.lobby?.solo && seat === room.lobby.seats[0] && a.ship && room.pieces[a.ship] && game.playerOrder?.includes(a.ship as PlayerColor) && validPosition(a)) { const destination=adminShipDestination(room,a.ship,a); if (!destination) return; room.pieces[a.ship]=destination; commit(); return; }
    if (a.type === 'admin-move-helen') { if (!socket.adminMode || !adminMoveHelen(room,a.id,a.palaceId)) return; commit(); return; }
    if (game.phase === 'paris' && !parisActions.includes(a.type) && !(game.stormEncounter && stormEncounterActions.includes(a.type))) return;
    if (game.startingMasterShipwork && a.type === 'play-theme' && a.path === game.startingMasterShipwork) return;
    if (['admin-cycle-season','admin-cycle-player'].includes(a.type)) {
      if (!socket.adminMode) return;
      if (!(a.type==='admin-cycle-season' ? adminCycleSeason(room) : adminCyclePlayer(room))) return;
      syncExpertHospitality(room);
      commit(); return;
    }
    const actingPlayer = resumed?.actor || (room.lobby ? controlledPlayer(room,seat) : respondingPlayer(game));
    if (actingPlayer && game.players[actingPlayer]?.exitedBoard) return;
    if (game.seaRepair && !['select-sea-repair','finish-sea-repair'].includes(a.type)) return;
    if (game.zeusResponse?.acknowledgment && !resumed && a.type !== 'continue-zeus-cancellation') return;
    if (game.stormResponse?.playedCard && !resumed && a.type !== 'continue-storm-card') return;
    if (game.arrivalDrawsPending && !['draw-arrival-themes','discard-excess-theme','discard-excess-themes'].includes(a.type)) return;
    // Completed multiplayer voyages can be acknowledged and resolved independently.
    if (actingPlayer && room.lobby && !room.lobby.solo && a.type === 'finish-voyage' && game.players[actingPlayer]?.voyageFinishPending) {
      if (finishVoyage(room,actingPlayer)) commit();
      return;
    }
    if (game.trialMeeting) {
      const meeting=game.trialMeeting;
      if (!actingPlayer || !meeting.players.includes(actingPlayer)) return;
      // Rooms saved before the challenge step had a 'hidden' step in its place.
      if ((meeting.stage as string) === 'hidden') meeting.stage='challenge';
      if (meeting.stage === 'choice' && a.type === 'trial-meeting-choice' && ['yes','no'].includes(a.choice) && !meeting.declined.includes(actingPlayer)) {
        // The challenged hero answers before the combat begins.
        if (a.choice === 'yes') { meeting.stage='challenge'; meeting.challenger=actingPlayer; }
        else { meeting.declined.push(actingPlayer); if (meeting.declined.length===2) resumeTrialMeeting(room); }
      } else if (meeting.stage === 'challenge' && a.type === 'trial-challenge-response' && ['accept','decline','hidden'].includes(a.choice)) {
        const challenger=meeting.challenger, target=meeting.players.find(color=>color!==challenger)!;
        if (!challenger || actingPlayer !== target) return;
        if (a.choice === 'accept') startTrialCombat(room,challenger,target);
        else if (a.choice === 'decline') {
          // Declining gives the challenger one fame token and uses their one challenge against this hero.
          (game.trialChallenges ??= []).push(challengeKey(challenger,target));
          giveFameToken(game,target,challenger);
          delete meeting.challenger; resumeTrialMeeting(room);
        } else {
          // Hidden avoids the combat without using the challenger's one challenge against this hero.
          const hand=game.players[target].themeHand, index=hand.findIndex(card=>isThemeCard(card,'hidden'));
          if (index<0) return;
          room.decks.theme.discard.push(...hand.splice(index,1));
          delete meeting.challenger; resumeTrialMeeting(room);
        }
      } else if (meeting.stage === 'combat' && meeting.simple) {
        const simple=meeting.simple;
        if (a.type === 'play-dice-theme' && !simple.result) { if (!playDiceTheme(room,actingPlayer,a.path,a.target,a.index,a.delta)) return; }
        else if (a.type === 'trial-done' && !simple.result) { if (!confirmSimpleTrial(room,actingPlayer)) return; }
        else if (a.type === 'trial-continue' && simple.result) {
          // The winner may load the loser's gifts and Helen before the voyage resumes.
          const victor=simple.result.winner, loser=meeting.players.find(color=>color!==victor)!;
          delete meeting.simple;
          if (victor && hasTrialSpoils(game,victor,loser)) { meeting.stage='spoils'; meeting.winner=victor; }
          else resumeTrialMeeting(room);
        } else return;
      } else if (meeting.stage === 'combat' && room.trialCombat) {
        const side=meeting.players.indexOf(actingPlayer);
        if (a.type === 'trial-continue' && room.trialCombat.outcome) {
          // The winner may load the loser's gifts and Helen before the voyage resumes.
          const winner=room.trialCombat.winner, victor=winner === 0 || winner === 1 ? meeting.players[winner] : null;
          if (victor && hasTrialSpoils(game,victor,meeting.players[1-winner])) { meeting.stage='spoils'; meeting.winner=victor; delete room.trialCombat; }
          else if (room.trialCombat.lineage) { delete room.trialCombat; startLineage(room); if (meeting.lineageDone!.length===2) resumeTrialMeeting(room); }
          else resumeTrialMeeting(room);
        }
        else if (actTrial(room.trialCombat,side,a.type,meeting.players.map(color=>room.lobby?.seats.find(seat=>seat.color===color)?.name || color),a.path)) { meeting.turn=room.trialCombat.turn; settleTrialFame(room); }
        else return;
      } else if (meeting.stage === 'lineage') {
        if (a.type === 'trial-take-spoil' && typeof a.id === 'string') { if (!takeLineageGift(room,actingPlayer,a.id)) return; }
        else if (a.type === 'trial-finish-spoils' && !meeting.lineageDone!.includes(actingPlayer)) meeting.lineageDone!.push(actingPlayer);
        else return;
        if (meeting.lineageDone!.length===2) { delete meeting.lineageDone; resumeTrialMeeting(room); }
      } else if (meeting.stage === 'spoils') {
        if (actingPlayer !== meeting.winner) return;
        if (a.type === 'trial-take-spoil' && typeof a.id === 'string') { if (!takeTrialSpoil(room,a.id)) return; }
        else if (a.type === 'trial-finish-spoils') { delete meeting.winner; resumeTrialMeeting(room); }
        else return;
      } else return;
      session.scheduleSweep(); commit(); return;
    }

    if (a.type === 'play-starting-master-shipwork') {
      if (actingPlayer !== 'yellow' || !playStartingMasterShipwork(room)) return;
      commit(); return;
    }
    if (a.type === 'finish-helen-year' && room.lobby && !room.lobby.solo) {
      if (actingPlayer && finishHelenYear(room,actingPlayer)) commit();
      return;
    }
    // Players can draw independently once the encounter round begins.
    if (actingPlayer && actingPlayer !== game.activePlayer && game.roundPhase === 'encounter' && (a.type === 'draw-arrival-themes' || a.type === 'discard-excess-theme' || a.type === 'discard-excess-themes')) {
      const ok = a.type === 'draw-arrival-themes' ? drawArrivalThemes(room, actingPlayer) : a.type === 'discard-excess-themes' ? discardArrivalThemes(room, a.cards, actingPlayer) : discardArrivalTheme(room, a.index, actingPlayer);
      if (ok) commit();
      return;
    }
    if (game?.zeusResponse && !resumed && !['pass-zeus-response','cancel-with-zeus','cancel-with-pirate-ally','play-theme','continue-zeus-cancellation'].includes(a.type)) return;
    const zeus=game.zeusResponse;
    if (zeus && (!resumed || ['cancel-with-zeus','cancel-with-pirate-ally'].includes(a.type))) {
      if (!awaitingResponse(zeus,actingPlayer)) return;
      if (zeus.acknowledgment) {
        if (a.type !== 'continue-zeus-cancellation') return;
        if (zeus.parent) {
          const parent=zeus.parent;
          parent.players=parent.players.filter(color=>availableResponse(room,color,parent).length);
          parent.passed=parent.passed.filter(color=>parent.players.includes(color));
          if (parent.players.every(color=>parent.passed.includes(color))) {
            if (parent.parent) game.zeusResponse=parent.parent; else delete game.zeusResponse;
            processMessage(parent.action,{actor:parent.actor,ignoreStorm:parent.ignoreStorm}); commit(); return;
          }
          game.zeusResponse=parent;
        } else delete game.zeusResponse;
        if (!game.zeusResponse) continueAfterVoyageCard(room);
        session.scheduleSweep();
      } else if (a.type==='pass-zeus-response') {
        zeus.passed.push(actingPlayer);
        if (zeus.passed.length===zeus.players.length) {
          if (zeus.parent) game.zeusResponse=zeus.parent; else delete game.zeusResponse;
          // Every hero declined to cancel this alliance card; taking it back and playing it again does not ask again.
          if (['play-theme','pay-alliance-card'].includes(zeus.action.type) && allianceCard(zeus.action.path) && game.diplomacy) (game.diplomacy.zeusDeclined ??= []).push(zeus.action.path);
          processMessage(zeus.action,{actor:zeus.actor,ignoreStorm:zeus.ignoreStorm}); commit(); return;
        }
      } else if (a.type==='cancel-with-zeus' || a.type==='cancel-with-pirate-ally' || (a.type==='play-theme' && isThemeCard(a.path,'will-of-zeus'))) {
        const available=a.type==='cancel-with-pirate-ally' ? availablePirateAlly(room,actingPlayer,zeus) : availableZeus(room,actingPlayer,zeus), path=a.path || available[0];
        if (!path || !available.includes(path)) return;
        if (!resumed) {
          // Another Will of Zeus can cancel this one.
          const players=turnOrder(game).filter(color=>color!==actingPlayer && availableZeus(room,color,zeus).length);
          if (players.length) {
            game.zeusResponse={players,passed:[],actor:actingPlayer,action:{type:a.type==='cancel-with-pirate-ally' ? 'cancel-with-pirate-ally' : 'cancel-with-zeus',path},card:path,ignoreStorm:false,parent:zeus};
            commit(); return;
          }
        }
        if (!cancelThemeWithZeus(room,zeus.actor,zeus.card,actingPlayer,path)) return;
        if (a.type !== 'cancel-with-pirate-ally') {
          game.zeusResponse={players:[zeus.actor],passed:[],actor:actingPlayer,action:{type:'continue-zeus-cancellation'},card:path,ignoreStorm:false,parent:zeus.parent,acknowledgment:true};
          commit(); return;
        }
        if (zeus.parent) {
          const parent=zeus.parent;
          parent.players=parent.players.filter(color=>availableResponse(room,color,parent).length);
          parent.passed=parent.passed.filter(color=>parent.players.includes(color));
          if (parent.players.every(color=>parent.passed.includes(color))) {
            if (parent.parent) game.zeusResponse=parent.parent; else delete game.zeusResponse;
            processMessage(parent.action,{actor:parent.actor,ignoreStorm:parent.ignoreStorm}); commit(); return;
          }
          game.zeusResponse=parent;
        } else delete game.zeusResponse;
        if (!game.zeusResponse) continueAfterVoyageCard(room);
        session.scheduleSweep();
      } else return;
      commit(); return;
    }
    if (game.diceResponse && !game.zeusResponse && !resumed) {
      if (a.type==='pass-dice-response') {
        if (!awaitingResponse(game.diceResponse,actingPlayer)) return;
        game.diceResponse.passed.push(actingPlayer);
        if (game.diceResponse.players.every(color=>game.diceResponse.passed.includes(color))) delete game.diceResponse;
        commit(); return;
      }
      if (a.type!=='play-dice-theme' || !awaitingResponse(game.diceResponse,actingPlayer)) return;
    }
    const soloResponse=game.soloStormResponse;
    if (soloResponse && !game.zeusResponse) {
      if (a.type==='pass-solo-storm-response') {
        soloResponse.passed.push(actingPlayer);
        if (soloResponse.passed.length===soloResponse.players.length) delete game.soloStormResponse;
        commit(); return;
      }
      if (a.type!=='play-man-overboard') return;
    }
    if (game.insideInformation && a.type!=='take-inside-information') return;
    const declined=['play-theme','pay-alliance-card'].includes(a.type) && !!allianceCard(a.path) && !!game.diplomacy?.zeusDeclined?.includes(a.path);
    if (!resumed && !declined && cardActions.includes(a.type)) {
      const actor=actingPlayer as PlayerColor;
      const players=turnOrder(game).filter(color=>color!==actor && (availableZeus(room,color).length || (a.type==='play-intercept' && isPirateIntercept(a.palaceId) && game.players[color]?.pirateAllies?.length)));
      if (players.length && validThemeAction(room,actor,a)) {
        game.zeusResponse={players,passed:[],actor,action:a,card:a.path,pirateIntercept:a.type==='play-intercept' && isPirateIntercept(a.palaceId),ignoreStorm:!!(socket.adminMode && socket.ignoreStorm)};
        commit(); return;
      }
    }
    if (game.stormResponse?.playedCard && !resumed) {
      const played=game.stormResponse.playedCard;
      if (a.type !== 'continue-storm-card' || actingPlayer !== played.player) return;
      const playedAction=played.action;
      const ok=playedAction.type === 'play-divine-patroness'
        ? playDivinePatroness(room,played.player,played.card,playedAction.value)
        : playThemeCard(room,played.player,played.card);
      if (!ok) return;
      delete game.stormResponse?.playedCard;
      if (playedAction.type === 'play-divine-patroness') {
        if (game.stormGroup?.pendingStormResponse) delete game.stormGroup.pendingStormResponse.playedCard;
        session.scheduleSweep();
      }
      commit(); return;
    }
    // Storm Reverses and Begging Off holders answer before the pending action resolves.
    // Returns true when the message has been handled.
    const answerResponse = (key: 'stormResponse' | 'beggingResponse', card: string, passType: string, extra: Partial<Resumed> = {}) => {
      const response=game[key], patroness=key==='stormResponse' && a.type==='play-divine-patroness' && isThemeCard(a.path,'divine-patroness'), playing=a.type==='play-theme' && isThemeCard(a.path,card) || patroness;
      if (!response || (resumed && !playing)) return false;
      if (!awaitingResponse(response,actingPlayer)) return true;
      if (playing && key === 'stormResponse') {
        if (!validThemeAction(room,actingPlayer,a)) return true;
        game.stormResponse.playedCard={player:actingPlayer,card:a.path,action:a};
      } else if (playing) { if (!playThemeCard(room,actingPlayer,a.path)) return true; }
      else if (a.type===passType) {
        response.passed.push(actingPlayer);
        if (response.passed.length===response.players.length) {
          delete game[key];
          processMessage(response.action,{actor:response.actor,ignoreStorm:response.ignoreStorm,...extra});
          // The window closed even when the action it held is now rejected, so this pass is a change.
          commit(); return true;
        }
      } else return true;
      commit(); return true;
    };
    if (answerResponse('stormResponse','storm-reverses','pass-storm-response')) return;
    if (answerResponse('beggingResponse','begging-off','pass-begging-response',{beggingChecked:true})) return;
    if (a.type==='play-man-overboard') {
      if (!playManOverboard(room,actingPlayer,a.path,a.target,a.id)) return;
      syncExpertHospitality(room); commit(); return;
    }
    if (game.stormGroup) {
      const group=game.stormGroup, encounter=group.players[actingPlayer];
      if (!encounter && a.type!=='play-dice-theme') return;
      // groupAction creates its own player view. Only the direct handlers below need one here.
      let ok=false;
      if (a.type==='play-dice-theme') ok=playDiceTheme(room,actingPlayer,a.path,a.target,a.index,a.delta);
      else if (groupStormCard(room,a)) ok=playThemeCard(playerStormRoom(room,actingPlayer),actingPlayer,a.path);
      else if (a.type==='choose-sea-god-palace' && chooseSweepPalace(room,actingPlayer,a.palaceId)) ok=true;
      else if (a.type==='choose-sea-god-palace' && chooseSeaGodPalace(playerStormRoom(room,actingPlayer),a.palaceId)) ok=groupAction(room,actingPlayer,'finish-storm');
      else if (['roll-storm','admin-adjust-storm-die','advance-storm','finish-storm-cargo','finish-storm','finish-shipwreck'].includes(a.type)) ok=groupAction(room,actingPlayer,a.type,a.index,!!socket.adminMode);
      else if (group.stage==='preparing' && (encounter.stage==='cargo' || group.intercept && encounter.stage==='shipwreck')) {
        const local=playerStormRoom(room,actingPlayer);
        if (a.type==='move-cargo') ok=moveCargo(local,a.id,a.slot,true);
        else if (a.type==='flip-cargo') ok=flipCargo(local,a.id,true);
        else if (a.type==='transfer-cargo') ok=transferCargo(local,a.direction);
        else if (a.type==='stack-gifts') ok=stackGifts(local,a.id,a.targetId,actingPlayer);
        else if (a.type==='repair-with-rope') ok=repairWithRope(local,a.id,a.targetId);
        else if (a.type==='split-gift') ok=splitGift(local,a.id,actingPlayer);
        else if (a.type==='auto-merge-gifts') ok=autoMergeStaging(local);
      }
      if (!ok) return;
      if (a.type==='play-dice-theme') openDiceResponse(room,actingPlayer);
      else if (a.type==='roll-storm' || !hadDice && diceScheduleAvailable(game)) openDiceResponse(room);
      session.scheduleSweep(); commit(); return;
    }
    const simultaneousVoyage = !!room.lobby && !room.lobby.solo && game.phase==='voyage' && game.voyageStage==='select' && !!actingPlayer && ['play-voyage','commit-voyage','rotate-voyage'].includes(a.type);
    const cautionLook = helenLookActions.includes(a.type) && (game.helenLook?.source === 'caution' && game.helenLook.cautionPlayers ? !!actingPlayer && !!game.helenLook.cautionPlayers[actingPlayer] : game.helenLook?.source === 'escape' && actingPlayer === game.helenLook.player || game.helenLook?.source === 'caution' && actingPlayer === game.helenLook.player);
    const hostBeginning = a.type === 'begin-game' && game.phase === 'welcome' && seat === room.lobby?.seats[0];
    if(room.lobby && !resumed && actingPlayer !== game.activePlayer && !(a.type==='admin-move-helen' && socket.adminMode) && !hostBeginning && !simultaneousVoyage && !cautionLook && a.type!=='play-dice-theme' && !(game.phase==='upkeep' && upkeepTradeActions.includes(a.type))) return;
    if (game.stormEncounter && !stormEncounterActions.includes(a.type) && !(game.helenLook && helenLookActions.includes(a.type))) return;
    if (game.interceptPlunder && !interceptPlunderActions.includes(a.type) && !a.type.startsWith('admin-')) return;
    if (game.interceptPlunder?.palaceId && a.type !== 'finish-intercept-plunder' && a.type !== 'reorder-hand' && !a.type.startsWith('admin-')) return;
    if (['caution','escape'].includes(game.helenLook?.source || '') && helenLookActions.includes(a.type) && !cautionLook) return;
    if (game.helenLook && !helenLookActions.includes(a.type) && !(game.helenLook.source === 'helen' && a.type === 'reveal-helens')) return;
    if (needsThemeDiscard(game) && !['discard-excess-theme','discard-excess-themes','reorder-hand','set-admin-mode'].includes(a.type)) return;
    const ignoreStorm=resumed ? resumed.ignoreStorm : !!(socket.adminMode && socket.ignoreStorm);
    // Each check below simulates the action on a copy of the room, so it runs only when a player could respond.
    if (!resumed && !game.stormEncounter && !game.stormGroup && ['choose-storm-order','move-ship','discard-voyage'].includes(a.type)) {
      const players=holders(room,card=>isThemeCard(card,'storm-reverses') || !game.doldrums && isThemeCard(card,'divine-patroness'));
      if (players.length && voyageMovesStorm(room,a,ignoreStorm)) {
        game.stormResponse={players,passed:[],action:a,actor:actingPlayer as PlayerColor,ignoreStorm};
        commit(); return;
      }
    }
    // Holders of Begging Off may cancel an alliance attempt before it is paid for or rolled.
    if (a.type==='roll-diplomacy' && !resumed?.beggingChecked && actingPlayer===game.activePlayer) {
      const players=holders(room,card=>isThemeCard(card,'begging-off'),actingPlayer);
      if (players.length && allianceAttempt(room,a)) {
        game.beggingResponse={players,passed:[],action:a,actor:actingPlayer as PlayerColor,ignoreStorm};
        commit(); return;
      }
    }
    // The hand of the player who was active: an action that passes the window to a player with fewer cards did not play one.
    const activeBefore=game.activePlayer, voyageBefore=game.players[activeBefore].voyageHand.length;
    const stormBefore={...room.storm};
    if (game.phase==='welcome' && !['begin-game','restart-game'].includes(a.type)) return;
    if (game.phase==='handoff' && a.type!=='accept-handoff') return;
    const result=gameActions[a.type]?.({room,a,actor:actingPlayer,admin:!!socket.adminMode,ignoreStorm,hostBeginning,session});
    if (result === 'replied' || !result) return;
    // Read the game again: restart-game replaces it.
    const after=room.game;
    filterImplementedThemes(room);
    if (!after.doldrums && !ignoreStorm && ['admin-move-ship','admin-move-storm','move-storm','choose-storm-order','move-ship','discard-voyage'].includes(a.type)) detectStorm(room);
    if (!after.doldrums && !ignoreStorm && !after.stormEncounter && !after.stormGroup && stormMoved(room,stormBefore)) createStormGroup(room,true);
    if (after.stormEncounter && !after.stormGroup && after.stormEncounter.stage==='roll') createStormGroup(room);
    const handPlayed=after.activePlayer===activeBefore && after.players[activeBefore].voyageHand.length<voyageBefore;
    if (after.stormGroup) after.stormGroup.resumeHandoff=handPlayed || ['hospitality','end'].includes(after.phase);
    if (!after.roundPhase && !after.stormEncounter && after.phase === 'end') finishVoyageThemes(room,after.activePlayer,!after.players[after.activePlayer].shipwrecked);
    if (after.roundPhase==='voyage' && !after.trialMeeting && !after.stormEncounter && !a.type.startsWith('admin-') && !noHandoffActions.includes(a.type) && (handPlayed || ['hospitality','end'].includes(after.phase))) handoffVoyage(room);
    if (after.phase !== 'hospitality' || after.encounterStep !== 'oracle' || after.helenLook) delete after.oraclePaymentPreview;
    if (after.activePlayer !== actingPlayer || after.phase !== 'end' || after.repairComplete || !palaces.some(palace => canRepairAtPalace(room,palace,after.activePlayer)) || !after.players[after.activePlayer]?.cargo.some(gift => gift.kind === 'damage' && gift.slot)) delete after.repairPaymentPreview;
    syncExpertHospitality(room);
    filterImplementedThemes(room);
    if (a.type==='play-dice-theme') openDiceResponse(room,actingPlayer);
    else if (!hadDice && diceScheduleAvailable(after)) openDiceResponse(room);
    commit();
  } catch (err) { if (session.error) session.error(err,a); else console.error('Unable to process room action:', err); }
}

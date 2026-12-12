<script>
  import { captainVersion, scoreMoves } from './captain-policy.ts';
  import ShipFameToken from './ShipFameToken.svelte';
  import { fameTokens } from './trial-spoils.ts';
  import BoardView from './BoardView.svelte';
  import HeroGrid from './HeroGrid.svelte';
  import HeroPickOrder from './HeroPickOrder.svelte';
  import { availableHeroes, currentPicker } from './hero-selection.ts';
  import { heroNames, heroColors } from './heroes.ts';
  import TrialBox from './TrialBox.svelte';
  import ShipDetails from './ShipDetails.svelte';
  import DeckDetails from './DeckDetails.svelte';
  import boardImage from './assets/board.webp';
  import { voyageDeckExamples } from './voyage-deck-examples.ts';
  import catalog from '../cards.json';
  import { activateDefaultAction, activateReroll } from './default-action.ts';
  import { stormAnimationPath, shortestStormPath, pointAlongRoute, stormDirectionAngle } from './storm-cycle.ts';
  import { watchedDamagePlayer } from './damage-loading-view.ts';
  import { predictGiftFlips } from './gift-flip-prediction.ts';
  import { applyViewPatch } from './view-patch.ts';
  import { predictHelenSwap } from './helen-swap-prediction.ts';
  import { reconcilePendingActions } from './pending-actions.ts';
  import seasonColors from './season-colors.json';
  import { hospitalityThemeSearches } from './hospitality-search.ts';
  import { ORACLE_COST } from './payment-costs.ts';
  import { isRats, isRepairTarget, unstowedRats } from './ship-slots.ts';
  import { seaAt } from './sea-geometry.ts';
  import { hasShipwreckDamage, newDamageIds, canFlipDamage, stormSweptDamageIds, wrecksShip } from './damage-rules.ts';
  import { expertCard, hasExpert } from './experts.ts';
  import { allianceCard, diplomacyGiftWithAlliance, diplomacyPaymentFame, diplomacyPaymentTotal, allianceAllyPayments, allianceAllyPaymentGifts, marriagePrincess } from './alliance-payment.ts';
  import { isHospitalityPartial } from './hospitality-implementation.ts';
  import { fairWindDisplay, isThemeImplemented, isThemePlayable, themeCardName, scheduleLabel, themeScheduleAvailable, highlightedThemeSchedule, themeScheduleOptions as themeSchedules, usesAdjacentAllies, oracleDrawRegions, diceScheduleAvailable, isStormResponseAction, isBeggingResponseAction, manOverboardTargets, hermesRegions, hermesDestinationAvailable } from './theme-implementation.ts';
  import { themeButtonStyle } from './theme-button-colors.ts';
  import { marketCount, waitingCargoRats } from './harbor-market.ts';
  import { giftComponents, giftImage, giftLabel, canStackGifts, canRepairWithRope, giftFame } from './gift-stacks.ts';
  import { trialSpoils } from './trial-spoils.ts';
  import { playerFame } from './fame.ts';
  import { connectionClose } from './connection-status.ts';
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { interactionState } from './interaction-state.ts';
  import { formatStatusDetail, statusDetail } from './status-details.ts';
  import { awaitingResponse, nextResponder, turnOrder, nextEncounterPlayer as findNextEncounterPlayer, encounterHandoffPlayer, upkeepController, upkeepCanAct, upkeepEntry, upkeepEntries, upkeepGenerating, upkeepTrader, trackerActivePlayer, nextStormGroupPlayer, trialMeetingPlayer, voyageFinishing, playerArriving, sittingOut, palaceWaitingVoyagers, playerHasTurn } from './game-state.ts';
  import { flip } from 'svelte/animate';
  import { quintOut } from 'svelte/easing';
  import TurnTracker from './TurnTracker.svelte';
  import SettingsPanel from './SettingsPanel.svelte';
  import CardTray from './CardTray.svelte';
  import BoardHighlights from './BoardHighlights.svelte';
  import BoardInspect from './BoardInspect.svelte';
  import BoardLocationPreview from './BoardLocationPreview.svelte';
  import LocationFlavor from './LocationFlavor.svelte';
  import StormResolution from './StormResolution.svelte';
  import HelenLook from './HelenLook.svelte';
  import PaymentArea from './PaymentArea.svelte';
  import EliteMerchant from './EliteMerchant.svelte';
  import { canLookRumorsHelen, rumorsRegion } from './rumors-of-helen.ts';
  import { hospitalityGiftBreakdown, giftBreakdownTotal } from './hospitality-gifts.ts';
  import { dedicationValue, validDedication } from './gift-to-gods.ts';
  import { interceptLink, interceptLocations, interceptTargets, interceptAllyPalace, pirateHideouts } from './intercept.ts';
  import { leviathanTargets, leviathanAvailable } from './leviathan.ts';
  import { teukrosPayments } from './news-from-teukros.ts';
  import { planSeaPeoplesRaid } from './sea-peoples-raid.ts';
  import HelenTable from './HelenTable.svelte';
  import { helenSourceLink } from './helen-source.ts';
  import { paymentGift, paymentSelection, paymentReferences, availablePaymentSelection, remainingPaymentCargo } from './gift-payments.ts';
  import PalaceStatus from './PalaceStatus.svelte';
  import PalaceStack from './PalaceStack.svelte';
  import { alliesAdjacentToShip, neighboringAllianceLinks } from './neighboring-allies.ts';
  import NeighboringAlliesView from './NeighboringAlliesView.svelte';
  import PalaceUpkeep from './PalaceUpkeep.svelte';
  import UpkeepTrade from './UpkeepTrade.svelte';
  import { resolveTradeSelection } from './upkeep-trade.ts';
  import { atPalace, palaceBoardGifts, palaceGiftArea, canStoreAllPalaceGifts, isPalaceSoldier, canTradeAtPalace, canRepairAtPalace } from './palace-gifts.ts';
  import { cargoLoading as roomCargoLoading } from './gift-actions.ts';
  import DifferentialRoll from './DifferentialRoll.svelte';
  import { hospitalityDiceRoll } from './hospitality-roll.ts';
  import { waylaidEligibleGift, waylaidGiftSelections } from './waylaid.ts';
  import { palaces, palaceById, palaceGeography, palaceConnectedToSea, openToActiveShip, notLastPalace, hasSeaGodDestination } from './palaces.ts';
  import { boardViewBox } from './board-geometry.ts';
  import { closeupPalaces, palaceCloseupBounds } from './palace-closeup.ts';
  import { stormSites, oracleSites, boardSize, wreckSites, occupies, nearestSite, normalized } from './board-sites.ts';
  import { nearestShipSite } from './ship-snap.ts';
  import { seaRegions } from './sea-data.ts';
  import { exitNodes, gridNodes, gridNodeById, reachableFor, voyageSkipBlocked, reachableNodes, normalizedNode, voyageCards, voyageCardPriority as effectiveVoyagePriority } from './voyage.ts';
  import { canPlayHidden } from './hidden-palace.ts';
  import { findDrawnCards } from './card-draws.ts';
  import { shipSlots, shipSize, loadingOrder, canPlaceCargo, canReplaceCargo, canReorderCargo, displayedShipCargo, nextLightGiftId, giftWeight, untimelyLossGift } from './ship-slots.ts';
  // Matches the color order in typst/outputs/ship.typ and data/heros.csv.
  let { room, token, player: seatPlayer, onexit = () => {} } = $props();
  /** @type {Partial<import('../contracts.ts').RoomView>} */
  let state = $state.raw({pieces:{},log:[],decks:{}});
  let selectedDeck = $state(null);
  const voyageExamples = voyageDeckExamples(voyageCards, catalog.voyage);
  let detailShipWidth = $state(0), detailDeckWidth = $state(0), statusBarHeight = $state(0);
  let selectedPhase = $state(null);
  // The Year deck previews the face-up season when no card in its list is under the pointer.
  let deckHover = $state(null);
  let deckPreview = $state(null);
  let deckPreviewCard = $derived(selectedDeck ? deckHover ?? (selectedDeck === 'helen-year' ? state.game?.helenYearSeasonCard : null) : null);
  let showDeckPreview = $derived(!!deckPreviewCard);
  let deckHoverTimer;
  function clearDeckHover() { clearTimeout(deckHoverTimer); deckHover = null; }
  function hideDeckHover() { clearTimeout(deckHoverTimer); deckHoverTimer = setTimeout(clearDeckHover, 100); }
  function showDeckHover(src) {
    clearTimeout(deckHoverTimer);
    deckHover = src;
  }
  $effect(() => {
    if (!showDeckPreview) return;
    const area = document.querySelector('.sidebar .gameplay-area') || document.querySelector('.gameplay-area');
    if (!area) return;
    function placePreview() {
      const rect = area.getBoundingClientRect();
      deckPreview = {left:rect.left + area.clientLeft, top:rect.top + area.clientTop, width:rect.width - area.clientLeft * 2, height:rect.height - area.clientTop * 2};
    }
    placePreview();
    const resize = new ResizeObserver(placePreview);
    resize.observe(area);
    window.addEventListener('resize', placePreview);
    return () => { resize.disconnect(); window.removeEventListener('resize', placePreview); };
  });
  $effect(() => { if (!selectedDeck) clearDeckHover(); });
  $effect(() => () => clearTimeout(deckHoverTimer));
  const phases = {'helen-year':['Upkeep','var(--phase-helen)','#fff7e9'],'pre-voyage':['Voyage cards','var(--phase-pre-voyage)','#fff'],voyage:['Voyage','var(--phase-voyage)','var(--season-ink)'],'inter-voyage':['Voyage cards','var(--phase-inter-voyage)','#fff','var(--phase-inter-voyage)','0 1px 3px black'],'storm-resolution':['Storm resolution','var(--phase-storm-dark)','#fff7e9','linear-gradient(110deg,var(--phase-storm-light),var(--phase-storm-dark))'],'voyage-end':['Post-voyage','var(--phase-arrival)','#fff3e1'],hospitality:['Encounter','var(--phase-encounter)','#fff7e9'],oracle:['Oracle','var(--phase-oracle)','#fff'],end:['Repair','var(--phase-repair)','#fff'],helen:['Helen','var(--phase-helen)','#fff7e9'],upkeep:['Upkeep','var(--phase-trade)','#6F210A']};
  // With no Close button, clicking the open phase again closes its guide.
  // Post-voyage has no guide of its own; it opens the voyage guide.
  // The tracker step under the pointer. The open voyage guide emphasizes its part.
  let voyageBackSeason = $derived(['spring','summer','autumn','winter'].includes(state.game?.season?.toLowerCase()) ? state.game.season.toLowerCase() : 'winter');
  let phaseSource = $state(null);
  function showPhase(phase) { if (phase === 'voyage-end') phase = 'voyage'; if (selectedPhase === phase) selectedPhase=null; else if (phases[phase]) { settingsDialog?.close(); selectedPhase=phase; selectedDeck=null; alliesView=false; } }
  let currentSeason = $derived(state.game?.season?.toLowerCase() || 'summer');
  // Voyage guide: a fixed example (winter priority 7, a storm card) played from open sea,
  // with a few non-storm cards beside it. It does not follow the current season.
  let voyageGuide = $derived.by(() => {
    const season = 'winter';
    // Two example voyages: one through three seas to Paphos, one through two seas ending at sea. Thebes sits below.
    const route = ['11,5','10,5','9,5','8,6','8,7','9,8','10,7'].map(gridNodeById), origin = route[0];
    const badges = ['11,5','9,5','9,8'].map(gridNodeById);
    const seaRoute = ['12,9','13,9','14,9','15,9','16,8'].map(gridNodeById), seaBadges = ['13,9','15,9'].map(gridNodeById);
    const thebes = gridNodeById('12,13'), approaches = ['11,12','12,12','13,12'].map(gridNodeById);
    const all = [...route, ...seaRoute, thebes, ...approaches];
    const xs = all.map(node => node.x), ys = all.map(node => node.y);
    // Content box; voyageMapView widens it to fill the map's space.
    const box = {x:Math.min(...xs) - 60, y:Math.min(...ys) - 60, width:Math.max(...xs) - Math.min(...xs) + 120, height:Math.max(...ys) - Math.min(...ys) + 170};
    const card = (name, priority = 7) => `/cards/voyage/${String({winter:0,spring:16,summer:32,autumn:48}[name] + priority).padStart(3,'0')}-${name}-${String(priority).padStart(2,'0')}.webp`;
    return {season, origin, route, badges, seaRoute, seaBadges, box, card:card(season), examples:[['spring',2],['summer',9],['autumn',14]].map(([name, priority]) => ({name, priority, card:card(name, priority)})), thebes, approaches};
  });
  let voyageMapWidth = $state(0), voyageMapHeight = $state(0);
  // Grow the voyage guide's content box to the map figure's aspect ratio, staying on the board.
  let voyageMapView = $derived.by(() => {
    const {box} = voyageGuide, ratio = voyageMapWidth && voyageMapHeight ? voyageMapWidth / voyageMapHeight : box.width / box.height;
    let {x, y, width, height} = box;
    if (width / height < ratio) { const grown = Math.min(height * ratio, boardSize.width); x -= (grown - width) / 2; width = grown; }
    else { const grown = Math.min(width / ratio, boardSize.height); y -= (grown - height) / 2; height = grown; }
    x = Math.max(0, Math.min(x, boardSize.width - width)); y = Math.max(0, Math.min(y, boardSize.height - height));
    return {x, y, width, height};
  });
  let pendingGiftActions = [], nextGiftActionId = 0, authoritativeState = null;
  let pendingHelenSwap = $state(null), nextHelenSwapId = 0;
  let status = $state('Connecting');
  let soloViewOverride = $state(null);
  // The seat's color changes when hero selection ends.
  let player = $derived(state.lobby?.you || seatPlayer);
  let automaticShip = $derived(!state.lobby && state.game?.helenLook?.source === 'caution' ? state.game.helenLook.player : (!state.lobby || state.lobby?.solo && state.lobby?.host) && state.game?.trialMeeting ? trialMeetingPlayer(state.game) || state.game.activePlayer : (!state.lobby || state.lobby?.solo && state.lobby?.host) && state.game?.zeusResponse ? nextResponder(state.game.zeusResponse) || state.game.activePlayer : !state.lobby && state.game?.stormResponse ? state.game.stormResponse.playedCard?.player || nextResponder(state.game.stormResponse) || state.game.activePlayer : (!state.lobby || state.lobby?.solo && state.lobby?.host) && state.game?.stormResponse ? state.game.stormResponse.playedCard?.player || nextResponder(state.game.stormResponse) || state.game.activePlayer : (!state.lobby || state.lobby?.solo && state.lobby?.host) && state.game?.beggingResponse ? nextResponder(state.game.beggingResponse) || state.game.activePlayer : !state.lobby && (state.game?.stormGroup?.leviathan || state.game?.stormGroup?.intercept) ? state.game.activePlayer : (!state.lobby || state.lobby?.solo && state.lobby?.host) && state.game?.phase === 'upkeep' && !state.game.stormGroup ? upkeepController(state.game) || state.game.activePlayer : state.lobby?.solo && state.lobby?.host ? nextResponder(state.game?.stormResponse) || nextResponder(state.game?.soloStormResponse) || (['caution','escape'].includes(state.game?.helenLook?.source) ? state.game.helenLook.player : state.game?.activePlayer) || player : player);
  let selectedShip = $derived(state.lobby?.solo && state.lobby?.host && soloViewOverride ? soloViewOverride : automaticShip);
  let soloView = $derived(!!state.lobby?.solo && !soloViewOverride);
  // Hero selection opens the game. Seats hold placeholder colors until every hero is chosen; a solo host picks for each seat.
  let heroSelection = $derived(state.lobby?.heroSelection || null);
  let heroPicker = $derived(heroSelection ? currentPicker(heroSelection) : undefined);
  let heroSeat = $derived(state.lobby?.seats?.findIndex(seat => seat.color === state.lobby.you) ?? -1);
  let heroPicking = $derived(!!heroSelection && (state.lobby?.solo ? heroPicker !== undefined : heroPicker === heroSeat));
  let heroHover = $state('');
  let pointedHero = $state('');
  // The row that previews a hovered hero: the viewer's own, or the current seat for a solo host.
  let heroPreviewSeat = $derived(state.lobby?.solo ? heroPicker ?? -1 : heroSeat);
  let wasChoosingHeroes = false;
  $effect(() => {
    const choosing = !!heroSelection;
    // The seat colors changed; the game then opens on Paris setup, which chooses the ship view itself.
    if (wasChoosingHeroes && !choosing) { heroHover = ''; pointedHero = ''; previewShip = watchingParis ? 'yellow' : selectedShip; if (state.game?.phase === 'welcome') shipView = true; }
    wasChoosingHeroes = choosing;
  });
  function cycleSoloView() {
    const order = playerOrder;
    if (order.length < 2) return;
    const next = order[(order.indexOf(selectedShip) + 1) % order.length];
    soloViewOverride = next === automaticShip ? null : next;
    previewShip = next;
  }
  let previousAutomaticShip;
  $effect(() => {
    const current = automaticShip;
    if (previousAutomaticShip !== undefined && current !== previousAutomaticShip) soloViewOverride = null;
    previousAutomaticShip = current;
  });
  $effect(() => {
    const title = state.lobby && !state.lobby.solo ? heroNames[player] || 'Stormy Seas' : 'Stormy Seas';
    document.title = `${title}${playerHasTurn(state.game, selectedShip) ? ' · Your turn' : ''}`;
    return () => { document.title = 'Stormy Seas'; };
  });
  let previewShip = $state(untrack(() => selectedShip));
  let lightGiftByShip = $state({});
  let watchedFairWind = $derived(state.lobby && !soloView ? fairWindDisplay(state.game, selectedShip) : null);
  let allActivePhaseColor = $derived(state.lobby && !state.lobby.solo && state.game?.roundPhase === 'encounter' && playerArriving(state.game, state.game.activePlayer) ? 'var(--gift-medium)' : state.lobby && !state.lobby.solo && state.game?.phase === 'helen-year' ? 'var(--phase-helen)' : state.lobby && !state.lobby.solo && state.game?.phase === 'voyage' && state.game?.voyageStage === 'select' ? `var(--phase-voyage-${Math.max(1, Math.min(4, state.game.voyagePlay || 1))})` : null);
  let trackerPlayer = $derived(trackerActivePlayer(state.game));
  let stormHero = $derived.by(() => {
    const game = state.game, group = game?.stormGroup;
    if (group) return group.players[game.activePlayer] ? game.activePlayer : nextStormGroupPlayer(game) || group.order[0];
    return game?.stormEncounter ? game.activePlayer : undefined;
  });
  let stormStatus = $derived(stormHero && heroNames[stormHero] ? `${heroNames[stormHero]} is resolving ${state.game?.stormGroup?.players?.[stormHero]?.source === 'intercept' || state.game?.stormEncounter?.source === 'intercept' ? 'an intercept' : 'a storm'}` : '');
  let sackStatus = $derived(state.game?.phase === 'hospitality' && state.game?.encounterStep === 'hosting' && state.game?.palaceChoice === 'sack' && heroNames[state.game.activePlayer] ? `${heroNames[state.game.activePlayer]} is sacking a palace` : '');
  let playerOrder = $derived(turnOrder(state.game));
  let voyageStatus = $derived.by(() => {
    const game = state.game;
    if (game?.phase !== 'voyage' || game.voyageStage === 'inter-voyage') return '';
    if (game.voyageStage === 'select') {
      const choosing = playerOrder.filter(color => !game.players[color]?.voyageDone && !sittingOut(game,color) && !game.voyageCommitted?.[color]).map(color => heroNames[color]).filter(Boolean);
      return choosing.length ? `${choosing.join(', ')} voyage` : '';
    }
    return heroNames[game.activePlayer] ? `${heroNames[game.activePlayer]} is moving` : '';
  });
  let voyageDisplayOrder = $derived(state.game?.voyageStage === 'resolve'
    ? [...(state.game.voyageResolutionOrder || state.game.voyageResolution || []), ...playerOrder.filter(color => !(state.game.voyageResolutionOrder || state.game.voyageResolution || []).includes(color))]
    : playerOrder);
  // Looks granted with "may" can be skipped before choosing a Helen.
  let optionalHelenLook = $derived(['helen','caution','escape','hospitality-rumors','fugitive-diviner','useful-contact'].includes(state.game?.helenLook?.source));
  let helenContinueLabel = $derived(state.game?.helenLook?.source === 'escape' ? (state.game.helenLook.tokenId ? 'Remove Helen' : 'Skip removal') : state.game?.helenLook?.source === 'helen' ? endPhaseLabel : optionalHelenLook ? (state.game.helenLook.tokenId ? 'Continue' : 'Skip look') : state.game?.helenLook?.source === 'oracle' ? 'Continue to oracle' : ['hospitality-rumors','hospitality-omen','useful-contact'].includes(state.game?.helenLook?.source) ? afterHostingLabel : 'Continue');
  let nextEncounterPlayer = $derived(findNextEncounterPlayer(state.game));
  let endTurnPlayer = $derived(encounterHandoffPlayer(state.game));
  let endPhaseLabel = $derived(endTurnPlayer ? `End turn, pass to ${heroNames[endTurnPlayer]}` : 'End turn');
  let endPhaseColor = $derived(endTurnPlayer ? `var(--${heroColors[endTurnPlayer]}-action, var(--${heroColors[endTurnPlayer]}-dark))` : undefined);
  let previewCargo = $derived(state.game?.players?.[previewShip]?.cargo || []);
  let variableGifts = $state(0), draggingGift = $state(null), lookReveal = $state(null), helenFaces = $state({}), helenFlights = $state([]);
  let paymentGifts = $state([]);
  let teukrosCard = $state(null), teukrosSelection = $state(null);
  let untimelyCard = $state(null), untimelySelection = $state(null);
  let untimelyGift = $derived(untimelySelection ? (state.game?.players?.[untimelySelection.ship]?.cargo || []).find(gift => gift.id === untimelySelection.id && untimelyLossGift(gift)) : null);
  let desertionCard = $state(null);
  let raidCard = $state(null), raidSelections = $state([]), allySelections = $state([]);
  let birdOmenCard = $state(null), birdOmenSelections = $state([]);
  let discardSelections = $state([]);
  let manOverboardCard = $state(null), manOverboardTarget = $state(null), manOverboardActor = $state(null), manOverboardSelected = $state(null);
  let choosingManOverboardHero = $derived(!!manOverboardCard && !manOverboardTarget);
  let soloStormTargets = $derived(state.game?.soloStormResponse?.targets || (state.game?.soloStormResponse?.target ? [state.game.soloStormResponse.target] : state.game?.stormGroup?.order.filter(color => state.game.stormGroup.players[color]?.stage === 'roll') || (state.game?.activePlayer ? [state.game.activePlayer] : [])));
  let soloStormNames = $derived(new Intl.ListFormat('en', {style:'long',type:'conjunction'}).format(soloStormTargets.map(color => heroNames[color])));
  function playSoloManOverboard(target) {
    const card=themeHand.find(path => path.endsWith('-man-overboard.webp'));
    if (!card || status !== 'Connected' || !soloStormTargets.includes(target) || !manOverboardTargets(state.game).includes(target)) return;
    manOverboardCard=card; manOverboardActor=selectedShip; manOverboardTarget=target; manOverboardSelected=null;
    if (!(state.game.players[target]?.cargo || []).some(gift => gift.kind === 'expert')) {
      send({type:'play-man-overboard',path:card,target,color:selectedShip});
      manOverboardCard=null; manOverboardTarget=null;
    }
  }
  let hermesCard = $state(null), hermesMoves = $state({}), draggedHelen = $state(null), helenDragPoint = $state(null);
  let hermesArea = $derived(hermesRegions(hermesCard || themePreview) || []);
  function helenDown(event, id) { draggedHelen=id; helenDragPoint={x:event.clientX,y:event.clientY}; }
  function helenMove(event) { if (draggedHelen) helenDragPoint={x:event.clientX,y:event.clientY}; }
  function helenUp(event) {
    const id=draggedHelen; draggedHelen=null; helenDragPoint=null;
    if (!id || !event) return;
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-palace-drop]')?.dataset.palaceDrop;
    if (!target) return;
    if (hermesCard && hermesArea.includes(palaceGeography[target]?.land) && hermesDestinationAvailable(hermesMoves,id,target)) hermesMoves={...hermesMoves,[id]:target};
    else if (adminMode && !hermesCard) send({type:'admin-move-helen',id,palaceId:target});
  }
  function shipInHermesArea(pos) {
    if (!hermesArea.length) return true;
    const svg=boardElement?.querySelector('.highlights');
    if (!svg) return false;
    const point=svg.createSVGPoint(); point.x=pos.x*boardSize.width; point.y=pos.y*boardSize.height;
    return [...svg.querySelectorAll('[data-region]')].some(path=>hermesArea.includes(path.dataset.region) && path.isPointInFill(point)) || palaces.some(p=>hermesArea.includes(palaceGeography[p.id]?.land) && Math.hypot(pos.x*boardSize.width-p.x,pos.y*boardSize.height-p.y)<35);
  }
  let trialCardPreview = $state(null);
  let trialAction = $state(null);
  // Trial combat: each combatant gets a gameplay box with their mini ship; the viewer's box holds the controls.
  let trialView = $state({viewer:0, played:[null,null], hitPoints:[5,5], faces:[[],[]], playCard:null});
  let trialHover = $state(null), trialDragOver = $state(false);
  let trialMode = $derived(state.game?.phase === 'trial-unimplemented' || state.game?.trialMeeting?.stage === 'combat' && !state.game.trialMeeting.simple && state.game.trialMeeting.players.includes(selectedShip));
  let trialColors = $derived(state.game?.trialMeeting ? state.game.trialMeeting.players : state.lobby?.mode === 'trial' ? state.lobby.seats.map(seat => seat.color) : ['yellow','green']);
  const trialColor = color => heroColors[color] ? `var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))` : '#000';
  $effect(() => { if (state.game?.phase !== 'trial-unimplemented' && state.game?.trialMeeting?.stage !== 'combat') trialCardPreview = null; });
  let hoveredApproachSchedule = $state(null);
  let approachPointer = null, approachFocus = null, approachDismissTimer;
  function showApproach(schedule, source) {
    clearTimeout(approachDismissTimer);
    if (source === 'pointer') approachPointer = schedule;
    else approachFocus = schedule;
    hoveredApproachSchedule = schedule;
  }
  function leaveApproach(schedule, source) {
    if (source === 'pointer' && approachPointer === schedule) approachPointer = null;
    if (source === 'focus' && approachFocus === schedule) approachFocus = null;
    clearTimeout(approachDismissTimer);
    const remaining = approachPointer || approachFocus;
    if (remaining) hoveredApproachSchedule = remaining;
    else approachDismissTimer = setTimeout(() => { hoveredApproachSchedule = null; }, 180);
  }
  function clearApproach() {
    clearTimeout(approachDismissTimer);
    approachPointer = approachFocus = hoveredApproachSchedule = null;
  }
  onDestroy(() => clearTimeout(approachDismissTimer));
  let paymentChoice = $state(null), palacePopup = $state(null), themePreview = $state(null), voyagePreview = $state(null), delayPreview = $state(false);
  // The Sequence of Play reminder card. Hiding it lasts for the game: the choice is saved for this room and seat.
  const sequenceHiddenKey = () => `stormy-seas-sequence-hidden:${new URLSearchParams(location.search).get('room') || ''}:${selectedShip}`;
  let sequencePreview = $state(false), sequenceHiddenVersion = $state(0);
  let sequenceHidden = $derived.by(() => { sequenceHiddenVersion; try { return localStorage.getItem(sequenceHiddenKey()) === '1'; } catch { return false; } });
  let sequenceShown = $derived(!!state.game && !!heroColors[selectedShip] && !sequenceHidden);
  function hideSequenceCard() { try { localStorage.setItem(sequenceHiddenKey(),'1'); } catch {} sequenceHiddenVersion++; sequencePreview=false; }
  $effect(() => { if (themePreview || expertPreview || viewedPalace || viewedLocation || delayPreview) sequencePreview=false; });
  let socket, settingsDialog;
  let mainBoard = $state(null), previewBoard = $state(null), boardInitialized = $state(false);
  let boardElement = $derived(shipView ? previewBoard : mainBoard);
  $effect(() => { if (!shipView && !(alliesView && canOpenAllies)) boardInitialized = true; });
  function registerBoard(element, preview) {
    if (preview) previewBoard = element; else mainBoard = element;
    return { destroy() { if (preview) previewBoard = null; else mainBoard = null; } };
  }
  let gameConfig = $state({trade:true, voyage:true, encounter:true, helen:true, themes:true, trial:false, simpleVoyage:true, asyncEncounters:false});
  function openSettings() {
    if (!settingsDialog) return;
    if (settingsDialog.open) { settingsDialog.close(); return; }
    gameConfig={trade:!state.disableTrade, voyage:true, encounter:true, helen:!state.disableHelens, themes:true, trial:false, simpleVoyage:true, asyncEncounters:false, ...state.gameConfiguration};
    // Non-modal: the panel lies in the board area and the rest of the table stays usable.
    selectedDeck = null; selectedPhase = null;
    settingsDialog.show();
  }
  function handleSettingsKey(event) {
    if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return;
    if (document.querySelector('dialog[open]') && !settingsDialog?.open) return;
    event.preventDefault();
    openSettings();
  }
  function handleHistoryKey(event) {
    if (!adminMode || status !== 'Connected' || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || document.querySelector('dialog[open]')) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    const back = event.key === 'ArrowLeft';
    if (!(back ? state.history?.canBack : state.history?.canForward)) return;
    event.preventDefault();
    send({type: back ? 'history-back' : 'history-forward'});
  }
  function dismissDetailsOnAction(node) {
    const dismiss = event => {
      if (event.target instanceof Element && event.target.closest('button:not(:disabled)')) {
        selectedDeck = null; selectedPhase = null;
      }
    };
    node.addEventListener('click', dismiss, true);
    return { destroy() { node.removeEventListener('click', dismiss, true); } };
  }
  function handleWindowKey(event) {
    if (adminMode && activateReroll(event)) return;
    if (activateDefaultAction(event)) return;
    handleSettingsKey(event);
    handleHistoryKey(event);
    if (['a','u'].includes(event.key.toLowerCase()) && !event.defaultPrevented && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !document.querySelector('dialog[open]') && !(event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'))) {
      const button = document.querySelector(event.key.toLowerCase() === 'a' ? '.gameplay-actions .auto-load-gifts, .gameplay-actions .store-all-gifts' : '.gameplay-actions .unload-gifts');
      if (button instanceof HTMLButtonElement) { event.preventDefault(); if (!button.disabled) button.click(); return; }
    }
    if (['p','d','b'].includes(event.key.toLowerCase()) && !event.defaultPrevented && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !document.querySelector('dialog[open]') && !(event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'))) {
      // P shows or hides the phase bar; D shows or hides the deck tray; B hides or shows the island borders.
      event.preventDefault();
      const key = event.key.toLowerCase();
      if (key === 'p') settings.showTurnTracker = !settings.showTurnTracker; else if (key === 'd') settings.showDeckTray = !settings.showDeckTray; else settings.hideIslandBorders = !settings.hideIslandBorders;
      saveSettings(); return;
    }
    if (event.key.toLowerCase() !== 's' || trialMode || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || document.querySelector('dialog[open]')) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    if (shipView && watchingParis) return;
    event.preventDefault();
    selectedDeck = null; selectedPhase = null; alliesView = false;
    if (!shipView) previewShip = selectedShip;
    shipView = !shipView;
  }
  function configPreset(preset) {
    gameConfig = preset === 'normal' ? {trade:true,voyage:true,encounter:true,helen:true,themes:true,trial:false,simpleVoyage:true} :
      preset === 'voyage' ? {trade:false,voyage:true,encounter:false,helen:false,themes:false,trial:false,simpleVoyage:true} :
      preset === 'trade' ? {trade:true,voyage:false,encounter:false,helen:false,themes:false,trial:false,simpleVoyage:true} :
      {trade:false,voyage:false,encounter:false,helen:false,themes:false,trial:true,simpleVoyage:true};
  }
  let mapExpanded = $state(false);
  let handsView = $state(false), trickeryCard = $state(null), insideCard = $state(null), insideSelection = $state(null), insideTargetPending = $state(false);
  // Lets the player reread the hospitality card while loading its gifts.
  let hospitalityCardView = $state(false);
  let hospitalityStaging = $derived(state.game?.phase === 'hospitality' && state.game?.palaceChoice === 'hospitality' && !!state.game?.encounter?.portPending && !!state.game?.encounter?.path);
  $effect(() => { if (!hospitalityStaging) hospitalityCardView = false; });
  let shipView = $state(false);
  // Hovering the repair Delay button shows the Delay card right above it.
  let delayCardAt = $state(null);
  function showDelayCard(event) { const rect = event.currentTarget.getBoundingClientRect(); const width = Math.min(rect.width, 260); delayCardAt = {left:rect.left + (rect.width - width) / 2, bottom:innerHeight - rect.top + 14, width}; }
  let viewedLocation = $state(null);
  let viewedPalace = $state(null);
  let helenLink = $derived(helenSourceLink(state.game));
  let interceptionLink = $derived(interceptLink(state));
  let allyLinks = $derived(viewedPalace ? neighboringAllianceLinks(state.game, viewedPalace.id) : []);
  let shipAllyLinks = $derived(usesAdjacentAllies(themePreview || teukrosCard || raidCard) ? alliesAdjacentToShip(state, selectedShip) : []);
  let dragPreview = $state(null), cardFlights = $state([]);
  let nextCardFlight = 0;
  let suppressDragClick = false, dragAbort = null;
  let shipPreview = $state(null), shipSheetWidth = $state(0);
  let expertPreview = $state(null);
  let settings = $state({compactMode:false, hideIslandBorders:true, hoverSea:false, stormHighlight:true, debugGeometry:false, adminMode:false, ignoreStorm:false, dragHelens:false, showTurnTracker:true, showDeckTray:true, showTurnIndicator:false, settingsVersion:2, animateCardDraws:false, animateStorm:true, showVoyageTrails:false, darkMode:false});
  let canUseDivinePower = $derived(!state.lobby || state.lobby.host);
  let adminMode = $derived(canUseDivinePower && settings.adminMode);
  let saveError = $state('');
  let boardDrag = $state(null), requestedLook = null, requestedComparison = new Set();
  // Generation is private: each hero sees only the palace they are generating for.
  let upkeepTradeStage = $derived(state.game?.phase === 'upkeep' && state.game.upkeep?.stage === 'trade');
  let upkeepCurrent = $derived(upkeepEntry(state.game,selectedShip));
  let upkeepGiftIds = $derived(upkeepCurrent?.giftIds || []);
  let upkeepPalace = $derived(palaceById(upkeepCurrent?.palaceId));
  let upkeepGifts = $derived(palaceBoardGifts(state,upkeepPalace));
  let upkeepManaging = $derived(upkeepCanAct(state.game,selectedShip));
  let upkeepOffer = $derived(upkeepTradeStage ? state.game.upkeep.offer : null);
  let upkeepAnswering = $derived(!!upkeepOffer && upkeepOffer.to === selectedShip);
  let upkeepOffering = $derived(!!upkeepOffer && upkeepOffer.from === selectedShip);
  let upkeepTrading = $derived(state.game?.phase === 'upkeep' && !upkeepTradeStage && canTradeAtPalace(state,upkeepPalace,selectedShip));
  let upkeepLastPalace = $derived(!upkeepCurrent || upkeepEntries(state.game,selectedShip).indexOf(upkeepCurrent) + 1 >= upkeepEntries(state.game,selectedShip).length);
  let upkeepWaitingFor = $derived(state.game?.phase !== 'upkeep' ? [] : upkeepTradeStage ? [upkeepController(state.game)].filter(Boolean) : upkeepGenerating(state.game).filter(color => color !== selectedShip));
  let tradeSelection = $state({});
  let tradeView = $derived(upkeepTradeStage ? resolveTradeSelection(state,upkeepTrader(state.game),tradeSelection) : null);
  let lastTrader = $derived(upkeepTradeStage && (state.game.upkeep.trader ?? 0) + 1 >= (state.game.upkeep.traders?.length ?? 0));
  function proposeTrade() {
    if (!tradeView?.mine || !tradeView.partner) return;
    send({type:'propose-upkeep-trade',offer:{fromPalace:tradeView.mine.id,toPalace:tradeView.partner.id,give:tradeView.give,take:tradeView.take}});
  }
  const cardImage = path => /\/\d+-hidden\.webp$/.test(path || '') ? `${path}?art=hidden-v2` : path;
  let diceResponsePending = $derived(awaitingResponse(state.game?.diceResponse,selectedShip));
  let zeusResponsePending = $derived(awaitingResponse(state.game?.zeusResponse,selectedShip));
  let stormReversesPreview = $derived(stormResponsePending && /-storm-reverses\.webp$/.test(themePreview || ''));
  let stormPatronessPreview = $derived(stormResponsePending && !state.game?.doldrums && /-divine-patroness\.webp$/.test(themePreview || ''));
  let piratePreview = $derived(!!themePreview?.endsWith('-pirate-ally.webp'));
  let pirateResponse = $derived(zeusResponsePending && state.game?.zeusResponse?.pirateIntercept && !!state.game?.players?.[selectedShip]?.pirateAllies?.length);
  let zeusPreview = $derived(zeusResponsePending && !state.game?.zeusResponse?.acknowledgment && (/-will-of-zeus\.webp$/.test(themePreview || '') || piratePreview));
  let beggingResponsePending = $derived(awaitingResponse(state.game?.beggingResponse,selectedShip));
  let stormResponsePending = $derived(awaitingResponse(state.game?.stormResponse,selectedShip));
  let themeHand = $derived(state.game?.players?.[selectedShip]?.themeHand || []);
  let nightAttackCard = $derived(state.game?.phase === 'hospitality' && state.game.encounterStep === 'hosting' && state.game.palaceChoice === 'hospitality' && state.game.encounter && !state.game.encounter.needsValue && !state.game.encounter.drawPending && (!state.lobby || state.game.activePlayer === selectedShip) ? themeHand.find(card => card.endsWith('-night-attack.webp') && themeScheduleAvailable(card,state.game,themeSchedules)) : undefined);
  let trayThemeHand = $derived(mustDiscardThemes ? themeHand.filter(card => !discardSelections.includes(card)) : birdOmenCard ? themeHand.filter(card => !birdOmenSelections.includes(card)) : themeHand);
  let interVoyageCards = $derived([...new Set(themeHand)].filter(card => isThemePlayable(card) && themeSchedules[card]?.includes('voyage') && !card.endsWith('-storm-reverses.webp') && themeScheduleAvailable(card,state.game,themeSchedules) && (!card.endsWith('-intercept.webp') || interceptTargets(state,selectedShip).length) && (!card.endsWith('-leviathan.webp') || (status === 'Connected' && leviathanAvailable(state,selectedShip)))));
  let seaGodCard = $derived(themeHand.find(card => card.endsWith('-sea-god.webp') && themeScheduleAvailable(card,state.game,themeSchedules) && canPlaySeaGodCard(card)));
  let voyageThemeWindow = $derived(['voyage','storm-resolution'].includes(state.game?.themeSchedule));
  let diceResponseCards = $derived([...new Set(themeHand)].filter(card => isThemePlayable(card) && themeSchedules[card]?.includes('dice')));
  function themeCardLabel(card) { return (themeCardName(card) || '').split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' '); }
  let asyncFinish = $derived(!!state.lobby && !soloView && !!state.game?.players?.[selectedShip]?.voyageFinishPending);
  let watchedAsyncShipwreck = $derived(state.lobby && !soloView ? (state.game?.playerOrder || []).find(color => color !== selectedShip && state.game?.players?.[color]?.shipwrecked && state.game?.players?.[color]?.voyageFinishPending) : null);
  let asyncArrival = $derived(!!state.lobby && !soloView && state.game?.roundPhase === 'voyage' && !!state.game?.players?.[selectedShip]?.voyageDone && !asyncFinish && !state.game?.players?.[selectedShip]?.shipwrecked);
  let arrivalPending = $derived((state.game?.roundPhase === 'encounter' && !asyncFinish) && !!state.game?.players?.[selectedShip]?.encounterPalace && !!state.game?.players?.[selectedShip]?.voyageThemePending);
  let seaArrivalPending = $derived((state.game?.roundPhase === 'encounter' && !asyncFinish) && !state.game?.players?.[selectedShip]?.encounterPalace && !state.game?.players?.[selectedShip]?.shipwrecked && !!state.game?.players?.[selectedShip]?.voyageThemePending);
  let waitingForVoyagers = $derived(state.lobby && !soloView ? palaceWaitingVoyagers(state.game,selectedShip) : []);
  let waitingForArrivals = $derived(!!state.game?.arrivalDrawsPending && !arrivalPending && !seaArrivalPending && !mustDiscardThemes);
  let mustDiscardThemes = $derived((!state.lobby || soloView || state.game?.activePlayer === selectedShip || state.game?.roundPhase === 'encounter') && (state.game?.players?.[selectedShip]?.themeDiscardPending || (!!state.game?.players?.[selectedShip]?.lastThemeDraw && !state.game?.players?.[selectedShip]?.voyageThemePending && !['voyage','handoff'].includes(state.game?.phase))) && themeHand.length > 7);
  let discardingPlayers = $derived(playerOrder.filter(color => {
    const game=state.game, player=game?.players?.[color];
    return !!player && (game.roundPhase === 'encounter' || color === game.activePlayer) && (player.themeHandCount ?? player.themeHand?.length ?? 0) > 7 && (player.themeDiscardPending || (player.lastThemeDraw && !player.voyageThemePending && !['voyage','handoff'].includes(game.phase)));
  }));
  let discardStatus = $derived(discardingPlayers.length ? `${discardingPlayers.map(color => heroNames[color]).join(', ')} discard` : '');
  let detail = $derived(statusDetail(state.game,upkeepPalace?.name));
  let detailStatus = $derived(formatStatusDetail(detail,heroNames));
  let statusPlayers = $derived(discardingPlayers.length ? discardingPlayers : detail?.priority ? detail.players : stormHero ? [stormHero] : repairHero ? [repairHero] : sackStatus ? [state.game.activePlayer] : detail?.players || []);
  let voyageHand = $derived([...(state.game?.players?.[selectedShip]?.voyageHand || [])].sort((a,b) => voyageCardPriority(a)-voyageCardPriority(b)));
  let visibleVoyageHand = $derived(state.gameConfiguration?.simpleVoyage ? (state.game?.phase === 'voyage' && state.game?.voyageStage !== 'inter-voyage' ? voyageHand.filter(card => card === state.voyageInPlay?.[selectedShip]) : []) : voyageHand);
  function voyageCardPriority(path) { return Number(path.match(/-(\d+)\.webp$/)?.[1] ?? Infinity); }
  let arrivingDamageIds = $derived(newDamageIds(state.game, selectedShip));
  let cargo = $derived(state.game?.players?.[selectedShip]?.cargo || []);
  let watchingParis = $derived(state.game?.phase === 'paris' && !state.game?.stormEncounter && selectedShip !== 'yellow');
  let choosingSeaGod = $derived(['sea-god','sweep-choice'].includes(state.game?.stormEncounter?.stage) && (!state.lobby || state.game.activePlayer === selectedShip));
  function seaGodEligible(palace) {
    return choosingSeaGod && palace.id !== 'thebes' && openToActiveShip(state, palace) && (state.game.stormEncounter.stage !== 'sweep-choice' || palaceConnectedToSea(palace,seaAt(state.storm))) && notLastPalace(state, palace, p => openToActiveShip(state, p) && (state.game.stormEncounter.stage !== 'sweep-choice' || palaceConnectedToSea(p,seaAt(state.storm))));
  }
  let canLookHelen = $derived(!!state.game?.helenLook && (state.game.helenLook.source === 'caution' && state.game.helenLook.pendingPlayers ? state.game.helenLook.pendingPlayers.includes(selectedShip) : !state.lobby || (state.game.helenLook.player || state.game.activePlayer) === selectedShip));
  let hideBoardShips = $derived(!!state.game?.helenLook || (state.game?.phase === 'hospitality' && state.game?.encounterStep === 'helen' && state.game?.helenMode === 'compare'));
  let watchingHospitality = $derived(!asyncFinish && !arrivalPending && !seaArrivalPending && !mustDiscardThemes && !!state.lobby && !soloView && state.game?.phase === 'hospitality' && state.game.activePlayer !== selectedShip);
  let watchingIntercept = $derived(!asyncFinish && !asyncArrival && state.game?.stormEncounter?.source === 'intercept' && !!state.lobby && !soloView && state.game.activePlayer !== selectedShip);
  let watchingDamagePlayer = $derived(asyncFinish || asyncArrival ? null : watchedDamagePlayer(state, selectedShip));
  let watchedDamageEncounter = $derived(watchingDamagePlayer ? state.game?.stormGroup?.players?.[watchingDamagePlayer] || state.game?.stormEncounter : state.game?.stormEncounter);
  let stagingCargo = $derived(watchingDamagePlayer ? state.game?.players?.[watchingDamagePlayer]?.cargo || [] : watchingIntercept ? state.game?.players?.[state.game.activePlayer]?.cargo || [] : watchingParis ? state.game?.players?.yellow?.cargo || [] : watchingHospitality ? state.game?.players?.[state.game.activePlayer]?.cargo || [] : cargo);
  let comparisonTokens = $derived((state.game?.helens || []).filter(token => token.owner === (watchingHospitality ? state.game.activePlayer : selectedShip) || (!token.owner && token.palaceId === state.game?.palaceId)).sort((a,b) => Number(!!b.owner)-Number(!!a.owner)));
  let comparisonPhantoms = $derived(comparisonTokens.filter(token => (helenFaces[token.id]?.identity || token.identity) === 'illusion'));
  let shipPhantom = $derived(comparisonPhantoms.find(token => !!token.owner));
  let palacePhantom = $derived(comparisonPhantoms.find(token => !token.owner));
  let stormDisplay = $state(null);
  let stormHeading = $state(0);
  let stormAnimating = $state(false);
  let sweptDisplay = $state({});
  let stormFrame;
  // The route still ahead of the token, so a move arriving mid-flight continues from where it is.
  let stormAhead = [];
  let stormRiders = new Set();
  const isStormSite = position => stormSites.some(site => site.x/boardSize.width === position.x && site.y/boardSize.height === position.y);
  // Turn the shorter way so the printed arrow never spins a full circle.
  function turnStormTo(angle) {
    const current=untrack(() => stormHeading);
    stormHeading=current+((angle-current)%360+540)%360-180;
  }
  function resetStormAnimation(position) {
    cancelAnimationFrame(stormFrame); stormAhead=[]; stormRiders=new Set(); stormAnimating=false; stormDisplay=position; sweptDisplay={};
  }
  function animateStorm(path, ships, followTravel) {
    cancelAnimationFrame(stormFrame);
    const moving=stormAnimating;
    const route=[stormDisplay, ...path];
    for (const color of ships) { stormRiders.add(color); if (!sweptDisplay[color]) sweptDisplay[color]=stormDisplay; }
    const sites=Math.max(1, path.filter(isStormSite).length);
    const duration=Math.min(2400, 520*sites);
    // Ease in from rest; when redirected mid-flight, keep the current speed and only ease out.
    const ease=moving ? t => 1-(1-t)**2 : t => -(Math.cos(Math.PI*t)-1)/2;
    const started=performance.now();
    stormAnimating=true;
    const frame=now => {
      const t=Math.min(1,(now-started)/duration);
      const {position,heading,index}=pointAlongRoute(route,ease(t));
      stormDisplay=position; stormAhead=route.slice(index+1);
      if (followTravel) turnStormTo(heading);
      for (const color of stormRiders) sweptDisplay[color]=position;
      if (t<1) stormFrame=requestAnimationFrame(frame);
      else { stormAnimating=false; stormAhead=[]; stormRiders=new Set(); sweptDisplay={}; }
    };
    stormFrame=requestAnimationFrame(frame);
  }
  $effect(() => {
    if (!settings.animateStorm) resetStormAnimation(untrack(() => state.storm));
  });
  // At rest the arrow points at the storm's next sea; while moving it faces the way it travels.
  $effect(() => {
    const position=stormDisplay || state.storm;
    if (!stormAnimating && position) turnStormTo(stormDirectionAngle(position, !!state.game?.stormReversed));
  });
  let stormSweeping = $derived((state.game?.stormGroup && state.game.stormGroup.step > 0) || state.game?.stormGroup?.stage === 'sweeping' || ['sweeping','sweep-drop'].includes(state.game?.stormEncounter?.stage));
  let cargoLoading = $derived(roomCargoLoading(state));
  // A failed sack keeps the palace in view while its damage is loaded.
  let failedSack = $derived(state.game?.phase === 'hospitality' && state.game?.palaceChoice === 'sack' && state.game?.sack?.roll && !state.game.sack.success ? state.game.sack : null);
  let sackShipwreck = $derived((!!state.game?.sack?.loading || ['Hostage','Waylaid'].includes(state.game?.encounter?.name) && !!state.game.encounter.portPending) && wrecksShip(state.game, stagingCargo));
  let showStagingControls = $derived(!!watchingDamagePlayer || watchingIntercept && ['cargo','shipwreck'].includes(state.game?.stormEncounter?.stage) || watchingParis || watchingHospitality && (!!state.game?.encounter?.portPending || !!state.game?.sack?.loading) || ((!state.lobby || state.game?.activePlayer === selectedShip) && (state.game?.phase === 'paris' && !state.game?.stormEncounter || !!state.game?.interceptPlunder || !!state.game?.encounter?.portPending || !!state.game?.sack?.loading || ['cargo','shipwreck'].includes(state.game?.stormEncounter?.stage) || !state.game?.stormEncounter && cargoLoading && cargo.some(gift => gift.kind === 'damage' && !gift.slot))));
  let interceptSelection = $state([]);
  $effect(() => { if (!state.game?.interceptPlunder?.palaceId) interceptSelection=[]; });
  let interceptAlly = $derived(interceptAllyPalace(state.game, state.game?.stormEncounter, state.game?.stormGroup?.activePlayer));
  let plunderTarget = $derived(state.game?.interceptPlunder ? heroNames[state.game.interceptPlunder.target] || state.game.interceptPlunder.target : null);
  let showStaging = $derived(!asyncFinish && !asyncArrival && (showStagingControls || (shipView && cargoLoading && ['hospitality','end'].includes(state.game?.phase) && stagingCargo.some(gift => !gift.slot))));
  let diplomacyPayment = $derived(paymentChoice === 'diplomacy');
  let stagedAlliancePayments = $derived(state.game?.diplomacy?.alliancePayments || []);
  let activeAllianceCards = $derived(state.game?.diplomacy?.allianceCards || []);
  let activeAllianceKinds = $derived([...new Set(activeAllianceCards.map(allianceCard).filter(kind => kind && kind !== 'diplomatic-marriage'))]);
  let stagedShipSelections = $derived(stagedAlliancePayments.flatMap(payment=>payment.giftIds));
  let stagedAllyKeys = $derived(new Set(stagedAlliancePayments.flatMap(payment=>payment.selections.map(ref=>JSON.stringify([ref.rootId,ref.partId])))));
  let stagedAllianceEntries = $derived(stagedAlliancePayments.flatMap(payment=>{
    const kind=allianceCard(payment.card), options=allianceAllyPayments(state,selectedShip,kind);
    const allies=payment.selections.map(ref=>options.find(option=>option.rootId===ref.rootId && option.partId===ref.partId)).filter(Boolean);
    return [...payment.giftIds.map(id=>paymentGift(cargo,id)), ...allianceAllyPaymentGifts(allies,kind)].map(gift=>({gift,cards:[payment.card]}));
  }));
  let stagedAllianceFame = $derived(diplomacyPaymentTotal(stagedAllianceEntries));
  let allyPaymentOptions = $derived(diplomacyPayment ? activeAllianceKinds.flatMap(kind=>allianceAllyPayments(state,selectedShip,kind)).filter((option,index,all)=>!stagedAllyKeys.has(JSON.stringify([option.rootId,option.partId])) && all.findIndex(item=>item.rootId===option.rootId && item.partId===option.partId)===index) : []);
  let selectedAllyEntries = $derived(allianceAllyPaymentGifts(allySelections,null).map(gift=>({gift,cards:activeAllianceCards})));
  let allianceCategoryLabels = $derived(activeAllianceKinds.map(kind=>({'famine-relief':'Foodstuffs','military-aid':'Military','knowledge-sharing':'Knowledge and Ritual','international-style':'Elite Industry'})[kind]));
  let soldierPayment = $derived(paymentChoice === 'sack');
  let soldierTotal = $derived(paymentGifts.reduce((sum,id)=>sum+(paymentReferences(cargo,id,paymentAllowsStaging)?.length || 0),0));
  let oraclePayment = $derived(state.game?.phase === 'hospitality' && state.game?.encounterStep === 'oracle' && !state.game?.helenLook && !teukrosCard && (!state.lobby || state.game.activePlayer === selectedShip));
  let watchingOraclePayment = $derived(watchingHospitality && state.game?.encounterStep === 'oracle' && !state.game?.helenLook);
  let finishingVoyage = $derived(voyageFinishing(state.game) && !state.game?.interceptPlunder);
  let finishingPalace = $derived(finishingVoyage ? palaceById(state.game.players[state.game.activePlayer]?.encounterPalace) : null);
  let repairPalace = $derived(palaces.find(palace => canRepairAtPalace(state,palace,selectedShip)));
  let repairDamageCount = $derived(cargo.filter(isRepairTarget).length);
  let encounterNeedsRepair = $derived(repairDamageCount > 0 && palaces.some(palace => canRepairAtPalace({...state, game:{...state.game, phase:'end'}}, palace, selectedShip)));
  let encounterExitLabel = $derived(encounterNeedsRepair ? 'Continue to repair' : !state.disableHelens ? 'Continue to Helen' : endPhaseLabel);
  let afterHostingLabel = $derived(afterHostingColor === 'var(--phase-oracle)' ? 'Continue to oracle' : encounterExitLabel);
  let loadingLeavesPalace = $derived(state.game?.palaceChoice === 'hospitality' && !["Kothar's Gift",'Useful Contact','Gift to the Gods','Favorable Omen','Elite Merchant'].includes(state.game?.encounter?.name) && !/rumors-of-helen/.test(state.game?.encounter?.path || '') && !(state.game?.encounter?.name === 'Hostage' && state.game.encounter.hostageStage !== 'complete') && !(state.game?.encounter?.name === 'Waylaid' && state.game.encounter.waylaidStage === 'roll'));
  let loadingContinuesToOracle = $derived(loadingLeavesPalace && afterHostingColor === 'var(--phase-oracle)');
  let loadingContinuesToRepair = $derived(loadingLeavesPalace && afterHostingColor === 'var(--phase-repair)');
  let afterRepairLabel = $derived(state.game?.helenPending && !state.disableHelens ? 'Continue to Helen' : endPhaseLabel);
  let afterHostingColor = $derived(!state.game?.sackedPalaces?.[state.game?.palaceId]?.length && oracleSites.some(site => { const palace = palaceById(state.game?.palaceId); return palace && site.x === palace.x && site.y === palace.y; }) ? 'var(--phase-oracle)' : encounterNeedsRepair ? 'var(--phase-repair)' : !state.disableHelens ? 'var(--phase-helen)' : undefined);
  let afterHostingInk = $derived(afterHostingColor === 'var(--phase-oracle)' ? '#171717' : '#fff3e1');
  let merchantOffers = $state([]);
  let eliteMerchantActive = $derived(!watchingHospitality && !!state.game?.encounter?.eliteMerchant && !state.game.encounter.eliteMerchant.complete && state.game.phase === 'hospitality' && state.game.encounterStep === 'hosting' && state.game.palaceChoice === 'hospitality');
  let merchantOfferValue = $derived((state.game?.encounter?.eliteMerchant?.offers || []).filter(gift => merchantOffers.includes(gift.id)).reduce((sum,gift) => sum + giftFame(gift),0));
  $effect(() => { if (eliteMerchantActive) { previewShip = selectedShip; shipView = true; } });
  let seaRepair = $derived(state.game?.seaRepair);
  let seaRepairOwn = $derived(!!seaRepair && seaRepair.player === selectedShip);
  // Repairs cost a Delay card unless an Expert Healer's free repair is still unused.
  let freeRepairLeft = $derived(hasExpert(state.game?.players?.[state.game?.activePlayer]?.cargo, 'Expert Healer') && !state.game?.repairHealerUsed);
  let repairComplete = $derived(!state.game?.arrivalDrawsPending && !watchingHospitality && state.game?.phase === 'end' && !state.game?.repairDelayPending && !freeRepairLeft && (!!state.game?.repairComplete || !!repairPalace && repairDamageCount > 0 && state.game?.encounterStep !== 'helen') && (!state.lobby || state.game.activePlayer === selectedShip));

  let repairPending = $derived(!mustDiscardThemes && !repairComplete && !watchingHospitality && !!repairPalace && repairDamageCount > 0 && state.game?.encounterStep !== 'helen');
  let watchingRepair = $derived(!state.game?.arrivalDrawsPending && !asyncFinish && !mustDiscardThemes && !arrivalPending && !seaArrivalPending && !!state.lobby && !soloView && state.game?.activePlayer !== selectedShip && state.game?.phase === 'end' && (state.game?.repairComplete || (state.game?.players?.[state.game.activePlayer]?.cargo || []).some(isRepairTarget) && palaces.some(palace => canRepairAtPalace(state,palace,state.game.activePlayer))));
  let repairHero = $derived(seaRepair?.player || (repairPending || repairComplete || watchingRepair ? state.game?.activePlayer : null));
  let repairStatus = $derived(repairHero && heroNames[repairHero] ? `${heroNames[repairHero]} is repairing` : '');

  let dedicationPayment = $derived(!watchingHospitality && state.game?.phase === 'hospitality' && state.game?.encounterStep === 'hosting' && state.game?.palaceChoice === 'hospitality' && state.game?.encounter?.name === 'Gift to the Gods' && !state.game.encounter.drawPending && !state.game.encounter.portPending && !state.game.encounter.dedicationComplete && dedicationValue(cargo) !== null);
  let hostagePayment = $derived(!watchingHospitality && state.game?.phase === 'hospitality' && state.game?.encounter?.name === 'Hostage' && state.game.encounter.hostageStage === 'payment');
  let waylaidSelectedCount = $derived(paymentGifts.reduce((sum,id)=>sum+(paymentReferences(cargo,id,true)?.length || 0),0));
  let waylaidAvailableCount = $derived(waylaidGiftSelections(cargo).length);
  let selectingPayment = $derived(state.game?.stormEncounter?.source !== 'intercept' && !birdOmenCard && (eliteMerchantActive || dedicationPayment || soldierPayment || diplomacyPayment || oraclePayment || watchingOraclePayment || hostagePayment));
  let paymentAllowsStaging = $derived(oraclePayment || watchingOraclePayment || hostagePayment);
  let visiblePaymentGifts = $derived(watchingOraclePayment ? state.game?.oraclePaymentPreview || [] : paymentGifts);
  let paymentCargo = $derived(watchingOraclePayment ? state.game?.players?.[state.game.activePlayer]?.cargo || [] : cargo);
  let paymentTotal = $derived(visiblePaymentGifts.reduce((sum, id) => sum + (diplomacyPayment ? diplomacyPaymentFame(paymentGift(paymentCargo,id,paymentAllowsStaging),activeAllianceCards) : giftFame(paymentGift(paymentCargo,id,paymentAllowsStaging), (oraclePayment || watchingOraclePayment) ? 'look' : 'fame')), 0));
  let diplomacyTotal = $derived(diplomacyPaymentTotal([...stagedAllianceEntries, ...selectedAllyEntries, ...visiblePaymentGifts.map(id=>({gift:paymentGift(paymentCargo,id,paymentAllowsStaging),cards:activeAllianceCards}))]));
  let themePaymentTotal = $derived(visiblePaymentGifts.reduce((sum, id) => sum + giftFame(paymentGift(paymentCargo,id,paymentAllowsStaging),'theme'), 0));
  let availablePreviewCargo = $derived(selectingPayment && ((watchingOraclePayment) ? previewShip === state.game?.activePlayer : previewShip === selectedShip) ? remainingPaymentCargo(previewCargo,visiblePaymentGifts,paymentAllowsStaging) : previewCargo);
  $effect(() => {
    if (oraclePayment && status === 'Connected') {
      const giftIds = [...paymentGifts];
      untrack(() => send({type:'preview-oracle-payment',giftIds}));
    }
  });
  let visiblePreviewCargo = $derived(displayedShipCargo(availablePreviewCargo,lightGiftByShip[previewShip]));
  let cyclingLightGifts = $derived(availablePreviewCargo.filter(gift=>gift.slot==='gift-1').length > 1);
  let activeGift = $derived(cargo.find(gift => gift.id === draggingGift) || state.boardGifts?.[draggingGift] || (selectingPayment && paymentGift(cargo,draggingGift,paymentAllowsStaging)));
  let voyageSelecting = $derived(state.game?.voyageStage === 'select');
  let simultaneousVoyage = $derived(!!state.lobby && !soloView && state.game?.phase === 'voyage' && voyageSelecting);
  let canSelectVoyage = $derived(simultaneousVoyage && !state.game?.players?.[selectedShip]?.voyageDone && !sittingOut(state.game,selectedShip) && !state.game?.voyageCommitted?.[selectedShip]);
  let parkedAtPalace = $derived(state.game?.roundPhase === 'voyage' && !!state.game?.players?.[selectedShip]?.encounterPalace);
  let voyageShipAtPalace = $derived(parkedAtPalace || palaces.some(palace => atPalace(state.pieces?.[selectedShip], palace) || atPalace(state.pieces?.[selectedShip], gridNodeById(palace.node))));
  let voyageHasStorm = $derived(!state.game?.doldrums && !state.game?.players?.[selectedShip]?.fairWind && !!voyageCards.find(card => card.id === state.voyages?.[selectedShip])?.storm);
  let reachable = $derived(parkedAtPalace ? [] : reachableFor(state, selectedShip));
  let stormChoice = $derived(state.game?.players?.[selectedShip]?.stormChoice);
  let needsStormChoice = $derived(!state.game?.doldrums && !state.game?.players?.[selectedShip]?.fairWind && !!voyageCards.find(card => card.id === state.voyages?.[selectedShip])?.storm && !stormChoice && state.game?.players?.[selectedShip]?.preappliedStormPath !== state.voyageInPlay?.[selectedShip]);
  let reachableIds = $derived(new Set(reachable.map(n => n.id)));
  // Other seats watch the active voyager's movement options without being able to choose them.
  let watchedVoyager = $derived(state.lobby && state.game?.phase === 'voyage' && state.game.voyageStage === 'resolve' && state.game.activePlayer !== selectedShip && !state.game.stormEncounter && !!state.voyages?.[state.game.activePlayer] && !state.game.players?.[state.game.activePlayer]?.voyageDone && !state.game.players?.[state.game.activePlayer]?.encounterPalace ? state.game.activePlayer : null);
  let watchedReachableIds = $derived(new Set(watchedVoyager ? reachableFor(state, watchedVoyager).map(n => n.id) : []));
  onMount(() => {
    let stopped = false, timer;
    try { const saved=JSON.parse(localStorage.getItem('stormy-seas-settings') || '{}'); settings.showVoyageTrails=saved.showVoyageTrails === true; settings.compactMode=saved.compactMode === true; settings.hideIslandBorders=saved.hideIslandBorders !== false; settings.animateStorm=saved.animateStorm !== false; settings.animateCardDraws=saved.animateCardDraws === true; /* Settings saved before version 2 take the new bar defaults: phase bar on, turn indicator off. */ const barsSaved=saved.settingsVersion === 2; settings.showTurnTracker=!barsSaved || saved.showTurnTracker !== false; settings.showTurnIndicator=barsSaved && saved.showTurnIndicator === true; settings.showDeckTray=saved.showDeckTray !== false; settings.hoverSea=saved.hoverSea === true; settings.stormHighlight=saved.stormHighlight !== false; settings.debugGeometry=saved.debugGeometry === true; settings.adminMode=saved.adminMode === true; settings.ignoreStorm=saved.ignoreStorm === true; settings.dragHelens=saved.dragHelens === true; settings.darkMode=saved.darkMode === true; } catch {}
    async function connect() {

      if (stopped) return;
      let firstSnapshot = true, viewBase;
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${encodeURIComponent(room)}&token=${encodeURIComponent(token)}&view=game-v3&captain=${captainVersion}`);
      socket.onopen = () => { requestedLook=null; requestedComparison.clear(); lookReveal=null; send({type:'set-admin-mode',enabled:adminMode,ignoreStorm:settings.ignoreStorm}); };
      socket.onmessage = e => {
        let message = JSON.parse(e.data);
        if (message.type === 'captain-score') {
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({type:'captain-scores', request:message.request, scores:scoreMoves(message.rows)}));
          return;
        }
        if (message.view || message.patch) {
          // The first update carries the whole view; later ones patch it. Reconnect for a fresh view if a patch does not fit.
          try { const {view, patch, ...flags}=message; viewBase = view ?? applyViewPatch(viewBase, patch); message = {...viewBase, ...flags}; }
          catch { socket.close(); return; }
        }
        if (message.type === 'game-save') {
          const url=URL.createObjectURL(new Blob([JSON.stringify(message.save,null,2)],{type:'application/json'}));
          const link=document.createElement('a'); link.href=url; link.download='stormy-seas-save.json'; link.click(); URL.revokeObjectURL(url); saveError=''; return;
        }
        if (message.type === 'game-save-error') { saveError=message.message; return; }
        if (message.type === 'helen-look-reveal') { lookReveal=message.reveal; return; }
        if (message.type === 'helen-reveal') { if (message.reveal.tokenId) helenFaces[message.reveal.tokenId] = {identity:message.reveal.identity,faceUp:true}; return; }
        status = 'Connected';
        const oldStep = state.game?.encounterStep;
        const wasOracle = state.game?.phase === 'hospitality' && oldStep === 'oracle' && !state.game?.helenLook;
        if (oldStep === 'hosting' && message.game?.encounterStep === 'helen' && message.game.helenMode === 'transfer' && message.game.palaceChoice === 'sack') helenFlights = automaticHelenFlights(state, message);
        const wasPalaceApproach = state.game?.phase === 'hospitality' && (['diplomacy','sack'].includes(state.game?.palaceChoice) || state.game?.palaceChoice === 'hospitality' && !!state.game?.encounter);
        const wasAtPort = state.game?.phase === 'paris' && !state.game?.stormEncounter && selectedShip === 'yellow' || !!state.game?.encounter?.portPending || !!state.game?.sack?.loading || ['cargo','shipwreck'].includes(state.game?.stormEncounter?.stage);
        const initialSnapshot = firstSnapshot;
        const drawnCards = settings.animateCardDraws && !firstSnapshot ? findDrawnCards(state, message, selectedShip) : [];
        firstSnapshot = false;
        const previousShip = selectedShip;
        const previousPhase = state.game?.phase;
        const previousActivePlayer = state.game?.activePlayer;
        const previousHostageStage = state.game?.encounter?.hostageStage;
        const previousTrialStage = state.game?.trialMeeting?.stage;
        const previousInsideInformation = state.game?.insideInformation;
        const wasWatchingHospitality = watchingHospitality;
        const previousWatchedDamagePlayer = watchingDamagePlayer;
        const previousIntercept = state.game?.stormEncounter?.source === 'intercept';
        const previousVoyage = state.voyageInPlay?.[selectedShip];
        if (message.storm && (initialSnapshot || message.reset || !state.storm || !settings.animateStorm || matchMedia('(prefers-reduced-motion: reduce)').matches)) {
          resetStormAnimation(message.storm);
        } else if (message.storm && state.storm && (message.storm.x !== state.storm.x || message.storm.y !== state.storm.y)) {
          const carried = Object.keys(message.pieces || {}).filter(color => {
            const before=state.pieces?.[color], after=message.pieces[color];
            return before && after && before.x===state.storm.x && before.y===state.storm.y && after.x===message.storm.x && after.y===message.storm.y;
          });
          if (message.historyStep) {
            // Scrubbing history: head straight back the short way from wherever the token is.
            const from=normalized(nearestSite(stormDisplay || state.storm, stormSites));
            turnStormTo(stormDirectionAngle(message.storm, !!message.game?.stormReversed));
            animateStorm(shortestStormPath(from,message.storm),carried,false);
          } else {
            animateStorm([...stormAhead, ...stormAnimationPath(state.storm,message.storm,!!message.game?.stormReversed)],carried,true);
          }
        }
        authoritativeState = message;
        const reconciled = reconcilePendingActions(message, pendingGiftActions, pendingHelenSwap);
        pendingGiftActions = reconciled.gifts; pendingHelenSwap = reconciled.swap;
        state = predictHelenSwap(predictGiftFlips(message, pendingGiftActions), pendingHelenSwap?.player);
        if (state.game?.phase !== previousPhase || selectedShip !== previousShip) delayPreview=false;
        if (insideTargetPending && (state.game?.insideInformation || state.game?.zeusResponse)) { insideCard=null; insideTargetPending=false; }
        if (state.game?.trialMeeting && state.game.trialMeeting.stage !== previousTrialStage) { shipView=false; themePreview=null; expertPreview=null; viewedLocation=null; viewedPalace=null; }
        if (message.reset) {
          settingsDialog?.close(); previewShip=selectedShip; shipView=true;
          viewedLocation=null; viewedPalace=null; palacePopup=null; paymentGifts=[]; paymentChoice=null;
          pendingTheme=null; themePreview=null; expertPreview=null; voyagePreview=null; delayPreview=false; sequencePreview=false;
          for (const color of Object.keys(heroColors)) try { localStorage.removeItem(`stormy-seas-sequence-hidden:${new URLSearchParams(location.search).get('room') || ''}:${color}`); } catch {}
          sequenceHiddenVersion++;
          dragPreview=null; draggingGift=null; boardDrag=null; helenFaces={}; lookReveal=null; requestedLook=null;
          cardFlights=[]; helenFlights=[]; birdOmenCard=null; birdOmenSelections=[]; discardSelections=[];
        }
        if (selectedShip !== previousShip) {
          previewShip = selectedShip;
          discardSelections = [];
          viewedLocation = null; viewedPalace = null; shipView = false;
          paymentGifts = [];
          paymentChoice = null;
          themePreview = null;
          voyagePreview = state.voyageInPlay?.[selectedShip] || null;
          dragPreview = null;
          draggingGift = null;
          boardDrag = null;
          helenFaces = {}; requestedComparison.clear();
          lookReveal = null;
          requestedLook = null;
        }
        if (mustDiscardThemes) { themePreview=null; expertPreview=null; viewedPalace=null; viewedLocation=null; }
        if (!message.game?.players?.[selectedShip]?.themeHand || message.game.players[selectedShip].themeHand.length <= 7) discardSelections=[];
        else discardSelections=discardSelections.filter(card => message.game.players[selectedShip].themeHand.includes(card)).slice(0, message.game.players[selectedShip].themeHand.length - 7);
        const validPaymentGifts = paymentGifts.filter(id => paymentGift(state.game?.players?.[selectedShip]?.cargo || [], id, (state.game?.phase === 'hospitality' && state.game?.encounterStep === 'oracle') || (state.game?.phase === 'end' && state.game?.roundPhase !== 'voyage')));
        if (validPaymentGifts.length !== paymentGifts.length) paymentGifts = validPaymentGifts;
        if (state.voyageInPlay?.[selectedShip] !== previousVoyage || !state.game?.players?.[selectedShip]?.voyageHand?.includes(voyagePreview)) voyagePreview=state.voyageInPlay?.[selectedShip] || null;
        if (themePreview && !message.game?.players?.[selectedShip]?.themeHand?.includes(themePreview) && !message.game?.players?.[selectedShip]?.pirateAllies?.includes(themePreview)) themePreview=null;
        if (birdOmenCard && (!message.game?.players?.[selectedShip]?.themeHand?.includes(birdOmenCard) || message.game?.phase !== 'hospitality' || message.game?.encounterStep !== 'oracle' || selectedShip !== previousShip)) { birdOmenCard=null; birdOmenSelections=[]; }
        cardFlights = cardFlights.filter(flight => message.game?.players?.[selectedShip]?.[`${flight.kind}Hand`]?.includes(flight.card));
        if (drawnCards.length) animateDrawnCards(drawnCards);
        pendingTheme = null;
        if (oldStep !== state.game?.encounterStep) { helenFaces = {}; requestedComparison.clear(); }
        if (state.game?.phase === 'hospitality' && state.game?.encounterStep === 'helen' && state.game?.helenMode === 'compare' && (!state.lobby || state.game.activePlayer === selectedShip)) {
          for (const token of comparisonTokens) {
            if (!helenFaces[token.id] && !requestedComparison.has(token.id)) {
              requestedComparison.add(token.id);
              send({type:'reveal-helens',palaceId:state.game.palaceId,side:token.owner ? 'ship' : 'palace'});
            }
          }
        }
        const look=state.game?.helenLook;
        if (['caution','escape'].includes(look?.source)) { themePreview=null; viewedLocation=null; viewedPalace=null; shipView=false; paymentChoice=null; }
        if (!look || !look.tokenId) { lookReveal=null; requestedLook=null; }
        else if (look.source !== 'escape' && look.tokenId && !lookReveal && requestedLook!==look.tokenId && canLookHelen) { requestedLook=look.tokenId; send({type:'look-at-helen',tokenId:look.tokenId}); }
        const atPort = state.game?.phase === 'paris' && !state.game?.stormEncounter && selectedShip === 'yellow' || !!state.game?.encounter?.portPending || !!state.game?.sack?.loading || ['cargo','shipwreck'].includes(state.game?.stormEncounter?.stage);
        const isOracle = state.game?.phase === 'hospitality' && state.game?.encounterStep === 'oracle' && !state.game?.helenLook;
        if (isOracle !== wasOracle) { paymentGifts = []; if (isOracle) { previewShip = selectedShip; if (!wasAtPort) shipView = true; } else shipView = false; }
        if (initialSnapshot && isOracle && (!state.lobby || state.game.activePlayer === selectedShip)) paymentGifts = state.game.oraclePaymentPreview || [];
        if ((initialSnapshot || !wasPalaceApproach) && state.game?.phase === 'hospitality' && (['diplomacy','sack'].includes(state.game?.palaceChoice) || state.game?.palaceChoice === 'hospitality' && state.game?.encounter)) { previewShip = state.game.activePlayer; shipView = true; }
        if (atPort && !wasAtPort) shipView = true;
        else if (wasAtPort && !atPort && !isOracle) { shipView = dedicationPayment; if (dedicationPayment) { previewShip=selectedShip; paymentGifts=[]; } }
        if (state.game?.encounter?.hostageStage === 'payment' && previousHostageStage !== 'payment' && (!state.lobby || state.game.activePlayer === selectedShip)) { paymentGifts=[]; previewShip=selectedShip; shipView=true; }
        if (repairComplete || repairPending || seaRepairOwn) { previewShip=selectedShip; shipView=true; paymentChoice=null; paymentGifts=[]; }
        else if (previousPhase === 'end' && state.game?.phase !== 'end') { paymentGifts = []; paymentChoice = null; shipView = false; }
        if (previousPhase !== state.game?.phase && state.game?.phase === 'welcome') { previewShip = selectedShip; shipView = true; }
        // Trial combat opens on the battlefield, not the expanded ship, including after a reset.
        if (state.game?.phase === 'trial-unimplemented' && (previousPhase !== 'trial-unimplemented' || message.reset)) shipView = false;
        else if (previousPhase === 'welcome' && state.game?.phase !== 'welcome') shipView = state.game?.phase === 'paris' && selectedShip === 'yellow';
        if (watchingParis && !zeusResponsePending) { previewShip='yellow'; shipView=true; viewedLocation=null; viewedPalace=null; themePreview=null; }
        else if (watchingHospitality && !zeusResponsePending && !diceResponsePending) { previewShip=state.game.activePlayer; viewedLocation=null; viewedPalace=null; themePreview=null; paymentChoice=null; }
        else if (watchingRepair) { if (initialSnapshot || previousPhase !== 'end' || previousActivePlayer !== state.game.activePlayer) { previewShip=state.game.activePlayer; shipView=true; handsView=false; viewedLocation=null; viewedPalace=null; themePreview=null; } }
        else if (wasWatchingHospitality) { previewShip=selectedShip; shipView=false; }
        else if (previousPhase === 'paris' && state.game?.phase !== 'paris') { previewShip=selectedShip; shipView=state.game?.phase === 'welcome'; }
        if (state.game?.stormEncounter?.source === 'intercept' && (initialSnapshot || !previousIntercept)) { previewShip=state.game.activePlayer; shipView=['cargo','shipwreck'].includes(state.game.stormEncounter.stage); handsView=false; themePreview=null; expertPreview=null; viewedLocation=null; viewedPalace=null; paymentChoice=null; }
        else if (watchingIntercept && ['cargo','shipwreck'].includes(state.game.stormEncounter.stage)) { previewShip=state.game.activePlayer; shipView=true; handsView=false; }
        else if (previousIntercept && state.game?.stormEncounter?.source !== 'intercept') { previewShip=selectedShip; shipView=false; }
        if (watchingDamagePlayer) { previewShip=watchingDamagePlayer; shipView=true; handsView=false; themePreview=null; expertPreview=null; viewedLocation=null; viewedPalace=null; paymentChoice=null; }
        else if (previousWatchedDamagePlayer && !watchingHospitality) { previewShip=selectedShip; shipView=false; }
        if (state.game?.insideInformation?.actor === selectedShip && (initialSnapshot || !previousInsideInformation)) { shipView=true; handsView=true; insideSelection=null; }
      };
      socket.onclose = e => { insideTargetPending=false; pendingGiftActions = []; pendingHelenSwap = null; if (authoritativeState) state = authoritativeState; const close = connectionClose(e); status = close.status; if (!stopped && close.retry) timer = setTimeout(connect, 1500); };
    }
    connect().catch(() => status = 'Unable to connect');
    return () => { stopped = true; clearTimeout(timer); cancelAnimationFrame(stormFrame); socket?.close(); };
  });
  let teukrosOptions = $derived(teukrosCard ? teukrosPayments(state, selectedShip) : []);
  let alliesView = $state(false);
  let canOpenAllies = $derived(!!teukrosCard || !!raidCard || usesAdjacentAllies(themePreview) || (diplomacyPayment && activeAllianceKinds.length > 0));
  $effect(() => { if (!canOpenAllies) alliesView = false; });
  let pendingTheme = null;
  let hiddenCard = $state(null);
  let patronessChoice = $state(false), leviathanChoice = $state(false), interceptChoice = $state(false), interceptCard = $state(null), interceptTarget = $state(null);
  let choosingInterceptHero = $derived(interceptChoice && themePreview?.endsWith('-intercept.webp'));
  let choosingLeviathanHero = $derived(leviathanChoice && themePreview?.endsWith('-leviathan.webp'));
  let interceptSites = $derived(interceptTarget ? interceptLocations(state, selectedShip, interceptTarget) : []);
  let diceCard = $state(null), diceTarget = $state(''), diceDelta = $state(0);
  let diceMagnitude = $derived(diceCard?.includes('will-of-zeus') ? 2 : diceCard?.includes('divine-patroness') ? 1 : 0);
  let selectedDiceRoll = $derived.by(() => {
    const game=state.game;
    if (game?.stormGroup) return game.stormGroup.players?.[diceTarget]?.stage === 'result' ? game.stormGroup.players[diceTarget].roll : null;
    if (game?.stormEncounter) return game.stormEncounter.stage === 'result' ? game.stormEncounter.roll : null;
    if (game?.palaceChoice === 'diplomacy') return game.diplomacy?.roll;
    if (game?.palaceChoice === 'sack') return game.sack?.roll;
    const encounter=game?.encounter;
    return hospitalityDiceRoll(encounter);
  });
  function startDiceCard(card) { diceCard=card; diceTarget=state.game.stormGroup && state.game.stormGroup.players?.[state.game.activePlayer]?.stage !== 'result' ? Object.keys(state.game.stormGroup.players).find(color => state.game.stormGroup.players[color].stage === 'result') : state.game.activePlayer; diceDelta=card.includes('will-of-zeus') ? 2 : card.includes('divine-patroness') ? 1 : 0; themePreview=null; }
  function submitDiceCard(index) { if (!selectedDiceRoll || !diceScheduleAvailable(state.game)) return; send({type:'play-dice-theme',path:diceCard,target:diceTarget,index,delta:diceDelta}); diceCard=null; }
  function highlightedForPlayer(card) {
    const schedule=highlightedThemeSchedule(card,state.game,themeSchedules,selectedShip);
    if (card?.endsWith('-leviathan.webp') && !(status === 'Connected' && leviathanAvailable(state,selectedShip)) || card?.endsWith('-intercept.webp') && !interceptTargets(state,selectedShip).length || schedule === 'oracle' && !canPlayOracleDraw(card)) return null;
    return ['sack-palace','hospitality','oracle'].includes(schedule) && state.game?.activePlayer !== selectedShip ? null : schedule;
  }
  function chooseInterceptHero(target) {
    if (!choosingInterceptHero || status !== 'Connected' || !interceptTargets(state,selectedShip).includes(target)) return;
    const card=themePreview, sites=interceptLocations(state,selectedShip,target);
    if (sites.length===1) send({type:'play-intercept',path:card,target,palaceId:sites[0].id});
    else { interceptCard=card; interceptTarget=target; }
    interceptChoice=false; themePreview=null; shipView=false;
  }
  function chooseLeviathanHero(target) {
    if (!choosingLeviathanHero || status !== 'Connected' || !leviathanTargets(state).includes(target)) return;
    send({type:'play-leviathan',path:themePreview,target});
    leviathanChoice=false; themePreview=null; shipView=false;
  }
  function canPlaySeaGodCard(card) { return !card?.endsWith('-sea-god.webp') || hasSeaGodDestination(state,selectedShip); }
  function canPlayHiddenCard(card) { return !/\/\d+-hidden\.webp$/.test(card || '') || canPlayHidden(state,selectedShip); }
  function canPlayOracleDraw(card) { return !oracleDrawRegions(card) || !!((state.themeDrawCount ?? state.decks?.theme?.draw?.length ?? 0) + (state.decks?.theme?.discard?.length || 0)); }
  function canPlayMarriage(card) { return allianceCard(card) !== 'diplomatic-marriage' || !!marriagePrincess(state.game,selectedShip); }
  function playTheme(card, schedule = state.game?.themeSchedule) {
    if (zeusResponsePending && schedule === 'theme' && /-will-of-zeus\.webp$/.test(card)) { send({type:'play-theme',path:card}); themePreview=null; return; }
    if (schedule === 'dice' && isThemePlayable(card) && diceScheduleAvailable(state.game)) { startDiceCard(card); return; }
    if (!isThemePlayable(card) || !canPlayMarriage(card) || !canPlayOracleDraw(card) || !canPlayHiddenCard(card) || !canPlaySeaGodCard(card) || pendingTheme || status !== 'Connected' || !themeScheduleAvailable(card,state.game,themeSchedules) || (themeSchedules[card]?.length > 1 && (!themeSchedules[card].includes(schedule) || schedule !== state.game.themeSchedule)) || (state.lobby && state.game?.activePlayer !== selectedShip && !card.endsWith('-man-overboard.webp'))) return;
    if (/\/\d+-hidden\.webp$/.test(card)) { hiddenCard=card; themePreview=null; shipView=false; return; }
    if (hermesRegions(card)) { hermesCard=card; hermesMoves=Object.fromEntries((state.game?.helens || []).filter(t=>!t.owner && hermesRegions(card).includes(palaceGeography[t.palaceId]?.land)).map(t=>[t.id,t.palaceId])); themePreview=null; shipView=false; return; }
    if (/\/\d+-man-overboard\.webp$/.test(card)) { manOverboardCard=card; manOverboardActor=selectedShip; manOverboardTarget=null; manOverboardSelected=null; themePreview=null; shipView=false; return; }
    if (/\/\d+-intercept\.webp$/.test(card)) { if (['voyage','trade'].includes(schedule) && interceptTargets(state,selectedShip).length) { interceptChoice=true; } return; }
    if (/\/\d+-leviathan\.webp$/.test(card)) { if (leviathanTargets(state).length) { leviathanChoice=true; } return; }
    if (/\/\d+-divine-patroness\.webp$/.test(card)) { patronessChoice=true; return; }
    if (/\/\d+-inside-information\.webp$/.test(card)) { insideCard=card; themePreview=null; handsView=true; shipView=true; return; }
    if (/\/\d+-trickery\.webp$/.test(card)) { trickeryCard=card; themePreview=null; handsView=true; shipView=true; return; }
    if (/\/\d+-bird-omen\.webp$/.test(card)) { birdOmenCard=card; birdOmenSelections=[]; themePreview=null; shipView=false; return; }
    if (/\/\d+-desertion\.webp$/.test(card)) { desertionCard=card; themePreview=null; return; }
    if (/\/\d+-sea-peoples-raid\.webp$/.test(card)) { raidCard=card; raidSelections=[]; themePreview=null; alliesView=true; return; }
    if (/\/\d+-untimely-loss\.webp$/.test(card)) { untimelyCard=card; untimelySelection=null; themePreview=null; handsView=false; previewShip=selectedShip; shipView=true; return; }
    if (/\/\d+-news-from-teukros\.webp$/.test(card)) { teukrosCard=card; teukrosSelection=null; themePreview=null; alliesView=true; return; }
    pendingTheme=card;
    send({type:'play-theme',path:card});
  }
  async function animateDrawnCards(cards) {
    const pending=cards.map((card,index) => ({...card,id:++nextCardFlight,delay:card.kind === 'voyage' ? index*110 : 0,pending:true}));
    cardFlights=[...cardFlights,...pending];
    await Promise.all(pending.map(({card}) => {
      const image=new Image(); image.src=card;
      return image.decode().catch(() => {});
    }));
    await tick();
    const ready=pending.flatMap(flight => {
      if (!cardFlights.some(item => item.id === flight.id)) return [];
      const deck=document.querySelector(`[data-deck-kind="${flight.kind}"]`);
      const hand=document.querySelector(`[data-hand-kind="${flight.kind}"]`);
      const target=[...(hand?.querySelectorAll('[data-card-path]') || [])].find(card => card.dataset.cardPath === flight.card);
      if (!deck || !target) return [];
      const from=deck.getBoundingClientRect(), to=target.getBoundingClientRect();
      if (!from.width || !to.width) return [];
      return [{...flight,pending:false,x:to.left,y:to.top,width:to.width,dx:from.left-to.left}];
    });
    const ids=new Set(pending.map(flight => flight.id));
    cardFlights=[...cardFlights.filter(flight => !ids.has(flight.id)),...ready];
  }
  function beginBoardDrag(event, type, color = selectedShip) {
    if (!adminMode || event.button !== 0 || status !== 'Connected') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    boardDrag={type,color,pointerId:event.pointerId,position:type==='ship' ? {...state.pieces[color]} : {...state.storm}, startX:event.clientX, startY:event.clientY, moved:false};
  }
  function updateBoardDrag(event) {
    if (!boardDrag || boardDrag.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX-boardDrag.startX,event.clientY-boardDrag.startY) < 5 && !boardDrag.moved) return;
    boardDrag.moved=true;
    const rect=boardElement.getBoundingClientRect();
    boardDrag.position={x:Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height))};
  }
  function endBoardDrag(event, cancel=false) {
    if (!boardDrag || boardDrag.pointerId !== event.pointerId) return;
    if (!cancel && boardDrag.moved) {
      suppressDragClick=true;
      if (adminMode && boardDrag.type === 'ship' && state.lobby?.solo) send({type:'solo-move-ship',ship:boardDrag.color,...nearestShipSite(boardDrag.position)});
      else if (adminMode) send({type:boardDrag.type==='ship' ? 'admin-move-ship' : 'admin-move-storm',...(boardDrag.type === 'ship' ? nearestShipSite(boardDrag.position) : boardDrag.position)});
    }
    boardDrag=null;
  }
  function saveSettings() { try { localStorage.setItem('stormy-seas-settings',JSON.stringify(settings)); } catch {} }
  const palaceGifts = palace => palaceBoardGifts(state, palace);
  // A wider palace close-up, still kept on the board.
  const zoomedCloseupBounds = (center, scale) => { const base = palaceCloseupBounds(center), width = base.width * scale, height = base.height * scale; return {x:Math.max(0,Math.min(boardSize.width-width,center.x-width/2)), y:Math.max(0,Math.min(boardSize.height-height,center.y-height/2)), width, height}; };
  function openPalace(palace, event) {
    const rect=event.currentTarget.getBoundingClientRect();
    palacePopup={id:palace.id,x:Math.max(8,Math.min(window.innerWidth-248,rect.right+8)),y:Math.max(8,Math.min(window.innerHeight-300,rect.top))};
  }
  function automaticHelenFlights(previous, next) {
    if (!boardElement || !shipPreview) return [];
    const board=boardElement.getBoundingClientRect(), ship=shipPreview.getBoundingClientRect();
    const position=token => token.owner ? {x:ship.left + ship.width * .4603, y:ship.top + ship.height * .3604} : {x:board.left + token.x * board.width, y:board.top + token.y * board.height};
    return (next.game.helens || []).flatMap(token => {
      const old=(previous.game?.helens || []).find(item=>item.id===token.id);
      if (!old || (old.owner===token.owner && old.palaceId===token.palaceId)) return [];
      const from=position(old), to=position(token);
      return [from.x,from.y,to.x,to.y].every(Number.isFinite) ? [{id:token.id,from,to,size:board.width*.04}] : [];
    });
  }
  /** @param {import('../contracts.ts').RoomAction} action */
  function selectDestination(node) {
    if (parkedAtPalace) return;
    if (voyageSelecting) { commitSelectedVoyage(); return; }
    send({type:'move-ship',ship:selectedShip,node});
  }
  function commitSelectedVoyage() {
    const path=state.voyageInPlay?.[selectedShip];
    if (status !== 'Connected' || !path || voyagePreview !== path || state.game?.voyageCommitted?.[selectedShip]) return;
    send({type:'commit-voyage',path});
  }
  function moveStormNow() {
    if (voyageSelecting || parkedAtPalace) return;
    send({type:'choose-storm-order',choice:'before'});
  }
  async function loadGame(event) {
    const input=event.currentTarget, file=input.files?.[0];
    input.value='';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { saveError='Save file is too large.'; return; }
    try { const save=JSON.parse(await file.text()); saveError=''; send({type:'load-game',save}); }
    catch { saveError='Could not read that save file.'; }
  }
  function send(action) { if (soloViewOverride) return; if (!action.type.startsWith('trial-') && !['set-admin-mode','set-disable-trial-combat','set-advanced-trial-combat','set-cyprus-one-region','reset-game','configure-game','history-back','history-forward','save-game','load-game','toggle-end-screen','pick-hero'].includes(action.type) && !(action.type === 'begin-game' && state.lobby?.host && state.game?.phase === 'welcome') && !(adminMode && ['admin-cycle-season','admin-cycle-player','admin-move-helen'].includes(action.type)) && state.lobby?.started && state.game?.activePlayer !== selectedShip && !(diceResponsePending && ['pass-dice-response','play-dice-theme'].includes(action.type)) && !(action.type === 'play-dice-theme' && state.game?.trialMeeting?.simple) && !(zeusResponsePending && (action.type === 'pass-zeus-response' || action.type === 'cancel-with-zeus' || action.type === 'cancel-with-pirate-ally' || action.type === 'play-theme' && /-will-of-zeus\.webp$/.test(action.path || ''))) && !isStormResponseAction(state.game,selectedShip,action) && !isBeggingResponseAction(state.game,selectedShip,action) && !(state.game?.soloStormResponse && ['pass-solo-storm-response','play-man-overboard'].includes(action.type)) && !(action.type === 'finish-helen-year' && state.game?.phase === 'helen-year') && !(action.type==='play-man-overboard' && !!manOverboardCard) && !(canSelectVoyage && ['play-voyage','commit-voyage','rotate-voyage'].includes(action.type)) && !(state.game?.roundPhase === 'encounter' && ['draw-arrival-themes','discard-excess-theme','discard-excess-themes'].includes(action.type)) && !(state.game?.stormGroup?.stage === 'preparing' && state.game.stormGroup.players?.[selectedShip]?.stage === 'cargo' && action.type === 'repair-with-rope') && !(asyncFinish && action.type === 'finish-voyage') && !(canLookHelen && ['caution','escape'].includes(state.game?.helenLook?.source) && ['look-at-helen','select-escape-helen','finish-helen-look'].includes(action.type)) && !(action.type === 'trial-meeting-choice' && state.game?.trialMeeting?.players.includes(selectedShip)) && !((upkeepManaging || upkeepAnswering || upkeepOffering) && ['finish-upkeep','move-upkeep-gift','move-all-upkeep-gifts','flip-upkeep-gift','stack-gifts','split-gift','trade-upkeep-gift','propose-upkeep-trade','answer-upkeep-trade','cancel-upkeep-trade'].includes(action.type))) return; if (socket?.readyState === WebSocket.OPEN) { if (action.type === 'swap-helens') { if (pendingHelenSwap) return; pendingHelenSwap = {sequence:++nextHelenSwapId, player:selectedShip}; state = predictHelenSwap(state, selectedShip); action = {...action, clientSwapId:pendingHelenSwap.sequence}; } if (['flip-cargo','flip-upkeep-gift','move-cargo','move-upkeep-gift','stack-gifts'].includes(action.type)) { const sequence = ++nextGiftActionId; pendingGiftActions = [...pendingGiftActions, {...action, sequence, player:selectedShip}]; state = predictGiftFlips(state, [pendingGiftActions.at(-1)]); action = {...action, clientFlipId:sequence}; } socket.send(JSON.stringify(action)); } }
  function helenImage(token) { return helenFaces[token.id]?.faceUp ? `/assets/tokens/helen-${helenFaces[token.id].identity}.webp` : token.identity ? `/assets/tokens/helen-${token.identity}.webp` : '/assets/tokens/helen-back.webp'; }
  function shipHelenImage(color) { const token=state.game?.helens?.find(item=>item.owner===color); return token?.identity ? `/assets/tokens/helen-${token.identity}.webp` : '/assets/tokens/helen-back.webp'; }
  function mapZoom(viewport) {
    let zoom = 1, pinch = null;
    function setZoom(next, x, y) {
      next = Math.max(1, Math.min(4, next));
      const rect = viewport.getBoundingClientRect();
      const anchorX = x - rect.left - viewport.clientLeft;
      const anchorY = y - rect.top - viewport.clientTop;
      const ratio = next / zoom;
      const left = (viewport.scrollLeft + anchorX) * ratio - anchorX;
      const top = (viewport.scrollTop + anchorY) * ratio - anchorY;
      zoom = next;
      viewport.style.setProperty('--map-zoom', zoom);
      viewport.scrollLeft = left;
      viewport.scrollTop = top;
    }
    function wheel(event) {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientWidth : 1;
      if (event.shiftKey) {
        viewport.scrollLeft += (event.deltaX || event.deltaY) * unit;
      } else {
        if (event.deltaY) setZoom(zoom * Math.exp(-event.deltaY * unit * 0.002), event.clientX, event.clientY);
        viewport.scrollLeft += event.deltaX * unit;
      }
    }
    function touchStart(event) {
      if (event.touches.length === 2) {
        const [a, b] = event.touches;
        pinch = { distance: Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY), zoom };
      }
    }
    function touchMove(event) {
      if (!pinch || event.touches.length !== 2) return;
      event.preventDefault();
      const [a, b] = event.touches;
      if (pinch.distance) setZoom(pinch.zoom * Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY) / pinch.distance, (a.clientX+b.clientX)/2, (a.clientY+b.clientY)/2);
    }
    function touchEnd(event) { if (event.touches.length < 2) pinch = null; }
    viewport.addEventListener('wheel', wheel, { passive:false });
    viewport.addEventListener('touchstart', touchStart, { passive:true });
    viewport.addEventListener('touchmove', touchMove, { passive:false });
    viewport.addEventListener('touchend', touchEnd);
    viewport.addEventListener('touchcancel', touchEnd);
    return { destroy() {
      viewport.removeEventListener('wheel', wheel);
      viewport.removeEventListener('touchstart', touchStart);
      viewport.removeEventListener('touchmove', touchMove);
      viewport.removeEventListener('touchend', touchEnd);
      viewport.removeEventListener('touchcancel', touchEnd);
    } };
  }
  function beginDiplomacyPayment() { paymentGifts = []; paymentChoice = 'diplomacy'; shipView = true; }
  // Diplomacy takes gifts at once: the gameplay box is the drop zone until the roll.
  let diplomacyAwaitingRoll = $derived(state.game?.phase === 'hospitality' && state.game?.palaceChoice === 'diplomacy' && !state.game.diplomacy?.roll && !state.game.diplomacy?.automatic && !state.game.diplomacy?.beggedOff && !watchingHospitality && (!state.lobby || state.game.activePlayer === selectedShip));
  $effect(() => { if (diplomacyAwaitingRoll && untrack(() => paymentChoice) !== 'diplomacy') untrack(beginDiplomacyPayment); });
  function rollDiplomacy() { send({type:'roll-diplomacy',giftIds:paymentGifts,selections:allySelections.map(({rootId,partId})=>({rootId,partId}))}); cancelGiftPayment(); }
  let diplomacyRollLabel = $derived(paymentGifts.length || allySelections.length ? 'Spend gifts and roll' : stagedAllianceFame ? `Roll with ${stagedAllianceFame} staged fame` : 'Roll without gifts');
  function cancelGiftPayment() { paymentChoice = null; paymentGifts = []; allySelections = []; }
  function selectAllyPayment(option) {
    if (allyPaymentOptions.some(item => item.rootId === option.rootId && item.partId === option.partId) && !allySelections.some(item => item.rootId === option.rootId && item.partId === option.partId)) allySelections = [...allySelections, option];
  }
  function setPaymentGift(id, selected) {
    if (!selected) { paymentGifts=paymentGifts.filter(item=>item!==id); return; }
    const available=availablePaymentSelection(cargo,[...paymentGifts,...((diplomacyPayment) ? stagedShipSelections : [])],id,paymentAllowsStaging);
    if (available && (hostagePayment || soldierPayment || diplomacyPayment || !giftComponents(paymentGift(cargo,available,paymentAllowsStaging)).some(isPalaceSoldier)) && (!hostagePayment || paymentReferences(cargo,available,true).every(([root,id]) => waylaidEligibleGift(giftComponents(cargo.find(g=>g.id===root)).find(part=>part.id===id)))) && (!diplomacyPayment || diplomacyGiftWithAlliance(paymentGift(cargo,available,paymentAllowsStaging),activeAllianceCards)) && (!soldierPayment || isPalaceSoldier(paymentGift(cargo,available,paymentAllowsStaging)))) paymentGifts=[...paymentGifts,available];
  }
  function paymentGiftClick(id) {
    if (consumeDragClick()) return;
    const gift=paymentGift(cargo,id,paymentAllowsStaging);
    if (gift?.components) paymentGifts=paymentGifts.flatMap(item=>item===id ? paymentReferences(cargo,id,paymentAllowsStaging).map(ref=>paymentSelection([ref])) : [item]);
    else setPaymentGift(id,false);
  }
  function stackPaymentGifts(sourceId,targetId) {
    if (soldierPayment) return false;
    const source=paymentGifts.includes(sourceId) ? sourceId : availablePaymentSelection(cargo,paymentGifts,sourceId,paymentAllowsStaging);
    const target=paymentGifts.includes(targetId) ? targetId : availablePaymentSelection(cargo,paymentGifts,targetId,paymentAllowsStaging);
    if (!source || !target || !canStackGifts(paymentGift(cargo,source,paymentAllowsStaging),paymentGift(cargo,target,paymentAllowsStaging))) return false;
    const combined=paymentSelection([...paymentReferences(cargo,target,paymentAllowsStaging),...paymentReferences(cargo,source,paymentAllowsStaging)]);
    if (!paymentGift(cargo,combined,paymentAllowsStaging) || (hostagePayment && paymentReferences(cargo,combined,true).some(([root,id])=>!waylaidEligibleGift(giftComponents(cargo.find(g=>g.id===root)).find(part=>part.id===id)))) || (diplomacyPayment && !diplomacyGiftWithAlliance(paymentGift(cargo,combined,paymentAllowsStaging),activeAllianceCards))) return false;
    paymentGifts=[...paymentGifts.filter(id=>id!==sourceId && id!==targetId),combined];
    return true;
  }
  function selectRaidToken(option) {
    const next=[...raidSelections,option];
    if (planSeaPeoplesRaid(state,selectedShip,next)) raidSelections=next;
  }
  function shipGiftClick(event, gift) {
    if (consumeDragClick()) return;
    if (seaRepairOwn && seaRepair.remaining > 0 && status === 'Connected' && previewShip === selectedShip && gift.kind === 'damage' && gift.slot) { send({type:'select-sea-repair',damageId:gift.id}); return; }
    if (repairPending && status === 'Connected' && previewShip === selectedShip && isRepairTarget(gift)) { send({type:'repair-ship',damageId:gift.id}); return; }
    if (teukrosCard) { const option=teukrosOptions.find(item=>item.source==='ship' && item.rootId===gift.id); if (option) teukrosSelection=option; return; }

    if (event.shiftKey) {
      if (previewShip !== selectedShip) return;
      if (selectingPayment) setPaymentGift(gift.id,true);
      else if (showStaging) moveGift(gift.id,null);
      return;
    }
    const card = expertCard(gift);
    if (card) { expertPreview=card; themePreview=null; viewedPalace=null; viewedLocation=null; return; }
    if (untimelyCard) {
      if (!untimelyLossGift(gift)) return;
      // Clicking the selected light gift cycles to the next one and keeps it selected.
      const id=untimelySelection?.ship === previewShip && untimelySelection.id === gift.id && gift.slot === 'gift-1' && cyclingLightGifts ? nextLightGiftId(availablePreviewCargo,gift.id) : gift.id;
      lightGiftByShip[previewShip]=gift.slot === 'gift-1' ? id : lightGiftByShip[previewShip];
      untimelySelection={ship:previewShip,id};
      return;
    }
    if (gift.slot === 'gift-1' && cyclingLightGifts && !arrivingDamageIds.includes(gift.id)) {
      lightGiftByShip[previewShip]=nextLightGiftId(availablePreviewCargo,gift.id);
      return;
    }
    if (previewShip !== selectedShip) return;
    if (selectingPayment) setPaymentGift(gift.id,true);
    else giftClick(event,gift);
  }
  function flipBadge(gift, aboard = false) {
    if (gift.components || (aboard && (previewShip !== selectedShip || selectingPayment || repairPending || seaRepairOwn && seaRepair.remaining > 0 || gift.slot === 'gift-1' && cyclingLightGifts && !arrivingDamageIds.includes(gift.id))) || (!aboard && (watchingParis || watchingHospitality || watchingIntercept || !!watchingDamagePlayer))) return undefined;
    if (gift.kind === 'expert') return undefined;
    if (gift.kind === 'damage') return canFlipDamage(state.game,gift,selectedShip) ? (state.game?.stormEncounter && arrivingDamageIds.includes(gift.id) ? 'storm' : 'gift') : undefined;
    return (state.game?.phase === 'paris' && state.game.startingGiftIds?.includes(gift.id) || state.game?.encounter?.portPending && state.game.encounter.drawnGiftIds?.includes(gift.id) || upkeepTrading && upkeepGiftIds.includes(gift.id)) ? 'gift' : undefined;
  }
  function giftClick(event, gift) {
    if (consumeDragClick()) return;
    if (!event.shiftKey && !gift.slot && gift.components) { send({type:'split-gift',id:gift.id}); return; }
    if (event.shiftKey) {
      if (gift.slot || !cargoLoading) return;
      const slot = loadingOrder().find(slot => canPlaceCargo(cargo,gift,slot.id));
      if (slot) moveGift(gift.id,slot.id);
    } else if (gift.components) return;
    else if (upkeepTrading) { if (upkeepGiftIds.includes(gift.id)) send({type:'flip-upkeep-gift',id:gift.id});
    } else if (gift.kind === 'expert') return;
    else if (gift.kind === 'damage' ? canFlipDamage(state.game,gift,selectedShip) : (state.game?.phase === 'paris' && state.game.startingGiftIds?.includes(gift.id) || state.game?.encounter?.portPending && state.game.encounter.drawnGiftIds?.includes(gift.id))) send({type:'flip-cargo',id:gift.id});
  }
  function canMoveGift(gift, slot) { if (slot && cargo.some(other=>other.slot===slot && canStackGifts(gift,other))) return true; return upkeepTrading ? canPlaceCargo(cargo,gift,slot) : cargoLoading ? canReplaceCargo(cargo,gift,slot) : canReorderCargo(cargo,gift,slot); }
  function moveGift(id, slot) { if (canMoveGift(cargo.find(gift => gift.id === id),slot)) { send({type:'move-cargo',id,slot}); } }
  function openDeck(kind) {
    clearDeckHover();
    selectedDeck = kind; selectedPhase = null; alliesView = false;
  }
  function deckClick(event, kind) {
    if (event.shiftKey && ['voyage','theme','hospitality'].includes(kind)) window.open(`/card-previews/${kind}.pdf`, '_blank', 'noopener');
    else if (selectedDeck === kind) selectedDeck = null; // Clicking the open deck again also closes its list.
    else { settingsDialog?.close(); openDeck(kind); }
  }
  function deckCount(kind, combatCount) {
    const key = kind === 'voyage' ? `voyage-${currentSeason}` : kind;
    return kind === 'combat' ? (combatCount ?? state.deckCounts?.combat ?? catalog.combat.length) : (state.deckCounts?.[key] ?? (kind === 'theme' ? state.themeDrawCount : undefined) ?? state.decks?.[key]?.draw?.length ?? 0);
  }
  // The server sends every card in each deck, sorted, never in draw order.
  function deckCards(kind) {
    return state.deckContents?.[kind] ?? (kind === 'combat' ? [...catalog.combat].sort() : kind === 'voyage' ? [...catalog.voyage].sort() : []);
  }
  const cardName = path => path.split('/').pop().replace(/\.webp$/, '').replace(/^\d+-/, '').replace(/-\d+$/, '').split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  function deckTotal(kind) {
    const key = kind === 'voyage' ? `voyage-${currentSeason}` : kind;
    return state.deckTotals?.[key] ?? (kind === 'voyage' ? catalog.voyage.filter(path => path.includes(`-${currentSeason}-`)).length : catalog[kind]?.length ?? 0);
  }
  function startPointerDrag(event, type, details) {
    if ((type === 'card' && details.kind === 'voyage') || event.button !== 0 || status !== 'Connected' || (state.lobby && state.game?.activePlayer !== selectedShip && !(type === 'gift' && upkeepManaging))) return;
    const element=event.currentTarget, rect=element.getBoundingClientRect();
    element.setPointerCapture(event.pointerId);
    // The source element can be replaced or disabled during a drag, which drops pointer capture.
    // Window listeners keep the drag alive and make sure that it always ends.
    dragAbort?.abort(); dragAbort=new AbortController();
    const options={capture:true,signal:dragAbort.signal};
    window.addEventListener('pointermove',updatePointerDrag,options);
    window.addEventListener('pointerup',finishPointerDrag,options);
    window.addEventListener('pointercancel',(cancel) => finishPointerDrag(cancel,true),options);
    window.addEventListener('blur',() => { if (dragPreview) finishPointerDrag({pointerId:dragPreview.pointerId},true); },options);
    dragPreview={type,...details,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top,width:rect.width,active:false};
  }
  function updatePointerDrag(event) {
    if (!dragPreview || dragPreview.pointerId !== event.pointerId) return;
    const drag=dragPreview;
    if (event.pointerType === 'mouse' && !(event.buttons & 1)) { finishPointerDrag(event,true); return; }
    if (!drag.active && Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY) < 5) return;
    drag.active=true; drag.x=event.clientX; drag.y=event.clientY;
    if (drag.type === 'gift') draggingGift=drag.id;
    else if (drag.type === 'card') {
      const hand=document.querySelector(`[data-hand-kind="${drag.kind}"]`);
      if (!hand) return;
      const rect=hand.getBoundingClientRect();
      if (event.clientY < rect.top-rect.height || event.clientY > rect.bottom+rect.height) { drag.to=drag.index; return; }
      const cards=[...hand.querySelectorAll('[data-card-index]')];
      const center=card => rect.left+card.offsetLeft+card.offsetWidth/2;
      const nearest=cards.reduce((best,card) => Math.abs(event.clientX-center(card)) < Math.abs(event.clientX-center(best)) ? card : best, cards[0]);
      if (nearest) drag.to=Number(nearest.dataset.cardIndex);
    }
  }
  function finishPointerDrag(event, cancelled=false) {
    if (!dragPreview || dragPreview.pointerId !== event.pointerId) return;
    const drag=dragPreview;
    dragAbort?.abort(); dragAbort=null;
    if (drag.active) {
      suppressDragClick=!cancelled;
      setTimeout(() => suppressDragClick=false, 0);
      if (!cancelled && drag.type === 'raid') {
        if (document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-raid-drop]')) selectRaidToken(drag.option);
      } else if (!cancelled && drag.type === 'ally-payment') {
        if (document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-gift-drop="payment"]')) selectAllyPayment(drag.option);
      } else if (!cancelled && drag.type === 'teukros') {
        if (document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-teukros-drop]')) teukrosSelection=drag.option;
      } else if (!cancelled && drag.type === 'gift') {
        const element=document.elementFromPoint(event.clientX,event.clientY);
        const target=element?.closest('[data-gift-drop]');
        const targetId=element?.closest('[data-gift-id]')?.dataset.giftId;
        const rope = cargo.find(gift => gift.id === drag.id);
        const damage = cargo.find(gift => gift.id === targetId);
        if (canRepairWithRope(rope, damage)) {
          send({type:'repair-with-rope',id:drag.id,targetId});
          draggingGift=null; dragPreview=null; return;
        }
        if (selectingPayment && paymentAllowsStaging && target) {
          const refs=paymentReferences(cargo,drag.id,true);
          const root=refs?.length && cargo.find(gift => gift.id === refs[0][0] && !gift.slot);
          const wholeRoot=root && refs.every(ref => ref[0] === root.id) && refs.length === giftComponents(root).length;
          const destination=targetId && cargo.find(gift => gift.id === targetId && gift.slot);
          const slot=target.dataset.giftDrop;
          if (wholeRoot && destination && slot === 'payment-ship' && canStackGifts(root,destination)) {
            paymentGifts=paymentGifts.filter(id => !(paymentReferences(cargo,id,true) || []).some(ref => ref[0] === root.id));
            send({type:'stack-gifts',id:root.id,targetId});
            draggingGift=null; dragPreview=null; return;
          }
          if (shipSlots.some(item => item.id === slot)) {
            if (wholeRoot && canMoveGift(root,slot)) {
              paymentGifts=paymentGifts.filter(id => !(paymentReferences(cargo,id,true) || []).some(ref => ref[0] === root.id));
              moveGift(root.id,slot);
            } else if (refs?.every(ref => cargo.find(gift => gift.id === ref[0])?.slot)) setPaymentGift(drag.id,false);
            draggingGift=null; dragPreview=null; return;
          }
          if (slot === 'payment-staging') {
            const shipRoot=refs?.length && cargo.find(gift => gift.id === refs[0][0] && gift.slot);
            if (shipRoot && refs.every(ref => ref[0] === shipRoot.id) && refs.length === giftComponents(shipRoot).length) moveGift(shipRoot.id,null);
            setPaymentGift(drag.id,false);
            draggingGift=null; dragPreview=null; return;
          }
        }
        if (targetId && targetId !== drag.id) {
          if (selectingPayment && stackPaymentGifts(drag.id,targetId)) { draggingGift=null; dragPreview=null; return; }
          const sourceGift=cargo.find(g=>g.id===drag.id) || state.boardGifts?.[drag.id];
          const targetGift=cargo.find(g=>g.id===targetId) || state.boardGifts?.[targetId];
          if (!selectingPayment && canStackGifts({...sourceGift,id:drag.id},{...targetGift,id:targetId})) {
            send({type:'stack-gifts',id:drag.id,targetId}); draggingGift=null; dragPreview=null; return;
          }
        }
        if (target && selectingPayment) { if (target.dataset.giftDrop === 'payment') setPaymentGift(drag.id, true); else if (target.dataset.giftDrop === 'payment-ship') setPaymentGift(drag.id, false); }
        else if (target && state.game?.phase === 'upkeep') {
          const destination=target.dataset.giftDrop;
          if (destination.startsWith('palace-')) send({type:'move-upkeep-gift',id:drag.id,slot:destination.slice(7)});
          else if (upkeepTrading && previewShip === selectedShip && shipSlots.some(slot => slot.id === destination)) send({type:'move-upkeep-gift',id:drag.id,slot:destination});
        }
        else if (target) moveGift(drag.id,target.dataset.giftDrop === 'staging' ? null : target.dataset.giftDrop);
      } else if (!cancelled && drag.type === 'card' && drag.kind === 'theme' && document.elementFromPoint(event.clientX,event.clientY)?.closest('.board')) {
        playTheme(drag.card);
      } else if (!cancelled && drag.type === 'card' && drag.to !== drag.index) {
        const hand=state.game.players[selectedShip][`${drag.kind}Hand`];
        if (hand[drag.index] === drag.card) { hand.splice(drag.to,0,hand.splice(drag.index,1)[0]); send({type:'reorder-hand',kind:drag.kind,from:drag.index,to:drag.to}); }
      }
    }
    draggingGift=null; dragPreview=null;
  }
  function consumeDragClick() { if (!suppressDragClick) return false; suppressDragClick=false; return true; }
  function cardShift(kind,index) {
    const drag=dragPreview;
    if (!drag?.active || drag.type !== 'card' || drag.kind !== kind || index === drag.index) return 0;
    if (drag.to > drag.index && index > drag.index && index <= drag.to) return -1;
    if (drag.to < drag.index && index >= drag.to && index < drag.index) return 1;
    return 0;
  }



  // Reveal the seas-traveled rows one by one.
  function tallyRows(node) {
    [...node.children].forEach((row, index) => { row.style.animationDelay = `${index * 320}ms`; });
  }
</script>
<svelte:head><meta name="theme-color" content="#101010"></svelte:head>
{#snippet shipwreckDetails(own, color = state.game.activePlayer)}
  {@const hero = heroNames[color]}
  {@const position = state.pieces?.[color]}
  {@const sea = position && Object.entries(wreckSites).find(([,site]) => occupies(position,site))?.[0]}
  {@const region = sea ? sea.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ') : null}
  <div class="interaction-scroll palace-scroll" role="region" aria-label="Shipwreck details" tabindex="0">
    <img class="palace-closeup shipwreck-preview" src="/assets/shipwreck.webp" alt="Shipwreck">
    <div class="location-details"><h2>{own ? "You've" : `${hero} has`} been shipwrecked {region ? `in ${region}` : 'in the wilderness'}</h2><div>{own ? 'You lose all your gifts and have no encounter this turn as you repair your ship' : `${hero} loses all their gifts and has no encounter this turn as they repair their ship`} in the wilderness.</div></div>
  </div>
{/snippet}

{#snippet palaceMap(palace, marker = null)}
  {@const bounds = palaceCloseupBounds(palace)}
  <svg class="palace-closeup" viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`Map of ${palace.name} and the surrounding area`}>
    <image href={boardImage} width={boardSize.width} height={boardSize.height} />
    {#each closeupPalaces.get(palace.id) || palaces as site (site.id)}
      {@const alliances = state.game?.alliances?.[site.id] || []}
      {@const sacked = state.game?.sackedPalaces?.[site.id] || []}
      {@const hidden = state.game?.hiddenPalaces?.[site.id] || []}
      {@const gifts = palaceGifts(site)}
      {@const helens = (state.game?.helens || []).filter(token => !token.owner && (!hermesArea.length || hermesArea.includes(palaceGeography[token.palaceId]?.land)) && (hermesMoves[token.id] || token.palaceId) === site.id && !helenFlights.some(flight => flight.id === token.id))}
      {@const topHelen = helens.at(-1)}
      {@const topGift = gifts.at(-1)}
      {@const tokenSrc = hidden.length ? '/assets/tokens/hidden-square.webp' : topHelen ? (lookReveal?.tokenId === topHelen.id ? `/assets/tokens/helen-${lookReveal.identity}.webp` : '/assets/tokens/helen-back.webp') : topGift ? giftImage(topGift) : sacked.length ? `/assets/tokens/sacked-${sacked.at(-1)}.webp` : alliances.length ? `/assets/tokens/ally-${alliances.at(-1) === 'orange' ? 'yellow' : alliances.at(-1)}.webp` : null}
      {#if tokenSrc}<image transform={topHelen && state.game?.helenWilling === false ? `rotate(180 ${site.x} ${site.y})` : undefined} href={tokenSrc} x={site.x - boardSize.width * .02} y={site.y - boardSize.width * .02} width={boardSize.width * .04} height={boardSize.width * .04} />{/if}
    {/each}
    {#if marker}
      <image href={`/assets/tokens/${marker.type}-${marker.color === 'orange' ? 'yellow' : marker.color}.webp`} x={palace.x - boardSize.width * 0.02} y={palace.y - boardSize.width * 0.02} width={boardSize.width * 0.04} height={boardSize.width * 0.04} aria-label={`${marker.color} ${marker.type === 'ally' ? 'alliance' : 'sacked marker'}`} />
    {/if}
    {#each hideBoardShips ? [] : Object.entries(state.pieces || {}).filter(([,pos]) => shipInHermesArea(pos)) as [color, pos] (color)}
      <image href={`/assets/tokens/ship-${color === 'orange' ? 'yellow' : color}.webp`} x={pos.x * boardSize.width - boardSize.width * .025} y={pos.y * boardSize.height - boardSize.width * .025} width={boardSize.width * .05} height={boardSize.width * .05} />
    {/each}
  </svg>
{/snippet}
{#snippet giftBreakdownTable(breakdown, drawn = null)}
  {@const requested = giftBreakdownTotal(breakdown)}
  <dl class="arrival-calculation hospitality-gift-breakdown" aria-label="Hospitality gift draw">
    <div><dt>Base</dt><dd>+{breakdown.base}</dd></div>
    {#each breakdown.abilities as ability}<div><dt>{ability.name}</dt><dd>+{ability.count}</dd></div>{/each}
    {#if breakdown.season}<div><dt>Summer</dt><dd>+{breakdown.season}</dd></div>{/if}
    {#if (drawn ?? requested) < requested}<div><dt>Gifts available</dt><dd>{drawn}</dd></div>{/if}
    <div class="total"><dt>Total</dt><dd>{Math.min(requested, drawn ?? requested)}</dd></div>
  </dl>
{/snippet}
{#snippet voyageBreakdown(color, atSea)}
  {@const regions = state.game.players[color]?.voyageSeas || []}
  {@const requested = regions.length + (color === 'red' ? 1 : 0) + (atSea ? 1 : 0)}
  {@const available = (state.themeDrawCount ?? state.decks?.theme?.draw?.length ?? 0) + (state.decks?.theme?.discard?.length || 0)}
  <strong class="seas-traveled-title">Seas traveled</strong>
  <dl class="arrival-calculation seas-traveled" aria-label="Seas traveled and theme card draw" use:tallyRows>
    {#each regions as region}<div><dt>{region.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ')}</dt><dd>+1</dd></div>{/each}
    {#if color === 'red'}<div><dt>Odysseus</dt><dd>+1</dd></div>{/if}
    {#if atSea}<div><dt>Out at sea</dt><dd>+1</dd></div>{/if}
    {#if available < requested}<div><dt>Cards available</dt><dd>{available}</dd></div>{/if}
  </dl>
{/snippet}
{#snippet seaDetails(color, showDraw = true)}
  {@const position = state.pieces?.[color]}
  <div class="interaction-scroll palace-scroll" role="region" aria-label="Out at sea details" tabindex="0">
    {#if position}<BoardLocationPreview location={{x:position.x * boardSize.width, y:position.y * boardSize.height, name:'Sea circle', type:'sea-circle'}} shipColor={color} />{/if}
    <div class="location-details"><h2>Out at sea</h2><div class="sea-subtitle">You missed the Encounter phase.</div>{#if showDraw}{@render voyageBreakdown(color, true)}{/if}</div>
  </div>
{/snippet}
{#snippet palaceProperties(palace)}
  <dl class="arrival-calculation palace-properties" aria-label="Palace properties">
    <div><dt>Name</dt><dd>{palace.name}</dd></div>
    <div><dt>Rank</dt><dd>{palace.rank}</dd></div>
    <div><dt>Oracle</dt><dd>{oracleSites.some(site => site.x === palace.x && site.y === palace.y) ? (state.game?.sackedPalaces?.[palace.id]?.length ? 'Destroyed' : 'Yes') : 'No'}</dd></div>
    <div><dt>Allied</dt><dd>{(state.game?.alliances?.[palace.id] || []).map(color => heroNames[color] || color).join(', ') || 'No'}</dd></div>
    <div><dt>Sacked</dt><dd>{state.game?.sackedPalaces?.[palace.id]?.length ? 'Yes' : 'No'}</dd></div>
  </dl>
{/snippet}
{#snippet palaceDetails(palace, marker = null, arrived = false, heading = null, requirement = null, showFlavor = false)}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex: The details region can scroll and must be keyboard-scrollable. -->
  {@const postVoyage = arrived && (arrivalPending || state.game?.phase === 'hospitality' && state.game.encounterStep === 'arrival')}
  <div class="interaction-scroll palace-scroll" class:location-preview-scroll={showFlavor} role="region" aria-label={`${palace.name} details`} tabindex="0">{#if postVoyage}<div class="arrived-title">Arrived</div><img class="palace-closeup harbor-scene" src="/assets/arrival.webp" alt="A ship arriving at a harbor">{:else}{@render palaceMap(palace, marker)}{/if}
    <div class="location-details">
      {#if heading}<h2>{heading}</h2>{/if}
      {#if requirement}<p>{requirement}</p>{/if}
      {#if postVoyage}
        {@render palaceProperties(palace)}
        {#if state.game.players[selectedShip]?.voyageThemePending}<p>You have gathered many tales during your voyage, draw a theme card for each sea traveled.</p>{/if}
        {@render voyageBreakdown(selectedShip, false)}
      {:else}
        {@render palaceProperties(palace)}
        {#if showFlavor && state.game?.hiddenPalaces?.[palace.id]?.length}
          <p>{state.game.hiddenPalaces[palace.id].some(owner => owner !== selectedShip) ? 'This hidden palace cannot be entered by your hero.' : 'This hidden palace cannot be entered by other heroes.'}</p>
        {/if}
      {/if}
      {#if showFlavor}<LocationFlavor kind="palace" id={palace.id} />{/if}
    </div>
  </div>
{/snippet}
{#snippet gameDecks()}
        {@const yearSeasonCard = state.game?.helenYearSeasonCard}
        <div class="deck-area" bind:offsetWidth={detailDeckWidth} role="group" aria-label="Game decks">
          <button class="deck" data-deck-kind="helen-year" onclick={(event) => deckClick(event,'helen-year')} aria-label="View Helen Year Deck" title={yearSeasonCard ? `${cardName(yearSeasonCard)} season card` : undefined}><img src={yearSeasonCard || '/tray/helen-year/back.webp'} alt={yearSeasonCard ? cardName(yearSeasonCard) : ''} draggable="false"></button>
          <button class="deck" data-deck-kind="voyage" onclick={(event) => deckClick(event,'voyage')} title="Shift-click to preview all voyage cards" aria-label="View Voyage Deck"><img src={`/tray/voyage/back-${voyageBackSeason}.webp`} alt="" draggable="false"></button>
          {#if state.gameConfiguration?.themes !== false}<button class="deck" data-deck-kind="theme" onclick={(event) => deckClick(event,'theme')} title="Shift-click to preview all theme cards" aria-label="View Theme Deck"><img src="/tray/theme/back.webp" alt="" draggable="false"></button>{/if}
          <button class="deck" data-deck-kind="hospitality" onclick={(event) => deckClick(event,'hospitality')} title="Shift-click to preview all hosting cards" aria-label="View Hospitality Deck"><img src="/tray/hospitality/back.webp" alt="" draggable="false"></button>
          <button class="deck" data-deck-kind="combat" onclick={(event) => deckClick(event,'combat')} aria-label="View Combat Deck"><img src="/tray/combat/back.webp" alt="" draggable="false"></button>
        </div>
{/snippet}
{#snippet phaseDetails()}
  {#await import('./PhaseGuide.svelte')}
    <p role="status">Loading phase guide…</p>
  {:then { default: PhaseGuide }}
    <PhaseGuide {selectedShip} {voyageGuide} bind:voyageMapWidth bind:voyageMapHeight {voyageMapView} {heroNames} {heroColors} {boardSize} {gridNodeById} {seaRegions} {phases} {phaseSource} {detailShipWidth} {detailDeckWidth} {statusBarHeight} bind:selectedPhase {palaceById} {zoomedCloseupBounds} {state} {shipSlots} {shipSize} />
  {:catch}
    <p role="alert">Could not load phase guide. Reload the page to try again.</p>
  {/await}
{/snippet}
{#snippet deckDetails(combatCount)}
  <DeckDetails {combatCount} {currentSeason} {detailShipWidth} {detailDeckWidth} {statusBarHeight} bind:selectedDeck {deckCount} {deckTotal} {deckCards} {cardName} {showDeckHover} {hideDeckHover} />
{/snippet}
{#snippet shipDetails()}
  <ShipDetails onoptions={openSettings} onreturn={() => { settingsDialog?.close(); selectedDeck=null; selectedPhase=null; shipView = false; }} bind:handsView bind:shipPreview bind:shipSheetWidth {selectingPayment} bind:previewShip {selectedShip} {state} {shipHelenImage} {paymentAllowsStaging} {shipSlots} {activeGift} {canMoveGift} {shipSize} {visiblePreviewCargo} {flipBadge} {giftLabel} {cyclingLightGifts} {canStackGifts} {canRepairWithRope} {hostagePayment} {waylaidEligibleGift} {diplomacyPayment} {diplomacyGiftWithAlliance} {activeAllianceCards} {soldierPayment} {isPalaceSoldier} {untimelyCard} {untimelyLossGift} {expertCard} {watchingParis} {watchingHospitality} {watchingRepair} {repairPending} {isRepairTarget} {seaRepairOwn} {seaRepair} {untimelySelection} {draggingGift} {teukrosCard} {teukrosOptions} {startPointerDrag} {giftImage} {updatePointerDrag} {finishPointerDrag} {shipGiftClick} {showStaging} {canFlipDamage} {heroNames} {playerFame} bind:insideSelection {cardImage} bind:insideTargetPending bind:trickeryCard {insideCard} {status} {send} {displayedShipCargo} {lightGiftByShip} />
{/snippet}
{#snippet smallShipPreview()}
      <section class="ship-preview" aria-label="Your ship">
        <button class="sheet-button" onclick={() => { settingsDialog?.close(); selectedDeck=null; selectedPhase=null; previewShip=selectedShip; shipView = true; }} aria-label="Open your ship and staging area">
          <span class="ship-bubble phase-progress-cue" aria-hidden="true">S</span>
          <span bind:this={shipPreview} class="preview-sheet">
            <img class="sheet" src="/assets/ship-sheets/{selectedShip}.webp?v=19" alt="" draggable="false">
            <ShipFameToken color={selectedShip} tokens={fameTokens(state.game, selectedShip)} />
            {#if state.game?.helens?.some(token => token.owner === selectedShip)}<img class="ship-helen" class:helen-unwilling={state.game?.helenWilling === false} src={shipHelenImage(selectedShip)} alt="" draggable="false">{/if}
            {#each displayedShipCargo(cargo,lightGiftByShip[selectedShip]).filter(gift => shipSlots.some(slot => slot.id === gift.slot)) as gift (gift.id)}
              {@const slot = shipSlots.find(slot => slot.id === gift.slot)}
              <img class="preview-gift" class:helen-slot={slot.type === 'helen'} src={giftImage(gift)} alt="" draggable="false" style:left={`${slot.x / shipSize.width * 100}%`} style:top={`${slot.y / shipSize.height * 100}%`}>
            {/each}
          </span>
        </button>
      </section>
{/snippet}
{#snippet trialBox(side)}
  <TrialBox {side} {trialColors} {trialView} {trialCardPreview} {trialHover} bind:shipView {previewShip} {heroNames} bind:selectedDeck bind:selectedPhase {trialColor} {displayedShipCargo} {state} {lightGiftByShip} {shipSlots} {giftImage} {shipSize} bind:trialDragOver {dismissDetailsOnAction} {send} {heroColors} {trialAction} />
{/snippet}
<svelte:window onkeydown={handleWindowKey} />
<!-- Master Shipwork's badge covers the card's printed priority line and turns with sideways cards; flipped submissions mirror its position. -->
{#snippet priorityZeroBadge(angle, mirrored = false)}{@const turn = ((angle % 360) + 360) % 360}{@const left = turn === 90 ? 77.8 : turn === 270 ? 22.2 : 50}<span class="priority-zero-badge" style:--badge-left={`${mirrored ? 100 - left : left}%`} style:--badge-top={`${turn === 180 ? 77.8 : turn === 0 ? 22.2 : 50}%`} style:--badge-turn={`${turn === 90 || turn === 270 ? turn : 0}deg`} aria-label="Master Shipwork: priority 0">Priority 0</span>{/snippet}
<div class="tabletop" class:dark-mode={settings.darkMode} class:sea-paper={settings.hideIslandBorders && !settings.darkMode} style:--ship-token-size={`${shipSheetWidth ? shipSheetWidth * 0.132 : 64}px`} style:--interaction-color={heroColors[selectedShip] && !heroSelection ? `var(--${heroColors[selectedShip]}-action, var(--${heroColors[selectedShip]}-dark))` : 'var(--season-color)'} style:--interaction-ink="#fff" style:--season-color={state.game?.seasonColor || seasonColors[currentSeason] || seasonColors.summer} style:--season-ink={currentSeason === 'summer' ? '#171717' : '#fff3e1'}>
  {#if status !== 'Connected'}<div class="connection" role="status">{status}</div>{/if}
  {#if state.game || state.lobby}
  <main style:--player-frame-color={allActivePhaseColor || (heroColors[state.game?.activePlayer] ? `var(--${heroColors[state.game.activePlayer]}-action, var(--${heroColors[state.game.activePlayer]}-dark))` : '#000')} class:has-turn-tracker={!!state.game && settings.showTurnTracker} class:hide-turn-indicator={!settings.showTurnIndicator} class:hide-deck-tray={!settings.showDeckTray} class:trial-mode={trialMode} class:trial-ended={trialMode && !!state.trialCombat?.outcome && !!trialView.victory} class:compact-mode={settings.compactMode} class:hide-island-borders={settings.hideIslandBorders} class:map-expanded={mapExpanded && !shipView}>
  <header class="status-bar" bind:offsetHeight={statusBarHeight}>
  {#if trialMode}
    {#if state.lobby?.solo && state.game?.trialMeeting?.stage === 'combat' && state.trialCombat?.outcome && trialView.victory}<button class="progress-cue trial-continue" disabled={status !== 'Connected'} onclick={() => send({type:'trial-continue'})}>Continue voyage</button>{/if}
    <div class="trial-status" aria-label="Trial combat">{#each trialColors as color, side}{#if side === 1}<span class="trial-round">Round {trialView.round || 1}</span>{/if}<span class:second={side === 1} style:--trial-player-color={trialColor(color)}>{heroNames[color] || 'Combatant'}</span>{/each}</div>
  {:else if heroSelection}
    {@const palette = heroColors[pointedHero]}
    <div class="hero-status" role="status" style:background-color={palette ? `var(--${palette}-action, var(--${palette}-dark))` : pointedHero === 'random' ? 'var(--charcoal)' : undefined}>
      <span>Choose your hero</span>
      {#if heroPicking && status === 'Connected' && (pointedHero === 'random' || availableHeroes(heroSelection).includes(pointedHero))}
        <span aria-hidden="true">|</span><span>Click a hero to choose</span>
      {/if}
    </div>
  {:else if state.game && settings.showTurnTracker}
    <TurnTracker encounterApproach={state.game?.phase === 'hospitality' && !state.game.palaceChoice ? hoveredApproachSchedule : null} showIndicator={settings.showTurnIndicator} onphase={showPhase} onphasehover={(source) => phaseSource=source} oncycle={state.lobby?.solo && state.lobby?.host && playerOrder.length > 1 ? cycleSoloView : undefined} viewingName={soloViewOverride ? heroNames[selectedShip] : undefined} {state} {selectedShip} allActivePhaseColor={statusPlayers.length > 1 ? 'var(--gift-medium)' : statusPlayers.length ? null : allActivePhaseColor} voyageStatus={discardStatus || (detail?.priority && detailStatus) || stormStatus || repairStatus || sackStatus || detailStatus || voyageStatus} activeName={heroNames[statusPlayers[0] || trackerPlayer]} activeColor={heroColors[statusPlayers[0] || trackerPlayer]} compact={settings.compactMode} />
  {/if}
  </header>
  {#snippet settingsPanel()}
      <SettingsPanel bind:dialog={settingsDialog} bind:settings bind:gameConfig {state} {status} {room} {adminMode} {canUseDivinePower} {saveSettings} {configPreset} {send} {onexit} onclearflights={() => cardFlights=[]} onclearadmin={() => { boardDrag=null; palacePopup=null; }} />
  {/snippet}
  {#if trialMode}
    {@render trialBox(0)}
    <div class="trial-combat-area" class:ship-active={shipView}>
      {#await import('./TrialCombat.svelte')}
        <p role="status">Loading trial combat…</p>
      {:then { default: TrialCombat }}
        <TrialCombat {shipView} {shipDetails} {selectedDeck} {deckDetails} {selectedPhase} {phaseDetails} {settingsPanel} sharedGame={state.lobby?.mode === 'trial' || state.game?.trialMeeting?.stage === 'combat' ? state.trialCombat : null} sharedSide={state.game?.trialMeeting ? state.game.trialMeeting.players.indexOf(selectedShip) : state.lobby?.solo ? state.trialCombat?.turn ?? 0 : state.lobby?.seats.findIndex(seat => seat.color === player) ?? 0} onsend={send} ships={trialColors} oncontinue={state.game?.trialMeeting?.stage === 'combat' && state.trialCombat?.outcome ? () => send({type:'trial-continue'}) : null} singlePlayer={!!state.lobby?.solo} combatants={trialColors.map(color => ({name:heroNames[color],color:heroNames[color].toLowerCase()}))} onpreview={(selection) => trialCardPreview = selection} onaction={(action) => trialAction = action} solo={!!state.lobby?.solo && state.lobby?.mode === 'trial'} onview={(view) => trialView = view} onhover={(card) => trialHover = card} />
      {:catch}
        <p role="alert">Could not load trial combat. Reload the page to try again.</p>
      {/await}
    </div>
    {@render trialBox(1)}
  {:else}
    <aside class="sidebar" aria-label="Your turn and ship">
      <!-- Game interaction panel: data-interaction-state identifies the same named cell in the flow gallery and live game. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex: The scrollable controls must be keyboard-scrollable. -->
      <div class="gameplay-area" class:diplomacy-drop={diplomacyPayment} data-gift-drop={diplomacyPayment ? 'payment' : undefined} inert={watchingHospitality && !delayPreview && !sequencePreview && !state.game?.diceResponse && !state.game?.zeusResponse && !state.game?.stormResponse && !state.game?.beggingResponse && !diceCard && !expertPreview && !themePreview && !(canLookHelen && state.game?.helenLook?.source === 'caution')} data-interaction-state={state.game?.zeusResponse ? (zeusResponsePending ? 'zeus-response' : 'waiting') : state.game?.stormResponse ? (stormResponsePending ? 'storm-response' : 'waiting') : state.game?.beggingResponse ? (beggingResponsePending ? 'begging-response' : 'waiting') : viewedLocation ? `${viewedLocation.type}-preview` : viewedPalace ? 'palace-preview' : interactionState(state, watchingHospitality ? state.game.activePlayer : selectedShip, expertPreview?.path || themePreview, lookReveal)} role="region" aria-label="Gameplay controls" tabindex="0">
      {#if mustDiscardThemes}
        <section class="turn-panel" aria-live="polite"><div class="interaction-scroll discard-selection" role="region" aria-label="Cards to discard"><h2>Discard {themeHand.length - 7} {themeHand.length - 7 === 1 ? 'card' : 'cards'} to continue</h2><div class="discard-selection-cards">{#each discardSelections as card (card)}<button class="revealed-hand-card" aria-label={`Return ${card.split('/').at(-1).replace(/^\d+-/,'').replace('.webp','').replaceAll('-',' ')} to hand`} onclick={() => discardSelections=discardSelections.filter(item => item !== card)}><img src={cardImage(card)} alt="" draggable="false"></button>{/each}</div></div></section>
      {:else if delayPreview}
        <section class="turn-panel card-preview-panel" aria-label="Delay card preview"><div class="interaction-scroll card-view" role="region" aria-label="Delay card" tabindex="0"><img class="preview-card" src="/cards/voyage/delay.webp" alt="Delay card"></div></section>
      {:else if sequencePreview}
        <section class="turn-panel card-preview-panel" aria-label="Sequence of Play card preview"><div class="interaction-scroll card-view" role="region" aria-label="Sequence of Play card" tabindex="0"><img class="preview-card" src="/cards/sequence-of-play.webp" alt="Sequence of Play card"></div></section>
      {:else if state.game?.trialMeeting?.stage === 'spoils'}
        {@const meeting = state.game.trialMeeting}
        {@const loser = meeting.players.find(color => color !== meeting.winner)}
        {@const spoils = trialSpoils(state.game, meeting.winner, loser)}
        {@const taking = meeting.winner === selectedShip}
        <section class="turn-panel" aria-label="Spoils of trial combat"><div class="interaction-scroll palace-scroll"><div class="location-details"><h2>{taking ? `Take spoils from ${heroNames[loser]}` : `${heroNames[meeting.winner]} is taking spoils from ${heroNames[loser]}`}</h2><p>Click a gift or Helen to load it onto {taking ? 'your' : `${heroNames[meeting.winner]}'s`} ship. A gift with no free space aboard stays where it is.</p></div>
          <div class="trial-spoils">{#each spoils.gifts as entry (entry.gift.id)}<button disabled={status !== 'Connected' || !taking || !entry.slot} title={entry.slot ? undefined : 'No free space aboard for this gift'} aria-label={`Take ${giftLabel(entry.gift)}`} onclick={() => send({type:'trial-take-spoil', id:entry.gift.id})}><img src={giftImage(entry.gift)} alt=""></button>{/each}{#each spoils.helens as token (token.id)}<button disabled={status !== 'Connected' || !taking || !spoils.helenSpace} title={spoils.helenSpace ? undefined : 'Your ship already carries a Helen'} aria-label="Take Helen" onclick={() => send({type:'trial-take-spoil', id:token.id})}><img src={token.faceUp && token.identity ? `/assets/tokens/helen-${token.identity}.webp` : '/assets/tokens/helen-back.webp'} alt=""></button>{/each}</div>
        </div></section>
      {:else if state.game?.trialMeeting?.stage === 'lineage'}
        {@const meeting = state.game.trialMeeting}
        {@const own = meeting.players.includes(selectedShip) && !meeting.lineageDone?.includes(selectedShip)}
        {@const giver = own ? meeting.players.find(color => color !== selectedShip) : null}
        {@const spoils = giver ? trialSpoils(state.game, selectedShip, giver) : null}
        <section class="turn-panel" aria-label="Compare Lineage"><div class="interaction-scroll palace-scroll"><div class="location-details"><h2>{own ? `Compare Lineage: take one gift from ${heroNames[giver]}` : 'Waiting for the other player to take a gift'}</h2>{#if own}<p>Click a gift to load it onto your ship. A gift with no free space aboard stays where it is.</p>{/if}</div>
          {#if spoils}<div class="trial-spoils">{#each spoils.gifts as entry (entry.gift.id)}<button disabled={status !== 'Connected' || !entry.slot} title={entry.slot ? undefined : 'No free space aboard for this gift'} aria-label={`Take ${giftLabel(entry.gift)}`} onclick={() => send({type:'trial-take-spoil', id:entry.gift.id})}><img src={giftImage(entry.gift)} alt=""></button>{/each}</div>{/if}
        </div></section>
      {:else if state.game?.trialMeeting?.simple}
        {@const meeting = state.game.trialMeeting}
        {@const simple = meeting.simple}
        <!-- Simple trial combat: both 2d6 differentials, open to dice theme cards until both heroes confirm. -->
        <section class="turn-panel trial-simple" aria-label="Trial combat" aria-live="polite">
          <div class="trial-simple-heading">{diceCard ? (diceMagnitude ? `Click a die to ${diceDelta > 0 ? 'add' : 'subtract'} ${diceMagnitude}` : diceCard.includes('-hermes.') ? 'Click a die to reroll both dice' : 'Click a die to reroll it') : simple.result ? (simple.result.winner ? `${heroNames[simple.result.winner]} wins the trial combat` : 'The trial combat is a draw') : 'Trial combat: the higher total wins'}</div>
          {#each meeting.players as color (color)}
            <div class="trial-simple-roll" class:winner={simple.result?.winner === color} style:--trial-player-color={trialColor(color)}>
              <div class="trial-simple-name">{heroNames[color]}{!simple.result && simple.passed.includes(color) ? ' · confirmed' : ''}</div>
              <DifferentialRoll result={simple.rolls[color]} onroll={() => {}} showRollButton={false} onselectdie={diceCard && meeting.players.includes(selectedShip) ? (index) => { send({type:'play-dice-theme',path:diceCard,target:color,index,delta:diceDelta}); diceCard=null; } : null} disabled={status !== 'Connected'} />
            </div>
          {/each}
        </section>
      {:else if state.game?.trialMeeting}
        {@const meeting = state.game.trialMeeting}
        {@const challenged = meeting.stage === 'challenge' && meeting.challenger !== selectedShip && meeting.players.includes(selectedShip)}
        {@const hiddenCard = challenged ? state.game.players[selectedShip]?.themeHand?.find(path => /-hidden\.webp$/.test(path)) : null}
        <section class="turn-panel" aria-live="polite"><div class="interaction-scroll palace-scroll">{#if hiddenCard}<img class="preview-card" src={hiddenCard} alt="Hidden theme card">{:else if meeting.stage === 'choice' || meeting.stage === 'challenge'}<img class="palace-closeup harbor-scene" src="/assets/trial-combat-scene.webp" alt="Trial combat scene">{/if}<div class="location-details"><h2>{challenged ? `${heroNames[meeting.challenger]} challenges you to trial combat.${hiddenCard ? ' Play Hidden to avoid it?' : ''}` : meeting.players.includes(selectedShip) && meeting.stage === 'choice' && !meeting.declined.includes(selectedShip) ? `Initiate trial combat with ${heroNames[meeting.players.find(color => color !== selectedShip)]}?` : meeting.stage === 'combat' ? 'Trial combat in progress' : 'Waiting for the other player'}</h2></div></div></section>
      {:else if state.game?.phase === 'helen-year' && !state.game?.helenLook}
        <section class="turn-panel" aria-label="Helen Year card" aria-live="polite"><div class="interaction-scroll card-view"><img class="preview-card" src={state.game.helenYearCard} alt="Helen Year card"></div></section>
      {:else if state.game?.phase === 'paris' && state.game?.startingMasterShipwork}
        <section class="turn-panel storm-response-panel" aria-label="Paris plays Master Shipwork" aria-live="polite"><div class="interaction-scroll card-view"><img class="preview-card" src={cardImage(state.game.startingMasterShipwork)} alt="Master Shipwork theme card"></div></section>
      {:else if state.game?.zeusResponse && !zeusPreview}
        <section class="turn-panel storm-response-panel" aria-label="Theme card response" aria-live="polite"><h2>{heroNames[state.game.zeusResponse.actor]} plays</h2><div class="interaction-scroll card-view"><img class="preview-card" src={cardImage(state.game.zeusResponse.card)} alt="Theme card being played"></div><p>{state.game.zeusResponse.acknowledgment ? (zeusResponsePending ? 'Your card was canceled.' : 'Waiting for the player to continue.') : zeusResponsePending ? 'The card will take effect if everyone passes.' : 'Waiting for responses'}</p></section>
      {:else if state.game?.stormResponse?.playedCard && !zeusPreview}
        <section class="turn-panel storm-response-panel" aria-label="Played storm card" aria-live="polite"><h2>{heroNames[state.game.stormResponse.playedCard.player]} plays</h2><div class="interaction-scroll card-view"><img class="preview-card" src={cardImage(state.game.stormResponse.playedCard.card)} alt="Storm response card being played"></div></section>
      {:else if state.game?.stormResponse && !zeusPreview && !themePreview}
        <section class="turn-panel storm-response-panel" aria-label="Storm movement response" aria-live="polite">
          <div class="interaction-scroll palace-scroll" role="region" aria-label="Storm movement" tabindex="0">
            <img class="palace-closeup harbor-scene" src="/assets/storm-scene.webp" alt="A ship sailing through a storm">
            <div class="location-details"><h2>The storm is about to move</h2></div>
          </div>
        </section>
      {:else if beggingResponsePending && !zeusPreview}
        {@const beggingPalace = palaceById(state.game.palaceId)}
        <section class="turn-panel storm-response-panel" aria-label="Alliance attempt response" aria-live="polite">
          {#if beggingPalace}
            <div class="interaction-scroll palace-scroll" role="region" aria-label={`Alliance attempt at ${beggingPalace.name}`} tabindex="0">
              {@render palaceMap(beggingPalace)}
              <div class="location-details"><h2>{heroNames[state.game.beggingResponse.actor]} is attempting to ally {beggingPalace.name}</h2></div>
            </div>
          {/if}
        </section>
      {:else if state.game?.beggingResponse && !zeusPreview}
        <section class="turn-panel" aria-live="polite"><h2>Waiting for players</h2></section>
      {:else if state.game?.soloStormResponse && !manOverboardCard && !themePreview && !zeusPreview}
        {@const stormTarget = soloStormTargets[0] || state.game.activePlayer}
        {@const targetEncounter = state.game.stormGroup?.players[stormTarget] || state.game.stormEncounter}
        {#if targetEncounter}<StormResolution encounter={targetEncounter} {send} connected={false} stormPosition={state.storm} shipPosition={state.pieces?.[stormTarget]} shipColor={stormTarget} previewLabel={`${soloStormNames} hit by Storm`} />{/if}
      {:else if diceCard && !zeusPreview}
        <section class="turn-panel dice-card-panel" aria-label="Choose a die">
          <h2>{diceMagnitude ? `Click a die to ${diceDelta > 0 ? 'add' : 'subtract'} ${diceMagnitude}` : diceCard.includes('-hermes.') ? 'Click a die to reroll both dice' : 'Click a die to reroll it'}</h2>
          {#if selectedDiceRoll}<DifferentialRoll result={selectedDiceRoll} onroll={() => {}} showRollButton={false} onselectdie={submitDiceCard} disabled={status !== 'Connected'} baseLabel={state.game?.encounter?.contestRoll ? 'Dice total' : 'Base differential'} />{:else}<p>This roll is no longer available.</p>{/if}
          <div class="interaction-scroll card-view"><img class="preview-card" src={cardImage(diceCard)} alt={`${themeCardLabel(diceCard)} theme card`}></div>
        </section>
      {:else if manOverboardCard && !zeusPreview}
        <section class="turn-panel storm-response-panel" aria-label="Man Overboard"><h2>{manOverboardTarget ? `Choose an expert for ${heroNames[manOverboardTarget]}` : 'Choose a hero'}</h2></section>
      {:else if expertPreview && !zeusPreview}
        <section class="turn-panel card-preview-panel" aria-label="Expert hospitality card preview">
          <div class="interaction-scroll card-view" role="region" aria-label="Hospitality card" tabindex="0"><img class="preview-card" src={expertPreview.path} alt={`${expertPreview.name} hospitality card`}></div>
          <button onclick={() => expertPreview=null}>Done</button>
        </section>
      {:else if state.game?.insideInformation && !zeusPreview}
        <section class="turn-panel card-preview-panel" aria-label="Inside Information"><div class="interaction-scroll card-view" role="region" aria-label="Card preview" tabindex="0"><img class="preview-card" src={cardImage(state.game.insideInformation.actor === selectedShip && insideSelection ? insideSelection.card : state.game.insideInformation.card)} alt={state.game.insideInformation.actor === selectedShip && insideSelection ? `Selected ${insideSelection.kind} card` : 'Inside Information theme card'}></div><div class="intercept-prompt" aria-live="polite">{#if state.game.insideInformation.actor === selectedShip}Click a Theme Card in {heroNames[state.game.insideInformation.target]}'s hand, then choose Take card.{:else}Waiting for {heroNames[state.game.insideInformation.actor]} to choose a card.{/if}</div></section>
      {:else if insideCard && !zeusPreview}
        <section class="turn-panel card-preview-panel" aria-label="Inside Information"><div class="interaction-scroll card-view" role="region" aria-label="Inside Information card" tabindex="0"><img class="preview-card" src={cardImage(insideCard)} alt="Inside Information theme card"></div><div class="intercept-prompt" aria-live="polite">{insideTargetPending ? 'Opening the selected hand…' : 'Click a player’s ship to choose a player.'}</div></section>
      {:else if trickeryCard && !zeusPreview}
        <section class="turn-panel" aria-label="Trickery"><h2>Swap hands</h2><p>Choose another player in the hands view.</p><button onclick={() => { trickeryCard=null; handsView=false; }}>Cancel</button></section>
      {:else if desertionCard && !zeusPreview}
        <section class="turn-panel" aria-label="Desertion"><h2>Desertion</h2><p>Choose which side returns up to 2d6 Sea Peoples to the Gift Pool.</p></section>
      {:else if raidCard && !zeusPreview}
        <PaymentArea dropTarget="raid" allowAllies={true} title="Sea Peoples" current={raidSelections.length} countFirst={true} items={raidSelections.map(option=>({id:JSON.stringify([option.rootId,option.partId]),gift:option.gift,label:`Remove Sea Peoples from ${option.name}`}))} onselect={(item)=>raidSelections=raidSelections.filter(option=>JSON.stringify([option.rootId,option.partId])!==item.id)} />
      {:else if untimelyCard && !zeusPreview}
        <PaymentArea title="Untimely Loss" current={untimelyGift ? 1 : 0} required={1} countFirst={true} detail="Select a gift on any ship, then confirm to return it to the Gift Pool." items={untimelyGift ? [{id:'untimely',gift:untimelyGift,label:`Return ${giftLabel(untimelyGift)} from ${heroNames[untimelySelection.ship]}'s ship`}] : []} onselect={() => untimelySelection=null} />
      {:else if teukrosCard && !zeusPreview}
        <PaymentArea dropTarget="teukros" allowAllies={true} current={teukrosSelection ? 1 : 0} required={1} title="Sea Peoples" countFirst={true} items={teukrosSelection ? [{id:'teukros',gift:teukrosSelection.gift,label:'Remove selected Sea Peoples token'}] : []} onselect={() => teukrosSelection=null} />
      {:else if hermesCard && !zeusPreview}
        <section class="turn-panel" aria-label="Hermes"><h2>Rearrange Helens</h2><p>Drag face-down Helens between highlighted palaces, one per palace, then finish.</p><img class="preview-card" src={cardImage(hermesCard)} alt="Hermes theme card"></section>
      {:else if themePreview}
        <section class="turn-panel card-preview-panel" aria-label={piratePreview ? "Hospitality card preview" : "Theme card preview"}>
          <div class="interaction-scroll card-view" role="region" aria-label={piratePreview ? "Hospitality card" : "Theme card"} tabindex="0"><div class="theme-preview-face"><img class="preview-card" src={cardImage(themePreview)} alt={`${themePreview.split('/').at(-1).replace(/^\d+-/,'').replace('.webp','').replaceAll('-',' ')} ${piratePreview ? 'hospitality' : 'theme'} card`}>{#if isHospitalityPartial(themePreview) || !piratePreview && !isThemeImplemented(themePreview)}<span class="theme-unimplemented preview-status">{isHospitalityPartial(themePreview) || isThemePlayable(themePreview) ? 'Partially implemented' : 'Not implemented'}</span>{/if}</div></div>
          {#if choosingInterceptHero || choosingLeviathanHero}<div class="intercept-prompt">choose a player</div>{/if}
          {#if piratePreview}<p>Save this card to cancel an Intercept from a pirate stronghold.</p>{:else if mustDiscardThemes}<p>Discard this card to reduce your hand to seven.</p>
          {:else if !isThemePlayable(themePreview)}<p class="theme-unavailable">{highlightedForPlayer(themePreview) ? `${scheduleLabel(highlightedForPlayer(themePreview))} timing is available; this effect is not implemented yet.` : 'This card is not implemented yet and cannot be played.'}</p>{:else if themePreview.endsWith('-intercept.webp') && state.game?.themeSchedule === 'voyage' && !interceptTargets(state,selectedShip).length}<p class="theme-unavailable">No eligible hero: another ship must be in a sea adjacent to your ally or an available pirate hideout.</p>{:else if themePreview.endsWith('-leviathan.webp') && !leviathanTargets(state).length}<p class="theme-unavailable">Requires a player in deep water.</p>{:else if oracleDrawRegions(themePreview) && !themeScheduleAvailable(themePreview,state.game,themeSchedules)}<p class="theme-unavailable">Requires a palace in {themePreview.endsWith('-kothar.webp') ? 'Cyprus, Phoenicia, or Egypt' : 'Cyprus, Hatti, or Syria'}.</p>{:else if !canPlaySeaGodCard(themePreview)}<div class="sea-god-unavailable" role="status">No palace other than Thebes is open to your ship.</div>{:else if !canPlayHiddenCard(themePreview)}<p class="theme-unavailable">Available before week 1 and between weeks.</p>{:else if !canPlayOracleDraw(themePreview)}<p class="theme-unavailable">There are no theme cards available to draw.</p>{:else if !canPlayMarriage(themePreview)}<p class="theme-unavailable">Requires an unvisited palace during an alliance attempt.</p>{:else if ['knowledge-sharing', 'famine-relief', 'military-aid', 'international-style'].includes(allianceCard(themePreview))}<p>Use eligible gifts from your ship or neighboring allies.</p>{/if}
          {#if piratePreview}<button class="preview-play" disabled={status !== 'Connected' || !pirateResponse} onclick={() => { send({type:'cancel-with-pirate-ally',path:themePreview}); themePreview=null; }}>Cancel Intercept</button>{:else if zeusPreview}<button class="progress-cue preview-play zeus-cancel" disabled={status !== 'Connected'} onclick={() => playTheme(themePreview,'theme')}>Play Theme</button>
          {:else if stormPatronessPreview}
          {:else if stormReversesPreview}<button class="progress-cue preview-play" disabled={status !== 'Connected'} onclick={() => { send({type:'play-theme',path:themePreview}); themePreview=null; }}>Play Storm Reverses</button>
          {:else if mustDiscardThemes}<button class="preview-play progress-cue" disabled={status !== 'Connected'} onclick={() => { send({type:'discard-excess-theme',index:themeHand.indexOf(themePreview)}); themePreview=null; }}>Discard card</button>{:else}
          {#if choosingInterceptHero || choosingLeviathanHero}{:else if patronessChoice && themePreview?.endsWith('-divine-patroness.webp')}{#each [1,2,3] as distance}<button class="progress-cue" style={themeButtonStyle(themePreview)} onclick={() => { send({type:'play-divine-patroness',path:themePreview,value:distance}); patronessChoice=false; themePreview=null; }}>Move {distance}</button>{/each}{:else}
          {#each themeSchedules[themePreview]?.length > 1 ? themeSchedules[themePreview] : [null] as schedule}
            <button class="progress-cue preview-play" class:voyage-theme-play={voyageThemeWindow} style={themeButtonStyle(themePreview)} disabled={(schedule !== 'dice' && /-will-of-zeus\.webp$/.test(themePreview)) || (themePreview.endsWith('-intercept.webp') && (!['voyage','trade'].includes(schedule) || !interceptTargets(state,selectedShip).length)) || (!isThemePlayable(themePreview) || (themePreview.endsWith('-leviathan.webp') && !(status === 'Connected' && leviathanAvailable(state,selectedShip)))) || !themeScheduleAvailable(themePreview, state.game, themeSchedules) || (themePreview.endsWith('-master-shipwork.webp') && state.game?.themeSchedule === 'repair' && (!repairPalace || !!state.game.players[selectedShip]?.masterShipwork)) || !canPlayMarriage(themePreview) || !canPlayHiddenCard(themePreview) || !canPlaySeaGodCard(themePreview) || (schedule !== 'dice' && !canPlayOracleDraw(themePreview)) || status !== 'Connected' || (schedule !== 'dice' && !!state.lobby && state.game?.activePlayer !== selectedShip && !themePreview.endsWith('-man-overboard.webp')) || (schedule === 'dice' ? !diceScheduleAvailable(state.game) : schedule && schedule !== state.game?.themeSchedule)} onclick={() => playTheme(themePreview, schedule || state.game?.themeSchedule)}>{schedule ? `Play ${scheduleLabel(schedule)}` : 'Play card'}</button>
          {/each}{/if}{/if}
          <button class="preview-return theme-cancel progress-cue" onclick={() => { themePreview=null; diceCard=null; patronessChoice=false; leviathanChoice=false; interceptChoice=false; }}>Cancel</button>
        </section>
      {:else if viewedLocation}
        <section class="turn-panel palace-preview-panel" aria-label={`${viewedLocation.name} preview`}>
          <div class="interaction-scroll palace-scroll location-preview-scroll" role="region" aria-label={`${viewedLocation.name} details`} tabindex="0">
            <BoardLocationPreview location={viewedLocation} />
            <div class="location-preview-title">{viewedLocation.name}</div>
            <div class="location-details">{#if viewedLocation.detail}<div>{viewedLocation.detail}</div>{/if}{#if viewedLocation.type === 'sea-region' || viewedLocation.type === 'land-region'}<LocationFlavor kind={viewedLocation.type === 'sea-region' ? 'sea' : 'land'} id={viewedLocation.id} />{/if}</div>
          </div>
        </section>
      {:else if viewedPalace}
        <section class="turn-panel palace-preview-panel" aria-label={`${viewedPalace.name} palace preview`}>
          {@render palaceDetails(viewedPalace, null, false, null, null, true)}
          <button onclick={() => viewedPalace=null}>Done</button>
        </section>
      {/if}
      {#if delayPreview || sequencePreview}
      {:else if eliteMerchantActive && !cargo.some(gift => gift.kind === 'damage' && !gift.slot) && !expertPreview && !themePreview && !viewedPalace && !viewedLocation}
      <EliteMerchant market={state.game.encounter.eliteMerchant} card={state.game.encounter.path} offers={merchantOffers} onoffers={(ids) => merchantOffers=ids} payment={paymentGifts.map(id => ({id,gift:paymentGift(cargo,id)})).filter(item => item.gift)} onpayment={(id) => paymentGiftClick(id)} {paymentTotal} {merchantOfferValue} />
      {:else if selectingPayment && !diplomacyPayment && !teukrosCard && !raidCard && !expertPreview && !themePreview && !viewedPalace && !viewedLocation}
      <div class:oracle-payment-column={oraclePayment || watchingOraclePayment} class:repair-payment-column={oraclePayment || watchingOraclePayment} class:payment-wrapper={!oraclePayment && !watchingOraclePayment}>
      {#if oraclePayment || watchingOraclePayment}<div class="oracle-payment-header phase-progress-cue"><img src="/assets/oracle-bird.webp" alt=""><div>Oracle{palaceById(state.game?.palaceId) ? ` at ${palaceById(state.game.palaceId).name}` : ''}</div></div>{/if}
      <PaymentArea
        title={hostagePayment ? 'Gifts to return' : dedicationPayment ? 'Gift to the Gods' : soldierPayment ? 'Sea Peoples' : oraclePayment || watchingOraclePayment ? `Sacrificed Fame (${paymentTotal}/${ORACLE_COST})` : diplomacyPayment ? 'Fame' : 'Gifts'}
        current={oraclePayment || watchingOraclePayment ? null : hostagePayment ? waylaidSelectedCount : soldierPayment ? soldierTotal : diplomacyPayment ? diplomacyTotal : paymentTotal}
        required={hostagePayment ? state.game.encounter.rank : diplomacyPayment ? 3 : oraclePayment || watchingOraclePayment ? ORACLE_COST : null}
        detail={dedicationPayment ? `Return one gift worth ${dedicationValue(cargo)} fame.` : soldierPayment ? `Sack bonus: +${soldierTotal}` : diplomacyPayment ? `${['Gold-ringed gifts', ...allianceCategoryLabels].join(' · ')}${allianceCategoryLabels.length ? ' (including neighboring allies)' : ' only'} · Diplomacy bonus: +${Math.floor((diplomacyTotal) / 3)}` : !hostagePayment && themePaymentTotal !== paymentTotal ? `Theme card fame: ${themePaymentTotal}/${ORACLE_COST}` : ''}
        allowAllies={diplomacyPayment && activeAllianceKinds.length > 0}
        items={[...visiblePaymentGifts.map(id=>({id,gift:paymentGift(paymentCargo,id,paymentAllowsStaging)})).filter(item=>item.gift).map(item=>({...item,title:giftLabel(item.gift),label:item.gift.components ? `${giftLabel(item.gift)}; click to separate gifts` : 'Return gift to ship'})), ...allySelections.map(option=>({id:`ally:${JSON.stringify([option.rootId,option.partId])}`,ally:option,gift:option.gift,title:`${giftLabel(option.gift)} from ${option.name}`,label:`Return ${giftLabel(option.gift)} to ${option.name}`}))]}
        showStaging={paymentAllowsStaging}
        fullWidthStaging={oraclePayment || watchingOraclePayment}
        availableItems={paymentAllowsStaging ? remainingPaymentCargo(paymentCargo,visiblePaymentGifts,true).filter(gift => !gift.slot && paymentGift(paymentCargo,gift.id,true) && (!hostagePayment || waylaidEligibleGift(gift))).map(gift => ({id:gift.id,gift,title:giftLabel(gift)})) : []}
        onavailable={(item) => { if (!consumeDragClick()) setPaymentGift(item.id,true); }}
        connected={!watchingOraclePayment}
        onstart={(event,item)=>{ if (!item.ally) startPointerDrag(event,'gift',{id:item.id,src:giftImage(item.gift)}); }}
        onmove={updatePointerDrag} onend={finishPointerDrag} oncancel={(event)=>finishPointerDrag(event,true)} onselect={(item)=>{ if (item.ally) allySelections=allySelections.filter(option=>option!==item.ally); else paymentGiftClick(item.id); }} />
      </div>
      {:else if state.game?.interceptPlunder?.palaceId && !expertPreview && !themePreview && !viewedPalace && !viewedLocation}
        <div class="staging-column"><section class="staging-area" aria-label="Intercepted gifts">
          <h3>Gifts for {palaceById(state.game.interceptPlunder.palaceId)?.name}</h3>
          <p>Select the gifts the ally will keep. The rest return to the Gift Pool.</p>
          <div class="cargo">{#each state.game.interceptPlunder.giftIds as id (id)}{@const gift=state.game.players[state.game.interceptPlunder.player]?.cargo?.find(item=>item.id===id)}{#if gift}<button class:intercept-gift-selected={interceptSelection.includes(id)} aria-pressed={interceptSelection.includes(id)} aria-label={`Keep ${giftLabel(gift)}`} disabled={status !== 'Connected' || state.game.interceptPlunder.player !== selectedShip} onclick={() => interceptSelection=interceptSelection.includes(id) ? interceptSelection.filter(item=>item!==id) : [...interceptSelection,id]}><img src={giftImage(gift)} alt=""></button>{/if}{/each}</div>
        </section></div>
      {:else if seaRepair && !expertPreview && !themePreview && !viewedPalace && !viewedLocation}
        <section class="turn-panel" aria-label="Repairs at Sea"><div class="interaction-scroll palace-scroll"><img class="palace-closeup harbor-scene" src="/assets/ship-repair.webp" alt="Shipbuilding and repair"><div class="location-details">{#if seaRepair.remaining > 0}<h2>{seaRepairOwn ? 'Click damage to remove it' : `Waiting for ${heroNames[seaRepair.player]} to choose damage`}</h2><p>{seaRepair.remaining} {seaRepair.remaining === 1 ? 'damage token remains' : 'damage tokens remain'} to remove.</p>{:else}<h2>Repair complete</h2><p>{seaRepair.removed} {seaRepair.removed === 1 ? 'damage token has' : 'damage tokens have'} been removed.</p>{/if}</div></div></section>
      {:else if !mustDiscardThemes && (repairPending || repairComplete || watchingRepair) && !cargo.some(gift => gift.kind === 'damage' && !gift.slot) && !teukrosCard && !raidCard && !expertPreview && !themePreview && !viewedPalace && !viewedLocation}
        <section class="turn-panel" aria-label={repairPending ? "Choose damage or Rats to remove" : "Ship repair"}><div class="interaction-scroll palace-scroll"><img class="palace-closeup harbor-scene" src="/assets/ship-repair.webp" alt="Shipbuilding and repair"><div class="location-details">{#if repairPending}<h2>Click damage or Rats to remove it</h2>{:else if watchingRepair && (!state.game?.repairComplete || state.game?.repairDelayPending)}<h2>Waiting for {heroNames[state.game.activePlayer]} to repair</h2>{:else if !state.game.repairDamageRemoved}<h2>Repair</h2><p>Each repair costs a Delay card.</p>{:else}<h2>Repair complete</h2><p>{state.game.repairDamageRemoved} {state.game.repairDamageRemoved === 1 ? 'token has' : 'tokens have'} been removed from {watchingRepair ? `${heroNames[state.game.activePlayer]}'s ship` : 'your ship'}.</p>{/if}</div></div></section>
      {:else if hospitalityCardView && hospitalityStaging && !teukrosCard && !raidCard && !expertPreview && !themePreview && !viewedPalace && !viewedLocation}
        <section class="turn-panel" aria-label="Hospitality card"><div class="interaction-scroll card-view" role="region" aria-label="Hospitality card" tabindex="0"><div class="theme-preview-face"><img class="hospitality-card" src={state.game.encounter.path} alt={`${state.game.encounter.name} hospitality card`}>{#if isHospitalityPartial(state.game.encounter.path)}<span class="theme-unimplemented preview-status">Partially implemented</span>{/if}</div></div></section>
      {:else if showStaging && !teukrosCard && !raidCard && !expertPreview && !themePreview && !viewedPalace && !viewedLocation}
          <div class="staging-column">{#if failedSack && !sackShipwreck}<div class="sack-failed"><div class="sack-city"><img src="/assets/city.png" alt="City"><span class="sack-difficulty" aria-label={`Minimum roll to sack: ${failedSack.target + 1}`}>{failedSack.target + 1}</span></div><div class="sack-failed-title">Sack failed</div><div class="sack-failed-detail">Rolled {failedSack.roll.total}; needed {failedSack.target + 1}.</div></div>{/if}{#if watchedDamageEncounter?.stage === 'shipwreck' || sackShipwreck}{#if state.game?.stormEncounter?.source === 'intercept'}<div class="intercept-gifts-message" role="alert">{interceptAlly ? `Your gifts go to ${interceptAlly.name}.` : 'Your gifts return to the Gift Pool.'}</div>{:else}<img class="shipwreck-art" src="/assets/shipwreck.webp" alt="Shipwreck"><div role="alert">{state.game?.stormEncounter?.noAvailablePalace ? 'No palace is available; the ship is shipwrecked.' : 'Heavy damage in all three middle slots has shipwrecked the ship.'}</div>{/if}{/if}
          <section class="staging-area" class:target={cargoLoading && draggingGift} aria-label="Staging area" data-gift-drop="staging">
            {#if state.game?.interceptPlunder}
              <h3>Plunder from {plunderTarget}</h3>
              <p>Load any intercepted gifts you want to keep. Gifts left here return to the Gift Pool.</p>
            {:else if state.game?.sack?.loading || (watchedDamageEncounter?.stage === 'cargo' || watchedDamageEncounter?.stage === 'shipwreck' && watchedDamageEncounter?.source === 'intercept')}
              <h3>Take all damage to continue</h3>
              <div class="staging-subtitle">Click to flip.</div>
            {:else if state.game?.encounter?.market && !state.game.encounter.market.complete}
              <h3>Take box · {marketCount(stagingCargo)} / {state.game.encounter.market.initialCount ?? state.game.encounter.market.giftIds.length} gifts</h3>
              <p>Leave at least the starting number of gifts in the box.</p>
            {:else if state.game?.encounter?.portPending && state.game.encounter.name === 'Diplomacy' && state.game.diplomacy?.heroGiftsDrawn}
              <h3>Talthybius Ability</h3>
            {:else}
              {#if state.game?.phase === 'hospitality' && state.game?.palaceChoice === 'hospitality' && state.game?.encounter?.portPending && state.game.encounter.giftBreakdown}
                <h3>Hospitality Gifts</h3>
                <div class="staging-subtitle">Click to flip.</div>
                {@render giftBreakdownTable(state.game.encounter.giftBreakdown, state.game.encounter.drawn)}
              {:else}
                <h3>Staging Area</h3>
                {#if state.game?.palaceChoice === 'sack' && state.game?.sack?.success}<div class="staging-subtitle">Click to flip.</div>{/if}
              {/if}
            {/if}
            {#if stagingCargo.some(gift => gift.kind === 'damage' && !gift.slot && gift.weights?.[gift.faceUp === false ? 'back' : 'front'] !== 'swept')}
              <p>Load all damage before continuing.</p>
            {/if}
            {#if waitingCargoRats(stagingCargo,state.game?.encounter)}
              <p>Load the Rats into a red or black slot to continue. If none can take them, you can continue without them.</p>
            {/if}
            {#if stagingCargo.some(gift => gift.kind === 'damage' && !gift.slot && arrivingDamageIds.includes(gift.id) && gift.weights?.[gift.faceUp ? 'front' : 'back'] === 'swept')}
              <p>Swept tokens move the ship and storm when you continue.</p>
            {/if}
            <div class="cargo">{#each stagingCargo.filter(gift => !gift.slot) as gift (gift.id)}<button disabled={watchingParis || watchingHospitality || watchingIntercept || !!watchingDamagePlayer} data-gift-id={gift.id} data-flip={flipBadge(gift)} title={giftLabel(gift)} class:stack-target={activeGift && (canStackGifts(activeGift,gift) || canRepairWithRope(activeGift,gift))} class:drag-source={draggingGift === gift.id} data-press-ignore onpointerdown={(event) => startPointerDrag(event,'gift',{id:gift.id,src:giftImage(gift)})} onpointermove={updatePointerDrag} onpointerup={finishPointerDrag} onpointercancel={(event) => finishPointerDrag(event,true)} onclick={(event) => giftClick(event,gift)} aria-label={gift.kind === 'damage' ? (canFlipDamage(state.game,gift,selectedShip) ? 'Damage token; click to flip; shift-click to load' : 'Damage token; shift-click to load') : `${giftLabel(gift)}; ${gift.components ? 'click to separate; ' : ''}${!gift.components && gift.kind !== 'expert' && (state.game?.phase === 'paris' && state.game.startingGiftIds?.includes(gift.id) || state.game?.encounter?.portPending && state.game.encounter.drawnGiftIds?.includes(gift.id)) ? 'click to flip; ' : ''}shift-click to load`}><img src={giftImage(gift)} alt="" draggable="false"></button>{/each}{#each (state.game?.stormEncounter?.tokens || []).filter(token => token === 'swept').slice(state.game?.stormEncounter?.sweptIds?.length || 0) as token}<img class="swept-token" src="/assets/tokens/swept.webp" alt="Swept token" draggable="false">{/each}</div>
            <div class="staging-drop" aria-hidden="true"></div>
            {#if watchedDamageEncounter?.stage === 'cargo' && !watchedDamageEncounter.source}
              <section class="storm-token-rules" aria-label="Storm token rules">
                <div><img src="/assets/tokens/swept.webp" alt="Swept token"><span aria-hidden="true">=</span><span>Move your ship one sea.</span></div>
                <div><img src="/assets/tokens/damage.webp" alt="Damage token"><span aria-hidden="true">=</span><span>Heavy damage in all three middle slots shipwrecks your ship.</span></div>
                <div><img src="/assets/tokens/damage-medium.webp" alt="Medium damage"><img src="/assets/tokens/damage-light.webp" alt="Light damage"><span aria-hidden="true">=</span><span>Blocks gift storage.</span></div>
              </section>
            {/if}
          </section></div>
      {/if}
      {#snippet voyageSubmissions(compact = false)}
        <div class="voyage-submissions" class:compact style:--voyage-player-count={Math.max(1, playerOrder.length)} role="region" aria-label="Voyage cards by player">
          {#each (compact ? voyageDisplayOrder : [0,1,2,3].map(index => voyageDisplayOrder[index])) as color}
            <div class="voyage-cell" class:empty={!color} class:phase-progress-cue={!!color && state.game?.voyageStage === 'resolve' && state.game.activePlayer === color} class:voyage-inactive={!!color && state.game?.voyageStage === 'resolve' && state.game.activePlayer !== color} class:voyage-docked={!!color && !!state.game?.players?.[color]?.encounterPalace} style:--player-color={color ? `var(--${heroColors[color]}-dark)` : '#000'}>
              {#if color}
              <div class="voyage-player-name"><span class="voyage-hero-name">{heroNames[color]}</span>{#if state.game?.voyageStage === 'resolve' && effectiveVoyagePriority(state.game.voyageCommitted?.[color], state.game.players[color]) != null && !(state.game.players[color]?.masterShipwork && !state.game.voyageResolution?.includes(color))}{@const priority = effectiveVoyagePriority(state.game.voyageCommitted[color], state.game.players[color])} <span class="voyage-order" class:priority-zero={!!state.game.players[color]?.masterShipwork} aria-label={`Voyage priority ${priority}${state.game.players[color]?.masterShipwork ? ' (Master Shipwork)' : ''}`}>{state.game.players[color]?.masterShipwork ? 'Priority 0' : priority}</span>{/if}{#if !compact && state.game?.voyageStage !== 'select'} <span class="voyage-status">{!state.game?.voyageCommitted?.[color] ? (sittingOut(state.game,color) ? 'Delayed' : 'Waiting') : state.game?.voyageStage === 'resolve' && !state.game.voyageResolution?.includes(color) ? 'Played' : 'Queued'}</span>{/if}</div>
              {#if state.game?.voyageCommitted?.[color] && (state.game?.voyageStage !== 'resolve' || state.game.voyageResolution?.includes(color))}
              <div class="submitted-voyage" class:revealed={(state.game?.voyageStage === 'resolve' && state.game.activePlayer === color)}>
              <div class="submitted-voyage-inner">
                <img class="voyage-back" srcset={`/tray/voyage/back-${voyageBackSeason}.webp 270w, /cards/voyage/back-${voyageBackSeason}.webp 600w`} sizes="(max-width: 700px) 25vw, 180px" src={`/cards/voyage/back-${voyageBackSeason}.webp`} alt={(state.game?.voyageStage === 'resolve' && state.game.activePlayer === color) ? '' : `${heroNames[color]}'s voyage card, face down`}>
                {#if (state.game?.voyageStage === 'resolve' && state.game.activePlayer === color)}<img class="voyage-face" style:--voyage-angle={`${(state.game.players[color]?.voyageRotation || 0) + (state.game?.shiftingWind ? 180 : 0)}deg`} src={state.game.voyageCommitted[color]} alt={`${heroNames[color]}'s voyage card`}>{/if}
              </div>
              </div>
              {:else if sittingOut(state.game,color)}
              <div class="submitted-voyage delay-submission"><div class="submitted-voyage-inner"><img class="voyage-back" srcset={`/tray/voyage/back-${voyageBackSeason}.webp 270w, /cards/voyage/back-${voyageBackSeason}.webp 600w`} sizes="(max-width: 700px) 25vw, 180px" src="/cards/voyage/delay.webp" alt={`${heroNames[color]} is delayed this week`}></div></div>
              {/if}
              {/if}
            </div>
          {/each}
        </div>
      {/snippet}
      <div class="gameplay-content" hidden={mustDiscardThemes || delayPreview || sequencePreview || state.game?.phase === 'helen-year' && !state.game?.helenLook || !!state.game?.zeusResponse || !!state.game?.stormResponse || !!state.game?.beggingResponse || !!state.game?.soloStormResponse || !!state.game?.insideInformation || !!insideCard || !!trickeryCard || !!manOverboardCard || !!expertPreview || !!themePreview || !!teukrosCard || !!untimelyCard || !!raidCard || !!desertionCard || !!viewedPalace || !!viewedLocation || showStaging || selectingPayment && !diplomacyPayment || !!seaRepair || !mustDiscardThemes && (repairPending || repairComplete || watchingRepair)}>
      {#if heroSelection}
        <section class="turn-panel welcome-panel" aria-label="Hero pick order">
          <div class="interaction-scroll palace-scroll" role="region" aria-label="Pick order" tabindex="0">
            <p class="hero-intro">The highest 2d6 differential picks first.</p>
            <HeroPickOrder selection={heroSelection} seats={state.lobby.seats} mine={heroSeat} solo={!!state.lobby.solo} preview={heroHover} previewSeat={heroPreviewSeat} />
          </div>
        </section>
      {:else if state.game?.phase === 'welcome'}
        <section class="turn-panel welcome-panel" aria-label="Welcome to Stormy Seas">
          <div class="interaction-scroll palace-scroll" role="region" aria-label="Welcome and player order" tabindex="0">
            <h2>Welcome to Stormy Seas!</h2>
            <ol class="player-order" aria-label="Player order">
              {#each playerOrder as color, index (color)}
                <li style:--player-color={`var(--${heroColors[color]}-light)`}>{index + 1}. {heroNames[color]}{#if state.lobby?.seats.find(seat => seat.color === color)?.name}<span>{state.lobby.seats.find(seat => seat.color === color).name}</span>{/if}</li>
              {/each}
            </ol>
          </div>
        </section>
      {:else if state.game?.phase === 'encounter-wait'}
        {@const pending = (state.game.asyncEncounters?.players || []).filter(color => !state.game.asyncEncounters.done.includes(color))}
        <section class="turn-panel" aria-live="polite"><div class="interaction-scroll palace-scroll" role="region" aria-label="Waiting for other encounters" tabindex="0"><img class="palace-closeup harbor-scene" src="/assets/harbor-arrival.webp" alt="A ship entering a busy harbor"><div class="location-details"><h2>Waiting for other heroes</h2><p>{pending.length ? `${pending.map(color => heroNames[color]).join(', ')} ${pending.length === 1 ? 'is' : 'are'} still resolving their encounter.` : 'Every hero has finished.'}</p></div></div></section>
      {:else if state.game?.phase === 'paris' && !state.game?.stormEncounter && selectedShip !== 'yellow'}
        <section class="turn-panel voyage-waiting" aria-live="polite"><h2>Waiting for Paris</h2><p>Paris is loading his ship.</p></section>
      {:else if watchedFairWind}
        <section class="turn-panel fair-wind-panel" aria-label="Fair Wind and Smooth Seas" aria-live="polite"><div class="interaction-scroll card-view"><img class="preview-card" src={cardImage(watchedFairWind.path)} alt="Fair Wind and Smooth Seas theme card"></div><div class="fair-wind-notice">{heroNames[watchedFairWind.player]} played Fair Wind and Smooth Seas.</div></section>
      {:else if asyncFinish}
        {@const palace = palaceById(state.game.players[selectedShip]?.encounterPalace)}
        <section class="turn-panel palace-preview-panel" aria-live="polite" aria-label="Voyage complete">{#if state.game.players[selectedShip]?.shipwrecked}{@render shipwreckDetails(true, selectedShip)}{:else if palace}{@render palaceDetails(palace, null, true)}{:else}{@render seaDetails(selectedShip)}{/if}</section>
      {:else if arrivalPending}
        {@const palace = palaceById(state.game.players[selectedShip].encounterPalace)}
        <section class="turn-panel palace-preview-panel" aria-live="polite">{#if palace}{@render palaceDetails(palace, null, true)}{/if}</section>
      {:else if seaArrivalPending}
        <section class="turn-panel palace-preview-panel" aria-live="polite">{@render seaDetails(selectedShip)}</section>
      {:else if state.game?.phase === 'voyage' && state.game.voyageStage === 'inter-voyage' && !state.game.stormEncounter && !state.game.stormGroup}
        <section class="turn-panel" aria-live="polite"><div class="interaction-scroll palace-scroll" role="region" aria-label="Voyage cards" tabindex="0">{#if state.game.preVoyage}<img class="palace-closeup harbor-scene" src="/assets/harbor-scene.webp" alt="Ships in a busy harbor"><div class="location-details"><h2>Voyage is about to begin.</h2></div>{:else}<img class="palace-closeup harbor-scene" src="/assets/inter-voyage.webp" alt="A ship escaping at sea"><div class="location-details"><h2>After week {Math.max(1, (state.game.voyagePlay || 2) - 1)}</h2></div>{/if}</div></section>
      {:else if watchedAsyncShipwreck && state.game?.phase === 'voyage' && state.game.voyageStage === 'resolve' && state.game.activePlayer !== selectedShip && !state.game.stormEncounter && !state.game.stormGroup}
        <section class="turn-panel palace-preview-panel" aria-live="polite" aria-label="Voyage complete">{@render shipwreckDetails(false, watchedAsyncShipwreck)}</section>
      {:else if state.game?.phase === 'handoff' && (!state.lobby || state.game.activePlayer === selectedShip)}
        <section class="turn-panel handoff-panel" aria-live="polite"><span class="panel-kicker">PASS PLAY</span><h2>Over to {heroNames[state.game.handoff.player]}</h2><p>{state.game.handoff.phase === 'voyage' ? 'The next player plays one voyage card.' : 'Voyages are complete. Each player resolves their encounter and repair before passing.'}</p></section>
      {:else if finishingVoyage && state.lobby && !soloView && state.game.activePlayer !== selectedShip && state.game.players[state.game.activePlayer]?.shipwrecked && !state.game.stormEncounter && !state.game.stormGroup}
        <section class="turn-panel palace-preview-panel" aria-live="polite" aria-label="Voyage complete">{@render shipwreckDetails(false)}</section>
      {:else if seaArrivalPending}
        <section class="turn-panel palace-preview-panel" aria-live="polite"><h2>Out at sea</h2>{@render voyageBreakdown(selectedShip, true)}</section>
      {:else if arrivalPending && state.game?.stormEncounter?.source !== 'intercept'}
        {@const palace = palaceById(state.game.players[selectedShip].encounterPalace)}
        <section class="turn-panel palace-preview-panel" aria-live="polite">{#if palace}{@render palaceDetails(palace, null, true)}{/if}</section>
      {:else if waitingForVoyagers.length && !state.game?.stormEncounter && !state.game?.stormGroup}
        {@const palace = palaceById(state.game.players[selectedShip].encounterPalace)}
        <section class="turn-panel palace-preview-panel" aria-live="polite">{#if palace}{@render palaceDetails(palace, null, true)}{/if}</section>
      {:else if state.game?.phase === 'voyage' && !state.game.stormEncounter && (simultaneousVoyage && state.game.voyageCommitted?.[selectedShip] || state.lobby && !soloView && state.game.voyageStage === 'resolve' && state.game.activePlayer !== selectedShip)}
        <section class="turn-panel voyage-waiting" aria-live="polite">
          {#if state.game.voyageCommitted?.[selectedShip]}<div class="interaction-scroll card-view" role="region" aria-label="Voyage card" tabindex="0"><div class="theme-preview-face voyage-preview-face"><img class="preview-card" style:transform={`rotate(${(state.game.players[selectedShip]?.voyageRotation || 0) + (state.game.shiftingWind ? 180 : 0)}deg) scale(${state.game.players[selectedShip]?.voyageRotation ? 5 / 7 : 1})`} src={state.game.voyageCommitted[selectedShip]} alt="Your voyage card preview"></div></div>{/if}
          {@render voyageSubmissions(true)}
        </section>
      {:else if ['helen','oracle'].includes(state.game?.helenLook?.source) && !canLookHelen}
        <section class="turn-panel" aria-live="polite"><div class="interaction-scroll palace-scroll" role="region" aria-label="Searching for Helen" tabindex="0"><img class="palace-closeup harbor-scene" src="/assets/helen-search.webp" alt="Searching for Helen"><div class="location-details"><h2>{heroNames[state.game.helenLook.player || state.game.activePlayer]} is searching for Helen.</h2></div></div></section>
      {:else if state.game && state.lobby && state.game.activePlayer !== selectedShip && state.game.phase !== 'upkeep' && state.game.phase !== 'pre-voyage' && !state.game.stormEncounter && !canSelectVoyage && !watchingHospitality && !watchingRepair && !mustDiscardThemes && !waitingForArrivals && !canLookHelen}<section class="turn-panel" aria-live="polite"><div class="interaction-scroll palace-scroll"><img class="palace-closeup harbor-scene" src="/assets/inter-voyage.webp" alt="Ship at sea"><div class="location-details"><h2>{heroNames[state.game.activePlayer]}'s voyage</h2><div>Waiting for {heroNames[state.game.activePlayer]}.</div></div></div></section>
      {:else if birdOmenCard}
        <section class="turn-panel" aria-live="polite"><h2>Bird Omen</h2><p>Select any theme cards to discard. Draw {birdOmenSelections.length + 1} {birdOmenSelections.length ? 'cards' : 'card'}.</p>{#if birdOmenSelections.length}<div class="interaction-scroll bird-omen-discards" role="group" aria-label="Theme cards to discard">{#each birdOmenSelections as card (card)}<button class="revealed-hand-card" aria-label={`Return ${card.split('/').at(-1).replace(/^\d+-/,'').replace('.webp','').replaceAll('-',' ')} to hand`} onclick={() => birdOmenSelections=birdOmenSelections.filter(item => item !== card)}><img src={cardImage(card)} alt="" draggable="false"></button>{/each}</div>{/if}</section>
      {:else if waitingForArrivals}
        <section class="turn-panel" aria-live="polite">{#if state.game.players[selectedShip]?.voyageDone && !state.game.players[selectedShip]?.encounterPalace && !state.game.players[selectedShip]?.shipwrecked}{@render seaDetails(selectedShip, false)}{:else}<h2>Waiting for arrivals</h2><p>Other players are drawing their theme cards.</p>{/if}</section>
      {:else if state.game?.roundPhase === 'encounter' && state.game.phase === 'end' && state.game.activePlayer === selectedShip && state.game.players[selectedShip]?.voyageDone && !state.game.players[selectedShip]?.encounterPalace && !state.game.players[selectedShip]?.shipwrecked}
        <section class="turn-panel" aria-live="polite">{@render seaDetails(selectedShip, false)}</section>
      {:else if state.game?.helenLook && watchingHospitality && ['rumors','hospitality-rumors','hospitality-omen','useful-contact'].includes(state.game.helenLook.source)}
        {@const hospitality = state.game.helenLook.source !== 'rumors'}
        {@const cardName = state.game.helenLook.source === 'hospitality-omen' ? 'Favorable Omen' : state.game.helenLook.source === 'useful-contact' ? 'Useful Contact' : 'Rumors of Helen'}
        <section class="turn-panel card-preview-panel" aria-label={hospitality ? 'Hospitality card' : 'Played theme card'}><h2>{heroNames[state.game.activePlayer]} {hospitality ? `drew ${cardName}` : 'played Rumors'}</h2><div class="interaction-scroll card-view"><img class="preview-card" src={state.game.helenLook.card} alt={hospitality ? `${cardName} hospitality card` : 'Rumors theme card'}></div></section>
      {:else if state.game?.helenLook?.source === 'caution' && !canLookHelen}
        <section class="turn-panel card-preview-panel" aria-label="Played theme card"><div class="interaction-scroll card-view"><img class="preview-card" src={state.game.helenLook.card} alt="A Caution to All theme card"></div></section>
      {:else if state.game?.helenLook && !canLookHelen}
        <section class="turn-panel"><h2>{state.game.helenLook.source === 'caution' ? 'Waiting for other players' : `Waiting for ${heroNames[state.game.helenLook.player || state.game.activePlayer]}`}</h2><p>{state.game.helenLook.source === 'escape' ? 'They may remove a Helen from a ship or palace.' : 'They may look at a Helen.'}</p></section>
      {:else if state.game?.helenLook}
        <HelenLook sacked={state.game.palaceChoice === 'sack' && state.game.sack?.success === true} onselect={(tokenId) => send({type:'select-escape-helen',tokenId})} helenWilling={state.game?.helenWilling !== false} continueLabel={helenContinueLabel} helens={state.game.helens} helenCase={state.game.helenLook.source === 'helen' ? 'neither' : null} look={state.game.helenLook} expertCardPath={state.game.helenLook.source === 'fugitive-diviner' ? (state.game.players[selectedShip]?.cargo || []).filter(gift => gift.slot).map(expertCard).find(card => card?.name === 'Fugitive Diviner')?.path : null} reveal={lookReveal} connected={status === 'Connected'} optional={optionalHelenLook} oncontinue={() => send({type:'finish-helen-look'})} />
      {:else if state.game?.phase === 'hospitality' && state.game.encounterStep === 'arrival'}
        {@const palace = palaceById(state.game.palaceId)}
        <section class="turn-panel palace-preview-panel" aria-live="polite">
          {#if palace}{@render palaceDetails(palace, null, true)}{/if}
        </section>
      {:else if hiddenCard}
        <section class="turn-panel"><h2>Choose a palace to hide</h2><p>Select any highlighted palace on the board.</p><button onclick={() => hiddenCard=null}>Cancel</button></section>
      {:else if interceptTarget}
        <section class="turn-panel card-preview-panel" aria-label="Choose an interceptor"><div class="interaction-scroll card-view" role="region" aria-label="Intercept card" tabindex="0"><img class="preview-card" src={cardImage(interceptCard)} alt="Intercept theme card"></div><div class="intercept-prompt">choose an intercepor</div><button onclick={() => { interceptTarget=null; interceptCard=null; }}>Cancel</button></section>
      {:else if state.game?.stormEncounter?.stage === 'arrival'}
        {@const palace = palaceById(state.game.stormEncounter.palaceId)}
        {#if palace}<section class="turn-panel palace-preview-panel"><h2>You were swept to {palace.name}</h2>{@render palaceDetails(palace)}</section>{/if}
      {:else if (finishingVoyage || seaArrivalPending) && !state.game.stormEncounter && !state.game.stormGroup}
        {@const own = !state.lobby || soloView || state.game.activePlayer === selectedShip}
        <section class="turn-panel palace-preview-panel" aria-live="polite" aria-label="Voyage complete">
          <h2>{own ? 'Voyage complete' : `${heroNames[state.game.activePlayer]} finished their voyage`}</h2>
          {#if finishingPalace}{@render palaceDetails(finishingPalace, null, true)}{:else if state.game.players[state.game.activePlayer]?.shipwrecked}
            {@render shipwreckDetails(own)}
          {:else}
            {@const color = state.game.activePlayer}
            {@const position = state.pieces?.[color]}
            <div class="interaction-scroll palace-scroll" role="region" aria-label="Voyage at sea details" tabindex="0">
              {#if position}
                {@const x = position.x * boardSize.width}
                {@const y = position.y * boardSize.height}
                <svg class="palace-closeup" viewBox={`${Math.max(0, Math.min(boardSize.width - 360, x - 180))} ${Math.max(0, Math.min(boardSize.height - 240, y - 120))} 360 240`} role="img" aria-label={`${heroNames[color]}'s ship at sea`}>
                  <image href={boardImage} width={boardSize.width} height={boardSize.height} />
                  <image href={`/assets/tokens/ship-${color === 'orange' ? 'yellow' : color}.webp`} x={x - boardSize.width * .025} y={y - boardSize.width * .025} width={boardSize.width * .05} height={boardSize.width * .05} />
                </svg>
              {/if}
              <div class="location-details"><h2>Out at sea</h2>{@render voyageBreakdown(color, true)}</div>
            </div>
          {/if}
        </section>
      {:else if state.game?.stormEncounter}
        <StormResolution encounter={state.game.stormEncounter} {send} connected={status === 'Connected' && (!state.lobby || soloView || state.game.activePlayer === selectedShip)} adminMode={adminMode} stormPosition={state.storm} shipPosition={state.pieces?.[state.game.activePlayer]} shipColor={state.game.activePlayer} cargo={state.game.players?.[state.game.activePlayer]?.cargo || []} interceptAllyName={interceptAlly?.name} interceptAttackerName={heroNames[state.game.stormGroup?.activePlayer]} />
      {:else if state.game}
        <section class="turn-panel" class:upkeep-panel={state.game.phase === 'upkeep'} aria-live="polite">
          {#if state.game.phase === 'upkeep'}
            {#if upkeepTradeStage}
              <UpkeepTrade room={state} color={upkeepTrader(state.game)} canAct={upkeepManaging} connected={status === 'Connected'} bind:selection={tradeSelection} {heroNames} onsend={send} />
            {:else if upkeepPalace}
              <div class="interaction-scroll palace-scroll" role="region" aria-label={`${upkeepPalace.name} upkeep`} tabindex="0">
                {@render palaceMap(upkeepPalace, {type:'ally',color:state.game.alliances?.[upkeepPalace.id]?.[0] || 'blue'})}
                <PalaceUpkeep palace={upkeepPalace} giftIds={upkeepGiftIds} boardGifts={state.boardGifts || {}} connected={status === 'Connected' && upkeepManaging} draggingId={draggingGift} onflip={(id) => { if (consumeDragClick()) return; if (state.boardGifts?.[id]?.components) send({type:'split-gift',id}); else if (upkeepGiftIds.includes(id)) send({type:'flip-upkeep-gift',id}); }} onstart={(event,id,gift) => startPointerDrag(event,'gift',{id,src:giftImage(gift)})} onmove={updatePointerDrag} onend={finishPointerDrag} oncancel={(event) => finishPointerDrag(event,true)} />
              </div>
            {:else if state.game.upkeep?.palaces?.length}
              <div class="interaction-scroll palace-scroll" role="region" aria-label="Allies generating gifts" tabindex="0">
                <img class="palace-closeup harbor-scene" src="/assets/harbor-scene.webp" alt="Ships in a busy harbor">
                <div class="location-details"><h2>Allies are generating gifts.</h2><div>{upkeepWaitingFor.map(color => heroNames[color]).join(', ')} {upkeepWaitingFor.length === 1 ? 'is' : 'are'} choosing what their allies keep. Trade follows in turn order.</div></div>
              </div>
            {:else}<h2>Upkeep</h2><p>No allied palaces to generate gifts.</p>{/if}
          {:else if state.game.phase === 'voyage'}
            {#if state.game.voyageStage === 'fair-wind'}<p>Fair Wind and Smooth Seas: play your voyage cards one after another.</p>{/if}
            {#if voyageSelecting}
              <p>Select a voyage card, then queue it. Choose your destination when your turn comes.</p>
              <button class="progress-cue queue-voyage" style:--voyage-week-color={`var(--phase-voyage-${state.game.voyagePlay || 1})`} style:--voyage-week-ink={state.game.voyagePlay >= 3 ? '#fff7e9' : 'var(--season-ink)'} disabled={status !== 'Connected' || !state.voyageInPlay?.[selectedShip] || voyagePreview !== state.voyageInPlay?.[selectedShip]} onclick={commitSelectedVoyage}>Queue selected card</button>
            {:else}
              {#if !parkedAtPalace && voyageHasStorm}<button class="progress-cue" disabled={status !== 'Connected' || !needsStormChoice} onclick={moveStormNow}>Move storm now</button>{/if}
              {#if !voyageSkipBlocked(state, selectedShip)}<button class="pass-card progress-cue" class:burn-card={voyageShipAtPalace} data-default-action={voyageShipAtPalace ? '' : undefined} disabled={!state.voyages?.[selectedShip] || status !== 'Connected'} onclick={() => send({type:'discard-voyage'})}>{voyageShipAtPalace ? (voyageHasStorm ? 'Burn card and move storm' : 'Burn selected voyage card') : 'Skip this voyage card'}</button>{/if}
            {/if}
            {@const displayedVoyage = state.game.voyageStage === 'resolve' ? state.game.voyageCommitted?.[state.game.activePlayer] : voyagePreview}
            {#if displayedVoyage && state.game.voyageStage !== 'inter-voyage'}<div class="interaction-scroll card-view" role="region" aria-label="Voyage card" tabindex="0"><div class="theme-preview-face voyage-preview-face"><img class="preview-card" style:transform={`rotate(${(state.game?.players?.[state.game.voyageStage === 'resolve' ? state.game.activePlayer : selectedShip]?.voyageRotation || 0) + (state.game?.shiftingWind ? 180 : 0)}deg) scale(${state.game?.players?.[state.game.voyageStage === 'resolve' ? state.game.activePlayer : selectedShip]?.voyageRotation ? 5 / 7 : 1})`} src={displayedVoyage} alt="Voyage card preview"></div></div>{/if}{#if voyageSelecting || state.game.voyageStage === 'resolve'}{@render voyageSubmissions(true)}{/if}
          {:else if state.game.phase === 'hospitality' && state.game.encounterStep === 'helen'}
            {#if state.game.palaceChoice === 'sack' && state.game.sack?.success}<div class="interaction-scroll palace-scroll sack-preview" role="region" aria-label="Sacked palace" tabindex="0"><div class="sack-city"><img src="/assets/sackedcity.png" alt="Sacked city"></div></div>{/if}
            {@const sourcePalace = palaceById((!state.game.helenOptions?.canCompare && state.game.helenSourcePalaceId))}
            {#if sourcePalace}<div class="interaction-scroll palace-scroll helen-source-preview" role="region" aria-label={`Helen from ${sourcePalace.name}`} tabindex="0">{@render palaceMap(sourcePalace)}</div>{/if}
            <span class="panel-kicker">ENCOUNTER · HELEN</span><HelenTable successfulSack={state.game.palaceChoice === 'sack' && state.game.sack?.success === true} selected={state.game.helenCase || (state.game.helenMode === 'compare' ? 'both' : state.game.helenMode === 'look' ? 'neither' : state.game.helenResult?.includes('Your previous Helen') ? 'ship' : state.game.helenResult?.startsWith('A Helen was brought') || state.game.helens.some(token => !token.owner && token.palaceId === state.game.palaceId) ? 'palace' : 'ship')} />
            {#if state.game.helenCase === 'both'}
              <p class="helen-outcome"><strong>Compare:</strong> You are amazed to meet a second Helen at the palace, identical to the one you have been carrying! After a brief but amusing comedy of errors, one of them admits that she is a phantom.</p>
            {:else if state.game.palaceChoice !== 'sack' && state.game.helenSourcePalaceId && state.game.helenCase === 'ship'}
              <p class="helen-outcome"><strong>Double and Swap:</strong> Your Host has fallen in love with Helen—or what he takes to be Helen. He outwardly observes the laws of hospitality, but secretly fabricates a phantom double which he successfully swaps with your own Helen.</p>
            {:else if state.game.palaceChoice !== 'sack' && state.game.helenSourcePalaceId && state.game.helenCase === 'palace'}
              <p class="helen-outcome"><strong>Take Double:</strong> Your Host believes that he is harboring the real Helen. Having naturally fallen in love and with no intention of giving her up, he manufactures a phantom double and passes this off to you as the real Helen.</p>
            {/if}
            {#if state.game.helenResult}<p>{state.game.helenResult}</p>{/if}
            {#if state.game.helenMode === 'compare' && comparisonTokens.length}
              <div class="helen-comparison" aria-label="Helen comparison">
                <div class="helen-bucket" style:grid-column="1"><span>Your ship</span></div><div class="helen-bucket" style:grid-column="2"><span>Palace</span></div>
                {#each comparisonTokens as token (token.id)}
                  <div class="helen-flip" style:grid-column={token.owner ? '1' : '2'} animate:flip={{duration:350}}>
                    <img class:helen-unwilling={state.game?.helenWilling === false} src={helenImage(token)} draggable="false" alt={`${token.owner ? 'Ship' : 'Palace'} ${helenFaces[token.id]?.faceUp ? helenFaces[token.id].identity.replaceAll('-', ' ') : 'face-down Helen'}`}>
                  </div>
                {/each}
              </div>
              {#if state.game.helenOptions?.canSwap}<button class="progress-cue" disabled={status !== 'Connected' || !!pendingHelenSwap} onclick={() => send({type:'swap-helens'})}>Swap Helens</button>{/if}
            {/if}
            <button class="helen-continue" disabled={status !== 'Connected'} onclick={() => send({type:'finish-helen-and-continue'})}>{endPhaseLabel}</button>
          {:else if state.game.phase === 'hospitality' && state.game.encounterStep === 'oracle'}
            <div class="oracle-choices"><button class="progress-cue oracle-theme" disabled={status !== 'Connected' || !((state.themeDrawCount ?? state.decks?.theme?.draw?.length ?? 0) || state.decks?.theme?.discard?.length)} onclick={() => paymentChoice='theme'}>Buy a theme card</button>{#if !state.disableHelens}<button class="progress-cue oracle-helen" disabled={status !== 'Connected' || !state.game.helens.some(token => !token.owner && token.palaceId)} onclick={() => paymentChoice='look'}>Look at a Helen</button>{/if}<button disabled={status !== 'Connected'} onclick={() => send({type:'finish-encounter'})}>{encounterExitLabel}</button></div>
          {:else if state.game.phase === 'hospitality'}
            {#if !state.game.palaceChoice && !state.game.encounter}
              {@const arrivalPalace = palaceById(state.game.palaceId)}
              <span class="panel-kicker">PALACE ARRIVAL</span><h2>Choose your approach</h2>
              {#if arrivalPalace}
                {@render palaceDetails(arrivalPalace, null, true)}
              {/if}
              <div class="palace-choices" use:dismissDetailsOnAction>
                <button class="hospitality-choice" onpointerenter={() => showApproach('hospitality', 'pointer')} onpointerleave={() => leaveApproach('hospitality', 'pointer')} onfocus={() => showApproach('hospitality', 'focus')} onblur={() => leaveApproach('hospitality', 'focus')} disabled={status !== 'Connected' || !!state.game.alliances?.[state.game.palaceId]?.length || (state.game.palacePreviouslyVisited ?? state.game.players?.[state.game.activePlayer]?.visitedPalaces?.includes(state.game.palaceId))} title={state.game.alliances?.[state.game.palaceId]?.length ? 'Hospitality is unavailable at an allied palace' : (state.game.palacePreviouslyVisited ?? state.game.players?.[state.game.activePlayer]?.visitedPalaces?.includes(state.game.palaceId)) ? 'You cannot have hospitality at a palace you have already visited.' : undefined} onclick={() => { clearApproach(); send({type:'choose-palace-action',choice:'hospitality'}); }}>Hospitality</button>
                <button class="diplomacy-choice" onpointerenter={() => showApproach('diplomacy', 'pointer')} onpointerleave={() => leaveApproach('diplomacy', 'pointer')} onfocus={() => showApproach('diplomacy', 'focus')} onblur={() => leaveApproach('diplomacy', 'focus')} disabled={status !== 'Connected' || !!state.game.sackedPalaces?.[state.game.palaceId]?.length || !!state.game.alliances?.[state.game.palaceId]?.length} title={state.game.alliances?.[state.game.palaceId]?.length ? 'Diplomacy is unavailable at an allied palace' : undefined} onclick={() => { clearApproach(); send({type:'choose-palace-action',choice:'diplomacy'}); }}>Diplomacy</button>
                <button class="sack-choice" onpointerenter={() => showApproach('sack-palace', 'pointer')} onpointerleave={() => leaveApproach('sack-palace', 'pointer')} onfocus={() => showApproach('sack-palace', 'focus')} onblur={() => leaveApproach('sack-palace', 'focus')} disabled={status !== 'Connected' || !!state.game.sackedPalaces?.[state.game.palaceId]?.length} onclick={() => { clearApproach(); send({type:'choose-palace-action',choice:'sack'}); }}>Sack palace</button>
              {#if state.game.alliances?.[state.game.palaceId]?.length}<button disabled={status !== 'Connected'} onclick={() => send({type:'choose-palace-action',choice:'stay-outside'})}>Stay outside</button>{/if}
              </div>
            {:else if state.game.palaceChoice === 'diplomacy'}
              {@const diplomacy = state.game.diplomacy}
              {@const palace = palaceById(state.game.palaceId)}
              <span class="panel-kicker">PALACE ARRIVAL</span><h2>Diplomacy</h2>
              {#if palace}
                {@const allyTarget = (diplomacy?.rank ?? (diplomacy?.supplyShortage ? Math.max(0, palace.rank - 1) : palace.rank)) * 2}
                <div class="interaction-scroll palace-scroll sack-preview" role="region" aria-label={`${palace.name} alliance difficulty`} tabindex="0">
                  <div class="sack-city diplomacy-city">
                    <img src="/assets/city.png" alt="City">
                    {#if diplomacy?.success}<img class="diplomacy-ally-marker" src={`/assets/tokens/ally-${state.game.activePlayer === 'orange' ? 'yellow' : state.game.activePlayer}.webp`} alt={`${heroNames[state.game.activePlayer]} alliance`}>{/if}
                    <span class="sack-difficulty" aria-label={`Minimum roll to ally: ${allyTarget + 1}`}>{allyTarget + 1}</span>
                  </div>
                  <div class="sack-instructions">
                    <p>{diplomacy?.supplyShortage ? 'Exceed 2x the reduced rank to ally.' : 'Exceed 2x the palace rank to ally.'}</p>
                  </div>
                </div>
              {/if}
              <p>Each 3 fame in {['gold-ringed gifts', ...allianceCategoryLabels].join(', ')} adds +1.{#if allianceCategoryLabels.length} Eligible category gifts may come from your ship or neighboring allies.{/if}</p>
              {#if diplomacy?.roll || diplomacy?.automatic}
                {#if diplomacy.roll}<DifferentialRoll result={diplomacy.roll} onroll={() => send({type:'admin-reroll-palace-dice'})} adminMode={adminMode && diplomacy.hadAlliance !== undefined} disabled={status !== 'Connected' || !!diplomacy.heroGiftsDrawn} onadjust={(index) => send({type:'admin-adjust-palace-die',index})} />{/if}
                <p>{diplomacy.success ? 'Success! Your alliance is established.' : 'The diplomacy attempt failed.'}</p>
                {#if state.game.encounter?.portPending}<button disabled={status !== 'Connected'} onclick={() => shipView = true}>Load alliance gifts</button>{:else}<button disabled={status !== 'Connected'} onclick={() => send({type:'finish-diplomacy'})}>{state.game.activePlayer === 'blue' && diplomacy.success && !diplomacy.hadAlliance && !diplomacy.heroGiftsDrawn ? 'Draw alliance gifts' : afterHostingLabel}</button>{/if}
              {:else if diplomacy?.beggedOff}
                <p>{heroNames[diplomacy.beggedOff]} played Begging Off. The alliance attempt is cancelled; you keep everything you spent and draw {diplomacy.rank} gifts.</p>
                {#if state.game.encounter?.portPending}<button disabled={status !== 'Connected'} onclick={() => shipView = true}>Load gifts</button>{:else}<button disabled={status !== 'Connected'} onclick={() => send({type:'finish-diplomacy'})}>{afterHostingLabel}</button>{/if}
              {:else}
                {@const benefits = [
                  ...((diplomacyPayment ? diplomacyTotal : stagedAllianceFame) >= 3 ? [{label:`Gifts (${diplomacyPayment ? diplomacyTotal : stagedAllianceFame} fame)`,value:Math.floor((diplomacyPayment ? diplomacyTotal : stagedAllianceFame) / 3)}] : []),
                  ...(state.game.season === 'autumn' ? [{label:'Seasonal bonus',value:1}] : []),
                  ...(diplomacy?.cautionBonus ? [{label:'A Caution to All',value:diplomacy.cautionBonus}] : []),
                  ...(diplomacy?.marriageBonus ? [{label:'Diplomatic Marriage',value:diplomacy.marriageBonus}] : []),
                  ...(state.game.activePlayer === 'blue' ? [{label:'Talthybius',value:1}] : []),
                  ...(hasExpert(state.game.players[state.game.activePlayer]?.cargo, 'Chief Herald') ? [{label:'Chief Herald',value:1}] : []),
                ]}
                <DifferentialRoll showRollButton={false} showPending modifiers={benefits} />
                {#each stagedAlliancePayments as payment (payment.card)}<button disabled={status !== 'Connected'} onclick={() => send({type:'undo-alliance-payment',path:payment.card})}>Remove {themeCardLabel(payment.card)} and return card</button>{/each}
                {#if diplomacyPayment}
                  <!-- Gifts dropped on the gameplay box gather here; each 3 fame adds +1 to the bonuses above. -->
                  <div class="diplomacy-gifts" aria-label="Gifts for diplomacy">
                    {#each paymentGifts as id (id)}{@const gift = paymentGift(cargo,id)}{#if gift}<button disabled={status !== 'Connected'} title={giftLabel(gift)} aria-label={`Return ${giftLabel(gift)} to ship`} data-gift-id={id} data-press-ignore onpointerdown={(event) => startPointerDrag(event,'gift',{id,src:giftImage(gift)})} onclick={() => paymentGiftClick(id)}><img src={giftImage(gift)} alt="" draggable="false"></button>{/if}{/each}
                    {#each allySelections as option (JSON.stringify([option.rootId,option.partId]))}<button disabled={status !== 'Connected'} title={`${giftLabel(option.gift)} from ${option.name}`} aria-label={`Return ${giftLabel(option.gift)} to ${option.name}`} onclick={() => allySelections=allySelections.filter(item=>item!==option)}><img src={giftImage(option.gift)} alt="" draggable="false"></button>{/each}
                    <span class="diplomacy-gift-total">{paymentGifts.length || allySelections.length ? `${diplomacyTotal} fame${diplomacyTotal > 0 && diplomacyTotal < 3 ? ' (3 needed)' : ''}` : 'Drag gifts here'}</span>
                  </div>
                {/if}
                <div class="diplomacy-actions">
                  <button class="spend-gifts progress-cue" disabled={status !== 'Connected' || (diplomacyTotal > 0 && diplomacyTotal < 3)} onclick={rollDiplomacy}>{diplomacyRollLabel}</button>
                </div>
              {/if}
            {:else if state.game.palaceChoice === 'sack'}
              {@const palace = palaceById(state.game.palaceId)}
              {@const sack = state.game.sack}
              <span class="panel-kicker">PALACE ARRIVAL</span><h2>Sack palace</h2>
              {#if palace}
                {@const target = sack?.target ?? (sack?.surprise ? palace.rank : palace.rank * 2)}
                <div class="interaction-scroll palace-scroll sack-preview" role="region" aria-label={`${palace.name} sack difficulty`} tabindex="0">
                  <div class="sack-city">
                    <img src={sack?.success ? '/assets/sackedcity.png' : '/assets/city.png'} alt={sack?.success ? 'Sacked city' : 'City'}>
                    <span class="sack-difficulty" aria-label={`Minimum roll to sack: ${target + 1}`}>{target + 1}</span>
                  </div>
                  <div class="sack-instructions">
                    <p>{heroNames[state.game.activePlayer] || 'The hero'} is sacking {palace.name}{sack?.surprise ? ' by surprise' : ''}. He must exceed {sack?.surprise ? 'the palace rank' : 'twice the palace rank'}.</p>
                  </div>
                </div>
              {/if}
              <p>Sea Peoples aboard add to your roll; on failure, take damage equal to the shortfall.</p>
              {#if sack?.switchingSides}<p>Switching Sides: {sack.switchingSides.dice.join(' + ')}; {sack.switchingSides.switched} defending Sea Peoples fight for you in this roll.</p>{/if}{#if sack?.desertion}<p>Desertion: {sack.desertion.dice.join(' + ')}; {sack.desertion.removed} {sack.desertion.target} Sea Peoples returned to the Gift Pool.</p>{/if}
              {@const sackCargo = state.game.players[state.game.activePlayer]?.cargo || []}
              {@const sackDefenders = sack?.surprise || !palace ? 0 : palaceGifts(palace).flatMap(giftComponents).filter(isPalaceSoldier).length}
              {@const sackSwitched = Math.min(sack?.switchingSides?.switched || 0, sackDefenders)}
              {@const sackSoldiers = sackCargo.filter(gift => gift.slot).flatMap(giftComponents).filter(isPalaceSoldier).length}
              {@const sackBonuses = [
                ...(sackSoldiers ? [{label:'Sea Peoples aboard',value:sackSoldiers}] : []),
                ...(state.game.season === 'winter' ? [{label:'Seasonal bonus',value:1}] : []),
                ...(hasExpert(sackCargo, 'Master Archer') ? [{label:'Master Archer',value:1}] : []),
                ...(sack?.ambush ? [{label:'Ambush',value:-1}] : []),
                ...(sackSwitched ? [{label:'Switching Sides',value:sackSwitched}] : []),
                ...(sackDefenders - sackSwitched ? [{label:'Defending Sea Peoples',value:-(sackDefenders - sackSwitched)}] : []),
              ]}
              <DifferentialRoll showPending modifiers={sackBonuses} result={sack?.roll} showRollButton={!!sack?.roll} disabled={status !== 'Connected' || sack?.loading} adminMode={adminMode && !sack?.giftsDrawn && (!sack?.roll || sack.success || Array.isArray(sack.damageIds))} onroll={() => send({type:sack?.roll ? 'admin-reroll-palace-dice' : 'roll-sack'})} onadjust={(index) => send({type:'admin-adjust-palace-die',index})} />
              {#if sack?.roll}
                <p>{sack.success ? 'Success! The palace is sacked.' : `The attempt failed. Take ${sack.damageIds?.length ?? 0} damage tokens onto your ship.`}</p>
                {#if sack.success && sack.giftsDrawn && !state.game.encounter?.portPending && palace}
                  {@const garrisonable = sackCargo.filter(gift => gift.kind !== 'damage' && giftComponents(gift).every(isPalaceSoldier))}
                  {@const garrison = palaceGifts(palace).filter(gift => sack.garrisonIds?.includes(gift.id))}
                  {#if garrisonable.length || garrison.length}
                    <div class="sack-garrison" role="group" aria-label="Leave Sea Peoples at the palace">
                      <p>Leave Sea Peoples to defend {palace.name}; click a token to move it.</p>
                      <div class="garrison-row"><span>Aboard</span>{#each garrisonable as gift (gift.id)}<button class="garrison-token" disabled={status !== 'Connected' || state.game.activePlayer !== selectedShip} title={`Leave ${giftLabel(gift)} at ${palace.name}`} onclick={() => send({type:'leave-sack-sea-peoples',id:gift.id})}><img src={giftImage(gift)} alt={giftLabel(gift)}></button>{:else}<em>None</em>{/each}</div>
                      <div class="garrison-row"><span>At palace</span>{#each garrison as gift (gift.id)}<button class="garrison-token" disabled={status !== 'Connected' || state.game.activePlayer !== selectedShip} title={`Take ${giftLabel(gift)} back aboard`} onclick={() => send({type:'reclaim-sack-sea-peoples',id:gift.id})}><img src={giftImage(gift)} alt={giftLabel(gift)}></button>{:else}<em>None</em>{/each}</div>
                    </div>
                  {/if}
                {/if}
                {#if sack.success}{#if !sack.giftsDrawn}<button class="progress-cue sack-choice" disabled={status !== 'Connected'} onclick={() => send({type:'draw-sack-gifts'})}>Draw {sack.rank * 3} gifts</button>{:else if state.game.encounter?.portPending}<button disabled={status !== 'Connected'} onclick={() => shipView=true}>Load sack gifts</button>{:else}<button disabled={status !== 'Connected'} onclick={() => send({type:'finish-sack'})}>{afterHostingLabel}</button>{/if}
                {:else}<button class="progress-cue sack-choice" disabled={status !== 'Connected'} onclick={() => sack.loading ? shipView = true : send({type:'load-sack-damage'})}>Load damage</button>{/if}
              {/if}
            {:else if !state.game.encounter}<p>Hospitality card unavailable.</p><button onclick={() => send({type:'choose-palace-action',choice:null})}>Choose another approach</button>{:else}
              {@const encounter = state.game.encounter}
              {#if encounter.name === 'Hostage' && encounter.hostageStage === 'choice'}<button disabled={status !== 'Connected' || waylaidAvailableCount < encounter.rank} onclick={() => send({type:'choose-hostage',choice:'gifts'})}>Return {encounter.rank} gifts</button><button disabled={status !== 'Connected'} onclick={() => send({type:'choose-hostage',choice:'damage'})}>Roll for ship damage</button>{:else if encounter.name === 'Hostage' && encounter.hostageStage === 'result'}<button disabled={status !== 'Connected'} onclick={() => send({type:'apply-hostage-damage'})}>Take {encounter.hostageRoll.total} damage</button>{:else if encounter.name === 'Hostage' && encounter.hostageStage === 'payment'}<p>Select gifts to return.</p>{:else if encounter.name === 'Warrior Poet' && encounter.needsValue}<button disabled={status !== 'Connected'} onclick={() => send({type:'roll-warrior-poet'})}>Roll 2d6</button>{:else if encounter.needsValue}<label class="gift-count"><span class="visually-hidden">Gift count for X</span><input type="number" min="0" max="200" step="1" bind:value={variableGifts}></label><button onclick={() => send({type:'resolve-hospitality',value:Number(variableGifts)})}>Draw gifts</button>{:else if encounter.drawPending}<button disabled={status !== 'Connected'} onclick={() => send({type:'draw-hospitality-gifts'})}>Continue to load gifts</button>{:else if encounter.portPending}{:else if state.game.encounter.name === "Kothar's Gift" && !state.game.encounter.kotharsGiftComplete}{@const candidates = (state.decks?.theme?.discard || []).filter(path => /-kothar\.webp$|-kinyras\.webp$/.test(path))}{#each [...new Set(candidates)] as path}<button disabled={status !== 'Connected'} onclick={() => send({type:'choose-kothars-gift',choice:path})}>Take {path.endsWith('-kothar.webp') ? 'Kothar' : 'Kinyras'}</button>{:else}<button disabled={status !== 'Connected'} onclick={() => send({type:'choose-kothars-gift',choice:'draw'})}>Draw a Theme Card</button>{/each}{:else if state.game.encounter.name === 'Useful Contact' && !state.game.encounter.usefulContactChoice}<button disabled={status !== 'Connected'} onclick={() => send({type:'choose-useful-contact',choice:'themes'})}>Draw two Theme Cards</button><button disabled={status !== 'Connected' || !state.game.helens?.some(token => !token.owner && token.palaceId)} onclick={() => send({type:'choose-useful-contact',choice:'helens'})}>Examine Helens at two Palaces</button>{:else}{#if state.game.encounter.name === 'Asaminthos' && !state.game.encounter.asaminthosComplete && state.game.players[state.game.activePlayer]?.themeHand?.some(path => /-divine-patroness\.webp$/.test(path))}<button disabled={status !== 'Connected'} onclick={() => send({type:'use-asaminthos'})}>Discard Divine Patroness to ally</button>{/if}{#if state.game.encounter.name === 'Supply Shortage' && !state.game.sackedPalaces?.[state.game.palaceId]?.length}<button disabled={status !== 'Connected'} onclick={() => send({type:'choose-palace-action',choice:'diplomacy'})}>Attempt alliance at reduced rank</button>{/if}<button onclick={() => send({type:'finish-hospitality'})}>{state.game.encounter.name === 'Ambush' ? 'Attempt sack palace' : afterHostingLabel}</button>{/if}
              {#if (encounter.drawPending || encounter.waylaidStage === 'result' || encounter.hostageStage === 'result') && hospitalityDiceRoll(encounter)}<DifferentialRoll result={hospitalityDiceRoll(encounter)} onroll={() => {}} showRollButton={false} baseLabel={['Waylaid','Hostage'].includes(encounter.name) ? 'Base differential' : 'Dice total'} />{:else}<div class="interaction-scroll card-view" role="region" aria-label="Hospitality card" tabindex="0"><div class="theme-preview-face"><img class="hospitality-card" src={encounter.path} alt={`${encounter.name} hospitality card`}>{#if isHospitalityPartial(encounter.path)}<span class="theme-unimplemented preview-status">Partially implemented</span>{/if}</div></div>{/if}{#if encounter.drawPending && !['Elite Merchant','Waylaid','Hostage'].includes(encounter.name)}{@render giftBreakdownTable(hospitalityGiftBreakdown(state.game, encounter))}{/if}
            {/if}
          {:else if state.game.phase === 'end'}
            <button class:player-action={!!endTurnPlayer} style:--player-button-color={endPhaseColor} disabled={status !== 'Connected'} onclick={() => send({type:'next-turn'})}>{endPhaseLabel}</button>
          {:else}<span class="panel-kicker">TWELVE TURNS COMPLETE</span><h2>Game complete</h2><p>See the final standings on the end screen.</p><button disabled={status !== 'Connected'} onclick={() => send({type:'restart-game'})}>Start a new game</button>{/if}
        </section>
      {/if}
      </div>
      {#if hoveredApproachSchedule && state.game?.phase === 'hospitality' && !state.game.palaceChoice && !state.game.encounter}
        <div class="approach-summary" class:hospitality-summary={hoveredApproachSchedule === 'hospitality'} class:diplomacy-summary={hoveredApproachSchedule === 'diplomacy'} class:sack-summary={hoveredApproachSchedule === 'sack-palace'}>
          <strong>{hoveredApproachSchedule === 'hospitality' ? 'Hospitality' : hoveredApproachSchedule === 'diplomacy' ? 'Diplomacy' : 'Sack palace'}</strong>
          <div>{hoveredApproachSchedule === 'hospitality' ? (state.game.palacePreviouslyVisited ?? state.game.players?.[state.game.activePlayer]?.visitedPalaces?.includes(state.game.palaceId)) ? 'You cannot have hospitality at a palace you have already visited.' : 'Draw the top card of the Hospitality Deck. Each card contains its own instructions. Some involve unwelcome events, but most allow the Hero to take Gifts from the Gift Pool, along with other possible benefits (including a variety of Experts that may be equipped to a Hero’s Ship).' : hoveredApproachSchedule === 'diplomacy' ? 'Diplomacy allows the Hero to establish a depot at that Palace’s harbor for the trade and storage of commodities. Roll [2d6] and exceed Palace Rank x 2. Add 1 for every three points of luxury gifts spent. Alliance theme cards allow expenditure of other types.' : 'Attack the palace to win gifts. Defenders make success harder, and failure damages your ship.'}</div>
        </div>
      {/if}
      </div>
      <!-- Shared game interaction actions: shown over the tabletop in both play and flow previews. -->
      <div class="gameplay-actions" inert={!!soloViewOverride} use:dismissDetailsOnAction class:voyage-actions={state.game?.phase === 'voyage' && state.game.voyageStage !== 'inter-voyage'} style:--action-color="var(--interaction-color)" style:--action-ink="var(--interaction-ink)" role="group" aria-label="Gameplay actions">
        {#if mustDiscardThemes}
          <button class="progress-cue" disabled={status !== 'Connected' || discardSelections.length !== themeHand.length - 7} onclick={() => { send({type:'discard-excess-themes',cards:discardSelections}); }}>Discard {themeHand.length - 7} {themeHand.length - 7 === 1 ? 'card' : 'cards'}</button>
        {:else if delayPreview}
          <button class="progress-cue" onclick={() => delayPreview=false}>Done</button>
        {:else if sequencePreview}
          <button class="shimmer-action" onclick={() => sequencePreview=false}>Close</button>
          <button class="pass-card" onclick={openSettings}>Game settings</button>
          <button class="pass-card" onclick={hideSequenceCard}>Hide for this game</button>
        {:else if state.game?.trialMeeting?.stage === 'lineage'}
          {#if state.game.trialMeeting.players.includes(selectedShip) && !state.game.trialMeeting.lineageDone?.includes(selectedShip)}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'trial-finish-spoils'})}>Take no gift</button>{:else}<button disabled>Waiting for players</button>{/if}
        {:else if state.game?.trialMeeting?.stage === 'spoils'}
          {#if state.game.trialMeeting.winner === selectedShip}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'trial-finish-spoils'})}>Continue voyage</button>{:else}<button disabled>Waiting for {heroNames[state.game.trialMeeting.winner]}</button>{/if}
        {:else if state.game?.trialMeeting?.simple}
          {@const meeting = state.game.trialMeeting}
          {@const simple = meeting.simple}
          {#if !meeting.players.includes(selectedShip)}<button disabled>Trial combat in progress</button>
          {:else if simple.result}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'trial-continue'})}>Continue voyage</button>
          {:else if diceCard}
            {#if diceMagnitude}<button class="dice-modifier" aria-pressed={diceDelta > 0} onclick={() => diceDelta=diceMagnitude}>Add {diceMagnitude}</button><button class="dice-modifier" aria-pressed={diceDelta < 0} onclick={() => diceDelta=-diceMagnitude}>Subtract {diceMagnitude}</button>{/if}
            <button class="theme-cancel progress-cue" onclick={() => diceCard=null}>Cancel</button>
          {:else}
            {#each diceResponseCards as card (card)}<button class="progress-cue" style={themeButtonStyle(card)} disabled={status !== 'Connected'} onclick={() => startDiceCard(card)}>Play {themeCardLabel(card)}</button>{/each}
            {#if simple.passed.includes(selectedShip)}<button disabled>Waiting for {heroNames[meeting.players.find(color => color !== selectedShip)]}</button>{:else}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'trial-done'})}>Confirm dice</button>{/if}
          {/if}
        {:else if state.game?.trialMeeting}
          {@const meeting = state.game.trialMeeting}
          {#if meeting.stage === 'choice' && meeting.players.includes(selectedShip) && !meeting.declined.includes(selectedShip)}
            <button class="progress-cue player-action" style:--player-button-color={trialColor(meeting.players.find(color => color !== selectedShip))} disabled={status !== 'Connected'} onclick={() => send({type:'trial-meeting-choice',choice:'yes'})}>Initiate trial combat</button>
            <button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'trial-meeting-choice',choice:'no'})}>Do not challenge</button>
          {:else if meeting.stage === 'challenge' && meeting.challenger !== selectedShip && meeting.players.includes(selectedShip)}
            <!-- Declining gives the challenger one fame token if this hero has one left. -->
            {#if state.game.players[selectedShip]?.themeHand?.some(path => /-hidden\.webp$/.test(path))}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'trial-challenge-response',choice:'hidden'})}>Play Hidden</button>{/if}
            <button class="progress-cue player-action" style:--player-button-color={trialColor(meeting.challenger)} disabled={status !== 'Connected'} onclick={() => send({type:'trial-challenge-response',choice:'accept'})}>Accept trial combat</button>
            <button disabled={status !== 'Connected'} onclick={() => send({type:'trial-challenge-response',choice:'decline'})}>{fameTokens(state.game, selectedShip).length ? 'Decline and give 1 token' : 'Decline'}</button>
          {:else}<button disabled>Waiting for players</button>{/if}
        {:else if state.game?.phase === 'helen-year' && !state.game?.helenLook}
          {#if state.lobby && !soloView}{#each playerOrder.filter(color => color !== selectedShip && !state.game.helenYearReady?.includes(color)) as color (color)}<button class="player-action" style:--player-button-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`} disabled>Waiting for {heroNames[color]} to continue</button>{/each}{/if}
          {#if !state.game.helenYearReady?.includes(selectedShip)}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'finish-helen-year'})}>Continue</button>{/if}
        {:else if state.game?.phase === 'paris' && state.game?.startingMasterShipwork}
          {#if !watchingParis}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'play-starting-master-shipwork'})}>Play card</button>{:else}<button disabled>Waiting for Paris</button>{/if}
        {:else if state.game?.zeusResponse && !zeusPreview}
          {#if state.game.zeusResponse.acknowledgment}{#if zeusResponsePending}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'continue-zeus-cancellation'})}>Continue</button>{:else}<button disabled>Waiting for player</button>{/if}{:else if zeusResponsePending}{#if state.game.players[selectedShip]?.themeHand?.some(path => path.endsWith('-will-of-zeus.webp'))}<button class="progress-cue zeus-cancel" disabled={status !== 'Connected'} onclick={() => send({type:'cancel-with-zeus'})}>Cancel with Will of Zeus</button>{/if}{#if pirateResponse}<button disabled={status !== 'Connected'} onclick={() => send({type:'cancel-with-pirate-ally'})}>Cancel with Pirate Ally</button>{/if}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'pass-zeus-response'})}>Pass</button>{:else}<button disabled>Waiting for players</button>{/if}
        {:else if state.game?.diceResponse && !diceCard && !themePreview}
          {#if diceResponsePending}
            {#each diceResponseCards as card (card)}<button class="progress-cue" class:voyage-theme-play={voyageThemeWindow} style={themeButtonStyle(card)} disabled={status !== 'Connected' || !diceScheduleAvailable(state.game)} onclick={() => startDiceCard(card)}>Play {themeCardLabel(card)}</button>{/each}
            <button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'pass-dice-response'})}>Pass dice response</button>
          {:else}<button disabled>Waiting for dice responses</button>{/if}
        {:else if state.game?.insideInformation && !zeusPreview}
          {#if state.game.insideInformation.actor === selectedShip}<button class="progress-cue" disabled={status !== 'Connected' || insideSelection?.kind !== 'theme'} onclick={() => { send({type:'take-inside-information',index:insideSelection.index}); insideSelection=null; handsView=false; }}>Take card</button>{:else}<button disabled>Waiting for player</button>{/if}
        {:else if insideCard && !zeusPreview}
          <button class="theme-cancel progress-cue" disabled={insideTargetPending} onclick={() => { insideCard=null; handsView=false; }}>Cancel</button>
        {:else if state.game?.stormResponse?.playedCard && !zeusPreview}
          {#if state.game.stormResponse.playedCard.player === selectedShip}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => { themePreview=null; send({type:'continue-storm-card'}); }}>Continue</button>{:else}<button disabled>Waiting for player</button>{/if}
        {:else if state.game?.stormResponse && !zeusPreview && !themePreview}
        {#if stormResponsePending}
          {#each themeHand.filter(card => card.endsWith('-storm-reverses.webp')).slice(0,1) as card}
            <button class="progress-cue" style={themeButtonStyle(card)} disabled={status !== 'Connected'} onclick={() => send({type:'play-theme',path:card})}>Play Storm Reverses</button>
          {/each}
          {#each themeHand.filter(card => card.endsWith('-divine-patroness.webp') && !state.game.doldrums).slice(0,1) as card}
            <button class="progress-cue" style={themeButtonStyle(card)} disabled={status !== 'Connected'} onclick={() => { themePreview=card; }}>Play Divine Patroness</button>
          {/each}
          <button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'pass-storm-response'})}>Continue</button>
        {:else}
          <button disabled>Waiting for players</button>
        {/if}
      {:else if state.game?.beggingResponse && !zeusPreview}
        {#if beggingResponsePending}
          {#each themeHand.filter(card => card.endsWith('-begging-off.webp')) as card}
            <button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'play-theme',path:card})}>Play Begging Off</button>
          {/each}
          <button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'pass-begging-response'})}>Continue</button>
        {:else}
          <button disabled>Waiting for players</button>
        {/if}
      {:else if state.game?.soloStormResponse && !manOverboardCard && !themePreview && !zeusPreview}
        {#if themeHand.some(card => card.endsWith('-man-overboard.webp'))}{#each soloStormTargets.filter(color => color !== selectedShip) as color}<button class="progress-cue voyage-theme-play" style={themeButtonStyle(themeHand.find(card => card.endsWith('-man-overboard.webp')))} disabled={status !== 'Connected' || !manOverboardTargets(state.game).includes(color)} onclick={() => playSoloManOverboard(color)}>Play Man Overboard{soloStormTargets.length > 1 ? ` on ${heroNames[color]}` : ''}</button>{/each}{/if}
        <button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'pass-solo-storm-response'})}>Continue</button>
      {:else if manOverboardCard && !zeusPreview}
        {#if !manOverboardTarget}
          <button disabled={status !== 'Connected' || !manOverboardTargets(state.game).includes(manOverboardSelected)} onclick={() => manOverboardTarget=manOverboardSelected}>Choose hero</button>
        {:else if (state.game?.players?.[manOverboardTarget]?.cargo || []).some(gift=>gift.kind==='expert')}
          {#each state.game.players[manOverboardTarget].cargo.filter(gift=>gift.kind==='expert') as expert (expert.id)}
            <button disabled={status !== 'Connected'} onclick={() => { send({type:'play-man-overboard',path:manOverboardCard,target:manOverboardTarget,color:manOverboardActor,id:expert.id}); manOverboardCard=null; manOverboardTarget=null; }}>{giftLabel(expert)}</button>
          {/each}
        {:else}
          <button disabled={status !== 'Connected'} onclick={() => { send({type:'play-man-overboard',path:manOverboardCard,target:manOverboardTarget,color:manOverboardActor}); manOverboardCard=null; manOverboardTarget=null; }}>Draw storm token</button>
        {/if}
        <button class="theme-cancel progress-cue" onclick={() => { manOverboardCard=null; manOverboardTarget=null; manOverboardSelected=null; }}>Cancel</button>
      {:else if diceCard && !zeusPreview}
          {#if diceMagnitude}<button class="dice-modifier" aria-pressed={diceDelta > 0} onclick={() => diceDelta=diceMagnitude}>Add {diceMagnitude}</button><button class="dice-modifier" aria-pressed={diceDelta < 0} onclick={() => diceDelta=-diceMagnitude}>Subtract {diceMagnitude}</button>{/if}
          <button class="theme-cancel progress-cue" onclick={() => diceCard=null}>Cancel</button>
        {:else if expertPreview && !zeusPreview}
          <button onclick={() => expertPreview=null}>Done</button>
        {:else if desertionCard && !zeusPreview}
          <button disabled={status !== 'Connected'} onclick={() => { send({type:'play-desertion',path:desertionCard,target:'attacker'}); desertionCard=null; }}>Attacker</button>
          <button disabled={status !== 'Connected'} onclick={() => { send({type:'play-desertion',path:desertionCard,target:'defender'}); desertionCard=null; }}>Defender</button>
          <button onclick={() => desertionCard=null}>Cancel</button>
        {:else if raidCard && !zeusPreview}
          <button disabled={status !== 'Connected' || !raidSelections.length || !planSeaPeoplesRaid(state,selectedShip,raidSelections)} onclick={() => { send({type:'play-sea-peoples-raid',path:raidCard,selections:raidSelections.map(({rootId,partId})=>({rootId,partId}))}); raidCard=null; raidSelections=[]; }}>Load Sea Peoples</button>
          <button onclick={() => { raidCard=null; raidSelections=[]; }}>Cancel</button>
        {:else if untimelyCard && !zeusPreview}
          <button disabled={status !== 'Connected' || !untimelyGift} onclick={() => { send({type:'play-untimely-loss',path:untimelyCard,target:untimelySelection.ship,id:untimelySelection.id}); untimelyCard=null; untimelySelection=null; shipView=false; }}>Confirm</button>
          <button onclick={() => { untimelyCard=null; untimelySelection=null; }}>Cancel</button>
        {:else if teukrosCard && !zeusPreview}
          <button disabled={status !== 'Connected' || !teukrosSelection} onclick={() => { send({type:'play-news-from-teukros',path:teukrosCard,source:teukrosSelection.source,id:teukrosSelection.rootId,tokenId:teukrosSelection.partId}); teukrosCard=null; teukrosSelection=null; }}>Examine Helens</button>
          <button onclick={() => { teukrosCard=null; teukrosSelection=null; }}>Cancel</button>
        {:else if birdOmenCard}
          <button disabled={status !== 'Connected'} onclick={() => { send({type:'play-bird-omen',path:birdOmenCard,cards:birdOmenSelections}); birdOmenCard=null; birdOmenSelections=[]; }}>Discard {birdOmenSelections.length} and draw {birdOmenSelections.length + 1}</button>
          <button onclick={() => { birdOmenCard=null; birdOmenSelections=[]; }}>Cancel</button>
        {:else if hermesCard && !zeusPreview}
          <button disabled={status !== 'Connected'} onclick={() => { send({type:'play-hermes',path:hermesCard,moves:Object.entries(hermesMoves).map(([id,palaceId])=>({id,palaceId}))}); hermesCard=null; hermesMoves={}; }}>Finish rearranging</button>
          <button onclick={() => { hermesCard=null; hermesMoves={}; }}>Cancel</button>
        {:else if themePreview}
          {#if piratePreview}<button disabled={status !== 'Connected' || !pirateResponse} onclick={() => { send({type:'cancel-with-pirate-ally',path:themePreview}); themePreview=null; }}>Cancel Intercept</button>{:else if zeusPreview}<button class="progress-cue zeus-cancel" style={themeButtonStyle(themePreview)} disabled={status !== 'Connected'} onclick={() => playTheme(themePreview,'theme')}>Play Theme</button>
          {:else if stormPatronessPreview}<div class="action-pair storm-movement-choices">{#each [1,2,3] as distance}<button class="progress-cue" style={themeButtonStyle(themePreview)} disabled={status !== 'Connected'} onclick={() => { send({type:'play-divine-patroness',path:themePreview,value:distance}); themePreview=null; }}>Move {distance}</button>{/each}</div>
          {:else if stormReversesPreview}<button class="progress-cue" style={themeButtonStyle(themePreview)} disabled={status !== 'Connected'} onclick={() => { send({type:'play-theme',path:themePreview}); themePreview=null; }}>Play Storm Reverses</button>
          {:else if mustDiscardThemes}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => { send({type:'discard-excess-theme',index:themeHand.indexOf(themePreview)}); themePreview=null; }}>Discard card</button>{:else}
          {#if choosingInterceptHero || choosingLeviathanHero}{:else if patronessChoice && themePreview?.endsWith('-divine-patroness.webp')}{#each [1,2,3] as distance}<button class="progress-cue" style={themeButtonStyle(themePreview)} onclick={() => { send({type:'play-divine-patroness',path:themePreview,value:distance}); patronessChoice=false; themePreview=null; }}>Move {distance}</button>{/each}{:else}
          {#each themeSchedules[themePreview]?.length > 1 ? themeSchedules[themePreview] : [null] as schedule}
            <button class="progress-cue" class:voyage-theme-play={voyageThemeWindow} style={themeButtonStyle(themePreview)} disabled={(schedule !== 'dice' && /-will-of-zeus\.webp$/.test(themePreview)) || (themePreview.endsWith('-intercept.webp') && (!['voyage','trade'].includes(schedule) || !interceptTargets(state,selectedShip).length)) || (!isThemePlayable(themePreview) || (themePreview.endsWith('-leviathan.webp') && !(status === 'Connected' && leviathanAvailable(state,selectedShip)))) || !themeScheduleAvailable(themePreview, state.game, themeSchedules) || (themePreview.endsWith('-master-shipwork.webp') && state.game?.themeSchedule === 'repair' && (!repairPalace || !!state.game.players[selectedShip]?.masterShipwork)) || !canPlayMarriage(themePreview) || !canPlayHiddenCard(themePreview) || !canPlaySeaGodCard(themePreview) || (schedule !== 'dice' && !canPlayOracleDraw(themePreview)) || status !== 'Connected' || (schedule !== 'dice' && !!state.lobby && state.game?.activePlayer !== selectedShip && !themePreview.endsWith('-man-overboard.webp')) || (schedule === 'dice' ? !diceScheduleAvailable(state.game) : schedule && schedule !== state.game?.themeSchedule)} onclick={() => playTheme(themePreview, schedule || state.game?.themeSchedule)}>{schedule ? `Play ${scheduleLabel(schedule)}` : 'Play card'}</button>
          {/each}{/if}{/if}
          <button class="theme-cancel progress-cue" onclick={() => { themePreview=null; diceCard=null; patronessChoice=false; leviathanChoice=false; interceptChoice=false; }}>Cancel</button>
        {:else if seaRepair}
          {#if seaRepairOwn && seaRepair.remaining === 0}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'finish-sea-repair'})}>Continue</button>{:else if seaRepairOwn && !shipView}<button onclick={() => { previewShip=selectedShip; shipView=true; }}>View ship</button>{:else if !seaRepairOwn}<button disabled>Waiting for player</button>{/if}
        {:else if asyncFinish}
          <button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'finish-voyage'})}>Finish voyage</button>
        {:else if arrivalPending || seaArrivalPending}
          {@const arrivalPlayer = state.game.players[selectedShip]}
          {@const count = Math.min((arrivalPlayer.voyageSeas?.length || 0) + (selectedShip === 'red' ? 1 : 0) + (seaArrivalPending ? 1 : 0), (state.themeDrawCount ?? state.decks?.theme?.draw?.length ?? 0) + (state.decks?.theme?.discard?.length || 0))}
          <button class="progress-cue" style:--destination-color="var(--phase-arrival)" disabled={status !== 'Connected'} onclick={() => send({type:'draw-arrival-themes'})}>Draw {count} theme {count === 1 ? 'card' : 'cards'}</button>
        {:else if state.game?.interceptPlunder?.palaceId}
          <button class="progress-cue" disabled={status !== 'Connected' || state.game.interceptPlunder.player !== selectedShip} onclick={() => send({type:'finish-intercept-plunder',giftIds:interceptSelection})}>Confirm gifts for {palaceById(state.game.interceptPlunder.palaceId)?.name}</button>
        {:else if state.game?.phase === 'voyage' && state.game.voyageStage === 'inter-voyage' && !state.game.stormEncounter && !state.game.stormGroup}
          {#if !state.lobby || soloView || state.game.activePlayer === selectedShip}
            {#if interVoyageCards.length}<div class="pre-voyage-card-actions" role="group" aria-label="Playable voyage cards">{#each interVoyageCards as card (card)}<button class="progress-cue voyage-theme-play" style={themeButtonStyle(card)} disabled={status !== 'Connected' || !!pendingTheme} onclick={() => { if (/-intercept\.webp$|-leviathan\.webp$|-divine-patroness\.webp$/.test(card)) themePreview=card; playTheme(card,'voyage'); }}>Play {themeCardLabel(card)}</button>{/each}</div>{/if}
            <button class="progress-cue" disabled={status !== 'Connected' || !!pendingTheme} onclick={() => send({type:'finish-inter-voyage'})}>{state.game.preVoyage ? 'Continue to voyage' : 'Continue to next week'}</button>
            {#if interVoyageCards.length === 1}<button class="progress-cue" disabled={status !== 'Connected' || !!pendingTheme} onclick={() => send({type:'skip-inter-voyage'})}>Continue to end of voyage</button>{/if}
          {/if}
          {#each (state.game.interVoyageQueue || []).filter(color => color !== selectedShip) as color (color)}<button class="player-action" style:--player-button-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`} disabled>Waiting for {heroNames[color]}</button>{/each}
        {:else if state.lobby && !soloView && state.game?.stormGroup?.stage === 'preparing' && (!state.game.stormGroup.players[selectedShip] || ['waiting','dropped','wrecked'].includes(state.game.stormGroup.players[selectedShip].stage))}
          {#each state.game.stormGroup.order.filter(color => !['waiting','dropped','wrecked'].includes(state.game.stormGroup.players[color].stage)) as color (color)}<button class="player-action" style:--player-button-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`} disabled>Waiting for {heroNames[color]}</button>{/each}
        {:else if waitingForVoyagers.length && !mustDiscardThemes}
          {#each waitingForVoyagers as color (color)}<button class="player-action" style:--player-button-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`} disabled>Waiting for {heroNames[color]}</button>{/each}
        {:else if state.game?.stormEncounter && state.lobby && !soloView && state.game.activePlayer !== selectedShip && !arrivalPending && !seaArrivalPending && !mustDiscardThemes}
          <button class="player-action" style:--player-button-color={`var(--${heroColors[state.game.activePlayer]}-action, var(--${heroColors[state.game.activePlayer]}-dark))`} disabled>Waiting for {heroNames[state.game.activePlayer]}</button>
        {:else if ['caution','escape'].includes(state.game?.helenLook?.source) && canLookHelen}
          <button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'finish-helen-look'})}>{helenContinueLabel}</button>
        {:else if state.game?.helenLook?.source === 'caution'}
          {#each state.game.helenLook.pendingPlayers || [state.game.helenLook.player] as color (color)}<button class="player-action" style:--player-button-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`} disabled>Waiting for {heroNames[color]}</button>{/each}
        {:else if state.game?.helenLook?.source === 'escape'}
          <button disabled>Waiting for {heroNames[state.game.helenLook.player]}</button>
        {:else if arrivalPending}
          {@const arrivalPlayer = state.game.players[selectedShip]}
          {@const count = Math.min((arrivalPlayer.voyageSeas?.length || 0) + (selectedShip === 'red' ? 1 : 0), (state.themeDrawCount ?? state.decks?.theme?.draw?.length ?? 0) + (state.decks?.theme?.discard?.length || 0))}
          <button class="progress-cue" style:--destination-color="var(--phase-arrival)" disabled={status !== 'Connected'} onclick={() => send({type:'draw-arrival-themes'})}>Draw {count} theme {count === 1 ? 'card' : 'cards'}</button>
        {:else if seaArrivalPending}
          {@const arrivalPlayer = state.game.players[selectedShip]}
          {@const count = Math.min((arrivalPlayer.voyageSeas?.length || 0) + (selectedShip === 'red' ? 1 : 0) + 1, (state.themeDrawCount ?? state.decks?.theme?.draw?.length ?? 0) + (state.decks?.theme?.discard?.length || 0))}
          <button class="progress-cue" style:--destination-color="var(--phase-arrival)" disabled={status !== 'Connected'} onclick={() => send({type:'draw-arrival-themes'})}>Draw {count} theme {count === 1 ? 'card' : 'cards'}</button>
        {:else if mustDiscardThemes}
          <button class="progress-cue" disabled={status !== 'Connected' || discardSelections.length !== themeHand.length - 7} onclick={() => { send({type:'discard-excess-themes',cards:discardSelections}); }}>Discard {themeHand.length - 7} {themeHand.length - 7 === 1 ? 'card' : 'cards'}</button>
        {:else if waitingForArrivals}
          <button disabled>Waiting for arrivals</button>
        {:else if watchingHospitality || watchingRepair}
          <button class="player-action" style:--player-button-color={`var(--${heroColors[state.game.activePlayer]}-action, var(--${heroColors[state.game.activePlayer]}-dark))`} disabled>Waiting for {heroNames[state.game.activePlayer]}</button>
        {:else if state.game?.phase === 'upkeep' && !upkeepManaging && !upkeepAnswering && !upkeepOffering && !state.game.stormEncounter && !state.game.stormGroup && !state.game.interceptPlunder}
          {#each upkeepWaitingFor as color (color)}<button class="player-action" style:--player-button-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`} disabled>Waiting for {heroNames[color]}</button>{:else}<button disabled>Waiting for the allied player</button>{/each}
        {:else if simultaneousVoyage && !state.game.stormEncounter && state.game.voyageCommitted?.[selectedShip]}
          {#each playerOrder.filter(color => !state.game.players[color]?.voyageDone && !sittingOut(state.game,color) && !state.game.voyageCommitted?.[color]) as color (color)}
            <button class="player-action" style:--player-button-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`} disabled>Waiting for {heroNames[color]}</button>
          {/each}
        {:else if viewedLocation}
          <button class="progress-cue" onclick={() => viewedLocation=null}>Done</button>
        {:else if viewedPalace}
          <button class="progress-cue" onclick={() => viewedPalace=null}>Done</button>
        {:else if heroSelection}
          {#if !heroPicking}<button disabled>Waiting for {state.lobby.seats[heroPicker]?.name || 'a player'}</button>{/if}
        {:else if !state.game?.stormEncounter && state.lobby && !soloView && state.game?.voyageStage === 'resolve' && state.game.voyageResolution?.indexOf(selectedShip) > 0}
          <button disabled>Waiting for: {heroNames[state.game.voyageResolution[state.game.voyageResolution.indexOf(selectedShip) - 1]]}</button>
        {:else if watchingParis}
          <button class="player-action" style:--player-button-color="var(--paris-action)" disabled>Waiting for Paris</button>
        {:else if state.game?.phase === 'welcome' && state.lobby && !state.lobby.host && !soloView}
          <button disabled>Waiting for host</button>
        {:else if state.game && (!(state.lobby && state.game.activePlayer !== selectedShip) || (state.game.phase === 'welcome' && state.lobby?.host) || upkeepManaging || upkeepAnswering || upkeepOffering || canSelectVoyage) && !(simultaneousVoyage && state.game.voyageCommitted?.[selectedShip])}
          {#if state.game.phase === 'welcome'}
            <button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'begin-game'})}>Begin voyage</button>
          {:else if state.game.phase === 'handoff'}
            <button class="progress-cue player-action" style:--player-button-color={`var(--${heroColors[state.game.handoff.player]}-action, var(--${heroColors[state.game.handoff.player]}-dark))`} disabled={status !== 'Connected'} onclick={() => send({type:'accept-handoff'})}>Pass to {heroNames[state.game.handoff.player]}</button>
          {:else if finishingVoyage}
            <button class="progress-cue" disabled={status !== 'Connected' || mustDiscardThemes} onclick={() => send({type:'finish-voyage'})}>Finish voyage</button>
          {:else if !state.game.stormEncounter && !state.game.interceptPlunder && !state.game.encounter?.portPending && !state.game.sack?.loading && state.game.phase !== 'paris' && cargoLoading && cargo.some(gift => gift.kind === 'damage' && !gift.slot)}
            <button class="auto-load-gifts progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'transfer-cargo',direction:'take'})}>Load damage (a)</button>
          {:else if eliteMerchantActive}
            {#if !shipView}<button onclick={() => { previewShip=selectedShip; shipView=true; }}>View ship</button>{/if}
            <button disabled={status !== 'Connected' || !merchantOffers.length || !paymentGifts.length || paymentTotal < merchantOfferValue} onclick={() => { send({type:'exchange-elite-merchant',cards:merchantOffers,giftIds:paymentGifts}); merchantOffers=[]; paymentGifts=[]; }}>Exchange selected gifts</button>
            <button disabled={status !== 'Connected'} onclick={() => { send({type:'finish-elite-merchant'}); merchantOffers=[]; paymentGifts=[]; }}>Return remaining gifts</button>
          {:else if repairPending}
            {#if !shipView}<button onclick={() => { previewShip=selectedShip; shipView=true; }}>View ship</button>{/if}
          {:else if repairComplete}
            {#if repairDamageCount > 0 && state.game.turn < 12 && (state.game.players[selectedShip]?.nextVoyageDelays || 0) < (state.game.players[selectedShip]?.nextVoyageTwoCards ? 1 : 3)}<button class="progress-cue continue-repair" disabled={status !== 'Connected'} onpointerenter={showDelayCard} onpointerleave={() => delayCardAt=null} onfocus={showDelayCard} onblur={() => delayCardAt=null} onclick={() => { delayCardAt=null; send({type:'draw-repair-delay'}); }}>Draw a Delay card, repair 1 damage</button>{#if delayCardAt}<img class="delay-hover-card" src="/cards/voyage/delay.webp" alt="Delay card" style:left={`${delayCardAt.left}px`} style:bottom={`${delayCardAt.bottom}px`} style:width={`${delayCardAt.width}px`}>{/if}{/if}
            <button class="progress-cue" class:continue-helen={afterRepairLabel === 'Continue to Helen'} class:player-action={!!endTurnPlayer && afterRepairLabel === endPhaseLabel} style:--player-button-color={endPhaseColor} disabled={status !== 'Connected'} onclick={() => send({type:'next-turn'})}>{afterRepairLabel}</button>
          {:else if hostagePayment}
            {#if !shipView}<button onclick={() => shipView=true}>View ship</button>{/if}
            <button class="progress-cue" disabled={status !== 'Connected' || waylaidSelectedCount !== state.game.encounter.rank} onclick={() => { send({type:'pay-hostage',giftIds:paymentGifts}); paymentGifts=[]; shipView=false; }}>Return gifts</button><button onclick={() => { send({type:'choose-hostage',choice:'cancel'}); paymentGifts=[]; }}>Cancel</button>
          {:else if dedicationPayment}
            {#if !shipView}<button onclick={() => shipView = true}>View ship</button>{/if}
            <button disabled={status !== 'Connected' || !validDedication(cargo,paymentGifts)} onclick={() => { send({type:'dedicate-gift',giftIds:paymentGifts}); cancelGiftPayment(); }}>Return gift</button>
          {:else if soldierPayment}
            {#if !shipView}<button onclick={() => shipView = true}>View ship</button>{/if}
            <button class="progress-cue" disabled={status !== 'Connected' || soldierTotal === 0} onclick={() => { send({type:'roll-sack',giftIds:paymentGifts}); cancelGiftPayment(); }}>Spend Sea Peoples and roll</button>
            <button onclick={cancelGiftPayment}>Cancel</button>
          {:else if diplomacyPayment}
            {#if !shipView}<button onclick={() => shipView = true}>View ship</button>{/if}
            <button class="progress-cue spend-gifts" disabled={status !== 'Connected' || (diplomacyTotal > 0 && diplomacyTotal < 3)} onclick={rollDiplomacy}>{diplomacyRollLabel}</button>
          {:else if showStagingControls && (sackShipwreck || state.game.stormEncounter?.stage === 'shipwreck' && state.game.stormEncounter?.source !== 'intercept')}
            <button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'finish-shipwreck'})}>{state.game?.stormEncounter?.source === 'intercept' ? `Go to ${state.game.stormEncounter.modifier?.label}` : 'Go to shipwreck'}</button>
          {:else if showStagingControls}
            {#if shipView && ['cargo','shipwreck'].includes(state.game.stormEncounter?.stage)}<button onclick={() => { selectedDeck=null; selectedPhase=null; shipView=false; }}>View board</button>{/if}
            <div class="action-pair" role="group" aria-label="Cargo controls">
              <button class="unload-gifts progress-cue" title="Unload cargo into staging" disabled={status !== 'Connected' || !cargo.some(gift => gift.slot && !isRats(gift))} onclick={() => { selectedDeck=null; selectedPhase=null; send({type:'transfer-cargo',direction:'dump'}); }}>Unload all (u)</button>
              <button class="auto-load-gifts progress-cue" title={['cargo','shipwreck'].includes(state.game.stormEncounter?.stage) ? 'Load damage first, moving random heavy gifts to staging if needed' : 'Load all gifts onto ship'} disabled={status !== 'Connected' || !cargo.some(gift => !gift.slot && (cargo.some(other => other.slot && canStackGifts(gift,other)) || shipSlots.some(slot => canPlaceCargo(cargo,gift,slot.id)) || (['cargo','shipwreck'].includes(state.game.stormEncounter?.stage) && gift.kind === 'damage' && (cargo.some(other => other.slot && other.kind !== 'damage' && canPlaceCargo(cargo.filter(item => item !== other),gift,other.slot)) || state.game.stormEncounter?.source === 'intercept' && state.game.stormEncounter?.stage === 'shipwreck'))))} onclick={() => { selectedDeck=null; selectedPhase=null; send({type:'transfer-cargo',direction:'take'}); }}>Load all (a)</button>
            </div>
            {#if !shipView && !(state.game?.phase === 'hospitality' && state.game?.palaceChoice === 'hospitality' && state.game?.encounter?.portPending)}<button onclick={() => shipView = true}>View ship</button>{/if}
            {#if state.game.stormEncounter?.stage === 'cargo'}<button class="progress-cue" disabled={status !== 'Connected' || (!wrecksShip(state.game, cargo, selectedShip) && (cargo.some(gift => gift.kind === 'damage' && !gift.slot && !stormSweptDamageIds(state.game,cargo,selectedShip).includes(gift.id)) || unstowedRats(cargo)))} onclick={() => send({type:'finish-storm-cargo'})}>{wrecksShip(state.game, cargo, selectedShip) ? 'Confirm shipwreck' : state.game.stormEncounter.source === 'intercept' ? 'Continue' : state.game.stormEncounter.source ? 'Finish loading damage' : `Sweep ${Math.max(0,(state.game.stormEncounter.tokens?.filter(token => token === 'swept').length || 0) - (state.game.stormEncounter.sweptIds?.length || 0)) + stormSweptDamageIds(state.game,cargo,selectedShip).length} seas`}</button>
            {:else if state.game.stormEncounter?.stage === 'shipwreck'}<button class="progress-cue" disabled={status !== 'Connected' || state.game.stormEncounter.source === 'intercept' && cargo.some(gift => gift.kind === 'damage' && !gift.slot)} onclick={() => send({type:'finish-shipwreck'})}>{state.game?.stormEncounter?.source === 'intercept' ? `Go to ${state.game.stormEncounter.modifier?.label}` : 'Go to shipwreck'}</button>
            {:else if state.game.interceptPlunder}<button class="progress-cue" disabled={status !== 'Connected' || unstowedRats(cargo) || cargo.some(gift => gift.kind === 'damage' && !gift.slot)} onclick={() => send({type:'finish-intercept-plunder'})}>Keep loaded gifts</button>
            {:else if state.game.sack?.loading}<button class="progress-cue" style:--destination-color={afterHostingColor} style:--destination-ink={afterHostingInk} disabled={status !== 'Connected' || (cargo.some(gift => gift.kind === 'damage' && !gift.slot) || unstowedRats(cargo))} onclick={() => send({type:'finish-sack'})}>{afterHostingLabel}</button>
            {:else if state.game.phase === 'paris'}<button class="progress-cue" disabled={status !== 'Connected' || !!state.game.startingMasterShipwork || unstowedRats(cargo) || cargo.some(gift => gift.kind === 'damage' && !gift.slot)} onclick={() => send({type:'finish-starting-cargo'})}>Continue</button>
            {:else if state.game.encounter?.portPending}
              {#if hospitalityStaging}<button class="progress-cue hospitality-choice" aria-pressed={hospitalityCardView} onclick={() => hospitalityCardView = !hospitalityCardView}>{hospitalityCardView ? 'Back to gifts' : 'View hospitality card'}</button>{/if}
              {#if state.game.encounter.market && !state.game.encounter.market.complete}<button class="progress-cue" disabled={status !== 'Connected' || cargo.some(gift => gift.kind === 'damage' && !gift.slot) || marketCount(cargo) < (state.game.encounter.market.initialCount ?? state.game.encounter.market.giftIds.length)} onclick={() => send({type:'depart-port'})}>Finish market</button>
              {:else}{#if state.game.palaceChoice === 'hospitality' && state.game.encounter.name === 'Supply Shortage' && !state.game.sackedPalaces?.[state.game.palaceId]?.length && !state.game.alliances?.[state.game.palaceId]?.length}<button class="diplomacy-choice" disabled={status !== 'Connected' || cargo.some(gift => gift.kind === 'damage' && !gift.slot) || unstowedRats(cargo)} onclick={() => send({type:'choose-palace-action',choice:'diplomacy'})}>Attempt alliance at reduced rank</button>{/if}<button class="progress-cue" class:continue-oracle={loadingContinuesToOracle} class:continue-repair={loadingContinuesToRepair} style:--destination-color={state.game.palaceChoice === 'sack' && !state.game.sack?.giftsDrawn ? 'var(--phase-sack)' : undefined} disabled={status !== 'Connected' || (cargo.some(gift => gift.kind === 'damage' && !gift.slot) || unstowedRats(cargo))} onclick={() => send({type:'finish-loading-gifts'})}>{state.game.palaceChoice === 'sack' && !state.game.sack?.giftsDrawn ? 'Continue to sack' : loadingContinuesToOracle ? 'Continue to oracle' : loadingContinuesToRepair ? 'Continue to repair' : 'Finish loading gifts'}</button>{/if}{/if}
          {:else if hiddenCard}<button onclick={() => hiddenCard=null}>Cancel</button>
          {:else if interceptTarget}<button onclick={() => { interceptTarget=null; interceptCard=null; }}>Cancel interception</button>
        {:else if state.game.helenLook}
            <button class="progress-cue" class:continue-oracle={helenContinueLabel === 'Continue to oracle'} class:continue-repair={helenContinueLabel === 'Continue to repair'} class:continue-helen={helenContinueLabel === 'Continue to Helen'} class:player-action={!!endTurnPlayer && helenContinueLabel === endPhaseLabel} style:--player-button-color={endPhaseColor} disabled={status !== 'Connected' || (!optionalHelenLook && (!state.game.helenLook.tokenId || !lookReveal))} onclick={() => send({type:'finish-helen-look'})}>{helenContinueLabel}</button>
          {:else if state.game.stormEncounter}
            {@const storm = state.game.stormEncounter}
            {#if seaGodCard}<button class="progress-cue voyage-theme-play" style={themeButtonStyle(seaGodCard)} disabled={status !== 'Connected' || !!pendingTheme} onclick={() => playTheme(seaGodCard,'storm-resolution')}>Play Sea God</button>{/if}
            {#if storm.stage === 'waiting' || storm.stage === 'dropped' || storm.stage === 'wrecked'}
              {#if state.game.stormGroup?.stage === 'sweeping'}<button disabled>Storm sweeping</button>{:else}{#each (state.game.stormGroup?.order || []).filter(color => !['waiting','dropped','wrecked'].includes(state.game.stormGroup.players[color].stage)) as color}<button class="player-action" style:--player-button-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`} disabled>Waiting for {heroNames[color]}</button>{/each}{/if}
            {:else if ['sea-god','sweep-choice'].includes(storm.stage)}<button disabled>Choose a palace on the board</button>
            {:else if !storm.roll && storm.stage === 'roll'}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'roll-storm'})}>Roll 2d6</button>{/if}
            {#if storm.roll && storm.stage === 'result'}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'advance-storm'})}>Draw damage</button>
            {:else if storm.roll && storm.stage === 'shipwreck'}<button class="progress-cue" disabled={status !== 'Connected' || storm.source === 'intercept' && cargo.some(gift => gift.kind === 'damage' && !gift.slot)} onclick={() => send({type:'finish-shipwreck'})}>{state.game?.stormEncounter?.source === 'intercept' ? `Go to ${state.game.stormEncounter.modifier?.label}` : 'Go to shipwreck'}</button>
            {:else if storm.roll && storm.stage === 'ready'}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'finish-storm'})}>{storm.source === 'intercept' ? 'Continue' : `Sweep ${storm.tokens?.filter(token => token === 'swept').length || 0} seas`}</button>
            {:else if ['sweeping','sweep-drop'].includes(storm.stage)}<button disabled>Storm sweeping</button>
            {:else if storm.stage === 'arrival'}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'finish-storm-arrival'})}>Continue</button>{/if}
          {:else if mustDiscardThemes}
            <button class="progress-cue" disabled={status !== 'Connected' || discardSelections.length !== themeHand.length - 7} onclick={() => { send({type:'discard-excess-themes',cards:discardSelections}); }}>Discard {themeHand.length - 7} {themeHand.length - 7 === 1 ? 'card' : 'cards'}</button>
          {:else if state.game.phase === 'hospitality' && state.game.encounterStep === 'arrival'}
            {@const player = state.game.players[state.game.activePlayer]}
            {@const count = Math.min((player.voyageSeas?.length || 0) + (selectedShip === 'red' ? 1 : 0), (state.themeDrawCount ?? state.decks?.theme?.draw?.length ?? 0) + (state.decks?.theme?.discard?.length || 0))}
            <button class="progress-cue" style:--destination-color="var(--phase-arrival)" disabled={status !== 'Connected'} onclick={() => send({type:'draw-arrival-themes'})}>Draw {count} theme {count === 1 ? 'card' : 'cards'}</button>
          {:else if state.game.phase === 'upkeep'}
            {#if upkeepAnswering}
            <div class="action-pair" role="group" aria-label="Answer trade offer"><button disabled={status !== 'Connected'} onclick={() => send({type:'answer-upkeep-trade',choice:'decline'})}>Decline</button><button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'answer-upkeep-trade',choice:'accept'})}>Accept trade</button></div>
            {:else if upkeepOffering}
            <button disabled={status !== 'Connected'} onclick={() => send({type:'cancel-upkeep-trade'})}>Withdraw offer</button>
            <button class="player-action" style:--player-button-color={`var(--${heroColors[upkeepOffer.to]}-action, var(--${heroColors[upkeepOffer.to]}-dark))`} disabled>Waiting for {heroNames[upkeepOffer.to]}</button>
            {:else if upkeepTradeStage && upkeepManaging}
            {#if tradeView?.mine}<button class="shimmer-action store-all-gifts" disabled={status !== 'Connected' || !canStoreAllPalaceGifts(palaceBoardGifts(state,tradeView.mine),tradeView.mine.rank)} onclick={() => send({type:'move-all-upkeep-gifts',palaceId:tradeView.mine.id,choice:'stored'})}>Store all at {tradeView.mine.name} (a)</button>{/if}
            {#if tradeView?.partner && !tradeView.ownPartner}<button disabled={status !== 'Connected' || !(tradeView.give.length || tradeView.take.length)} onclick={proposeTrade}>Propose trade to {heroNames[tradeView.partnerOwner]}</button>{/if}
            <button class="progress-cue" style:--destination-color={lastTrader ? 'var(--phase-voyage)' : undefined} style:--destination-ink="var(--season-ink)" disabled={status !== 'Connected'} onclick={() => { tradeSelection={}; send({type:'finish-upkeep'}); }}>{lastTrader ? 'Continue to voyage' : 'Done trading'}</button>
            {:else if upkeepManaging}
            {#if upkeepTrading && !shipView}<button onclick={() => { previewShip=selectedShip; shipView=true; }}>View ship</button>{/if}
            {#if upkeepPalace}<button class="shimmer-action store-all-gifts" disabled={status !== 'Connected' || !canStoreAllPalaceGifts(upkeepGifts,upkeepPalace.rank)} onclick={() => send({type:'move-all-upkeep-gifts',palaceId:upkeepPalace.id,choice:'stored'})}>Store all (a)</button>{/if}
            <button class="progress-cue" style:--destination-ink="var(--season-ink)" disabled={status !== 'Connected'} onclick={() => send({type:'finish-upkeep'})}>{upkeepLastPalace ? 'Done generating' : 'Next palace'}</button>
            {:else}<button disabled>Waiting for {heroNames[upkeepController(state.game)] || 'the allied player'}</button>{/if}
          {:else if state.game.phase === 'voyage'}
            {#if voyageSelecting}
              <button class="progress-cue queue-voyage" style:--voyage-week-color={`var(--phase-voyage-${state.game.voyagePlay || 1})`} style:--voyage-week-ink={state.game.voyagePlay >= 3 ? '#fff7e9' : 'var(--season-ink)'} disabled={status !== 'Connected' || !state.voyageInPlay?.[selectedShip] || voyagePreview !== state.voyageInPlay?.[selectedShip]} onclick={commitSelectedVoyage}>Queue selected card</button>
            {:else}
              {#if hasExpert(state.game.players[selectedShip]?.cargo, 'Master Navigator')}<div class="voyage-rotation" role="group" aria-label="Rotate voyage card">{#each [-90, 0, 90] as rotation}<button class="progress-cue" aria-pressed={(state.game.players[selectedShip]?.voyageRotation || 0) === rotation} disabled={!state.voyages?.[selectedShip] || status !== 'Connected' || !!stormChoice} onclick={() => send({type:'rotate-voyage',rotation})}>{rotation}°</button>{/each}</div>{/if}
              {#if !parkedAtPalace && voyageHasStorm}<button class="progress-cue" disabled={status !== 'Connected' || !needsStormChoice} onclick={moveStormNow}>Move storm now</button>{/if}
              {#if !voyageSkipBlocked(state, selectedShip)}<button class="pass-card progress-cue" class:burn-card={voyageShipAtPalace} data-default-action={voyageShipAtPalace ? '' : undefined} disabled={!state.voyages?.[selectedShip] || status !== 'Connected'} onclick={() => send({type:'discard-voyage'})}>{voyageShipAtPalace ? (voyageHasStorm ? 'Burn card and move storm' : 'Burn selected voyage card') : 'Skip this voyage card'}</button>{/if}
            {/if}
          {:else if state.game.phase === 'hospitality' && state.game.encounterStep === 'helen'}
            {#if state.game.helenOptions?.canSwap}<button class="progress-cue" disabled={status !== 'Connected' || !!pendingHelenSwap} onclick={() => send({type:'swap-helens'})}>Swap Helens</button>{/if}
            {#if state.game.helenMode === 'compare' && !state.game.helenRedeemed && (palacePhantom || shipPhantom)}{@const phantom = palacePhantom || shipPhantom}<button class="redeem-phantom progress-cue" aria-label={palacePhantom ? 'Redeem palace phantom' : 'Redeem ship phantom'} disabled={status !== 'Connected'} onclick={() => send({type:'redeem-phantom',tokenId:phantom.id})}>Redeem phantom</button>{/if}
            <button class="progress-cue" class:player-action={!!endTurnPlayer} style:--player-button-color={endPhaseColor} disabled={status !== 'Connected'} onclick={() => send({type:'finish-helen-and-continue'})}>{endPhaseLabel}</button>
          {:else if state.game.phase === 'hospitality' && state.game.encounterStep === 'oracle'}
            {#if !shipView}<button onclick={() => { previewShip=selectedShip; shipView=true; }}>View ship</button>{/if}
            {#if !state.disableHelens && hasExpert(cargo,'Fugitive Diviner') && state.game.players[selectedShip]?.fugitiveDivinerTurn !== state.game.turn}<button class="progress-cue oracle-helen" disabled={status !== 'Connected' || !state.game.helens.some(token => !token.owner && token.palaceId)} onclick={() => send({type:'use-fugitive-diviner'})}>Use Fugitive Diviner</button>{/if}
            <button class="progress-cue oracle-theme" disabled={status !== 'Connected' || !!state.game.oracleChoice || themePaymentTotal < ORACLE_COST || !((state.themeDrawCount ?? state.decks?.theme?.draw?.length ?? 0) || state.decks?.theme?.discard?.length)} onclick={() => send({type:'choose-oracle',choice:'theme',giftIds:paymentGifts})}>Buy a theme card</button>
            {#if !state.disableHelens}<button class="progress-cue oracle-helen" disabled={status !== 'Connected' || !!state.game.oracleChoice || paymentTotal < ORACLE_COST || !state.game.helens.some(token => !token.owner && token.palaceId)} onclick={() => send({type:'choose-oracle',choice:'look',giftIds:paymentGifts})}>Look at a Helen</button>{/if}
            <button class="progress-cue" class:continue-repair={encounterNeedsRepair} class:continue-helen={encounterExitLabel === 'Continue to Helen'} class:player-action={!!endTurnPlayer && encounterExitLabel === endPhaseLabel} style:--player-button-color={endPhaseColor} disabled={status !== 'Connected'} onclick={() => send({type:'finish-encounter'})}>{encounterExitLabel}</button>
          {:else if state.game.phase === 'hospitality'}
            {#if !state.game.palaceChoice && !state.game.encounter}
              <button class="progress-cue hospitality-choice" onpointerenter={() => showApproach('hospitality', 'pointer')} onpointerleave={() => leaveApproach('hospitality', 'pointer')} onfocus={() => showApproach('hospitality', 'focus')} onblur={() => leaveApproach('hospitality', 'focus')} disabled={status !== 'Connected' || !!state.game.alliances?.[state.game.palaceId]?.length || (state.game.palacePreviouslyVisited ?? state.game.players?.[state.game.activePlayer]?.visitedPalaces?.includes(state.game.palaceId))} title={state.game.alliances?.[state.game.palaceId]?.length ? 'Hospitality is unavailable at an allied palace' : (state.game.palacePreviouslyVisited ?? state.game.players?.[state.game.activePlayer]?.visitedPalaces?.includes(state.game.palaceId)) ? 'You cannot have hospitality at a palace you have already visited.' : undefined} onclick={() => { clearApproach(); send({type:'choose-palace-action',choice:'hospitality'}); }}>Hospitality</button>
              <button class="progress-cue diplomacy-choice" onpointerenter={() => showApproach('diplomacy', 'pointer')} onpointerleave={() => leaveApproach('diplomacy', 'pointer')} onfocus={() => showApproach('diplomacy', 'focus')} onblur={() => leaveApproach('diplomacy', 'focus')} disabled={status !== 'Connected' || !!state.game.sackedPalaces?.[state.game.palaceId]?.length || !!state.game.alliances?.[state.game.palaceId]?.length} title={state.game.alliances?.[state.game.palaceId]?.length ? 'Diplomacy is unavailable at an allied palace' : undefined} onclick={() => { clearApproach(); send({type:'choose-palace-action',choice:'diplomacy'}); }}>Diplomacy</button>
              <button class="progress-cue sack-choice" onpointerenter={() => showApproach('sack-palace', 'pointer')} onpointerleave={() => leaveApproach('sack-palace', 'pointer')} onfocus={() => showApproach('sack-palace', 'focus')} onblur={() => leaveApproach('sack-palace', 'focus')} disabled={status !== 'Connected' || !!state.game.sackedPalaces?.[state.game.palaceId]?.length} onclick={() => { clearApproach(); send({type:'choose-palace-action',choice:'sack'}); }}>Sack palace</button>
              {#if state.game.alliances?.[state.game.palaceId]?.length}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'choose-palace-action',choice:'stay-outside'})}>Stay outside</button>{/if}
            {:else if state.game.palaceChoice === 'diplomacy'}
              {#if state.game.diplomacy?.roll || state.game.diplomacy?.automatic}{#if state.game.encounter?.portPending}<button disabled={status !== 'Connected'} onclick={() => shipView = true}>Load alliance gifts</button>{:else}<button class="progress-cue" style:--destination-color={state.game.activePlayer === 'blue' && state.game.diplomacy.success && !state.game.diplomacy.hadAlliance && !state.game.diplomacy.heroGiftsDrawn ? undefined : afterHostingColor} style:--destination-ink={afterHostingInk} disabled={status !== 'Connected'} onclick={() => send({type:'finish-diplomacy'})}>{state.game.activePlayer === 'blue' && state.game.diplomacy.success && !state.game.diplomacy.hadAlliance && !state.game.diplomacy.heroGiftsDrawn ? 'Draw alliance gifts' : afterHostingLabel}</button>{/if}
              {:else if state.game.diplomacy?.beggedOff}{#if state.game.encounter?.portPending}<button disabled={status !== 'Connected'} onclick={() => shipView = true}>Load gifts</button>{:else}<button class="progress-cue" style:--destination-color={state.game.activePlayer === 'blue' && state.game.diplomacy.success && !state.game.diplomacy.hadAlliance && !state.game.diplomacy.heroGiftsDrawn ? undefined : afterHostingColor} style:--destination-ink={afterHostingInk} disabled={status !== 'Connected'} onclick={() => send({type:'finish-diplomacy'})}>{afterHostingLabel}</button>{/if}
              {:else}<button class="spend-gifts progress-cue" disabled={status !== 'Connected'} onclick={beginDiplomacyPayment}>Spend gifts and roll</button><button class="progress-cue roll-without" disabled={status !== 'Connected' || (stagedAllianceFame > 0 && stagedAllianceFame < 3)} onclick={() => send({type:'roll-diplomacy',giftIds:[]})}>{stagedAllianceFame ? `Roll with ${stagedAllianceFame} staged fame` : 'Roll without gifts'}</button>{/if}
            {:else if state.game.palaceChoice === 'sack'}
              {#if state.game.sack?.roll}{#if state.game.sack.success}{#if !state.game.sack.giftsDrawn}<button class="progress-cue sack-choice" disabled={status !== 'Connected'} onclick={() => send({type:'draw-sack-gifts'})}>Draw {state.game.sack.rank * 3} gifts</button>{:else if state.game.encounter?.portPending}<button disabled={status !== 'Connected'} onclick={() => shipView=true}>Load sack gifts</button>{:else}<button class="progress-cue" style:--destination-color={afterHostingColor} style:--destination-ink={afterHostingInk} disabled={status !== 'Connected'} onclick={() => send({type:'finish-sack'})}>{afterHostingLabel}</button>{/if}{:else}<button class="progress-cue sack-choice" disabled={status !== 'Connected'} onclick={() => state.game.sack.loading ? shipView = true : send({type:'load-sack-damage'})}>Load damage</button>{/if}
              {:else if state.game.encounter?.portPending}<button disabled={status !== 'Connected'} onclick={() => shipView=true}>Load hospitality gifts</button>{:else}<button class="progress-cue sack-choice" disabled={status !== 'Connected'} onclick={() => send({type:'roll-sack',giftIds:[]})}>Roll 2d6</button>{/if}
            {:else if !state.game.encounter}<button onclick={() => send({type:'choose-palace-action',choice:null})}>Choose another approach</button>
            {:else if state.game.encounter.name === 'Hostage' && state.game.encounter.hostageStage === 'choice'}<button class="progress-cue voyage-theme-play" disabled={status !== 'Connected' || waylaidAvailableCount < state.game.encounter.rank} onclick={() => send({type:'choose-hostage',choice:'gifts'})}>Return {state.game.encounter.rank} gifts</button><button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'choose-hostage',choice:'damage'})}>Roll for ship damage</button>
            {:else if state.game.encounter.name === 'Hostage' && state.game.encounter.hostageStage === 'result'}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'apply-hostage-damage'})}>Take {state.game.encounter.hostageRoll.total} damage</button>
            {:else if state.game.encounter.name === 'Waylaid' && state.game.encounter.portPending}
            {:else if state.game.encounter.name === 'Waylaid' && state.game.encounter.waylaidStage === 'roll'}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'roll-waylaid'})}>Roll 2d6</button>
            {:else if state.game.encounter.name === 'Waylaid' && state.game.encounter.waylaidStage === 'result'}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'apply-waylaid-damage'})}>{state.game.encounter.waylaidRoll.total ? `Take ${state.game.encounter.waylaidRoll.total} damage and draw a Theme Card` : 'Draw a Theme Card'}</button>
            {:else if state.game.encounter.name === 'Warrior Poet' && state.game.encounter.needsValue}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'roll-warrior-poet'})}>Roll 2d6</button>
            {:else if state.game.encounter.needsValue}<label class="gift-count"><span class="visually-hidden">Gift count for X</span><input type="number" min="0" max="200" step="1" bind:value={variableGifts}></label><button class="progress-cue" onclick={() => send({type:'resolve-hospitality',value:Number(variableGifts)})}>Draw gifts</button>
            {:else if state.game.encounter.drawPending}<button class="progress-cue" disabled={status !== 'Connected'} onclick={() => send({type:'draw-hospitality-gifts'})}>Draw gifts</button>
            {:else if state.game.encounter.portPending}
            {:else if state.game.encounter.name === "Kothar's Gift" && !state.game.encounter.kotharsGiftComplete}{@const candidates = (state.decks?.theme?.discard || []).filter(path => /-kothar\.webp$|-kinyras\.webp$/.test(path))}{#each [...new Set(candidates)] as path}<button disabled={status !== 'Connected'} onclick={() => send({type:'choose-kothars-gift',choice:path})}>Take {path.endsWith('-kothar.webp') ? 'Kothar' : 'Kinyras'}</button>{:else}<button disabled={status !== 'Connected'} onclick={() => send({type:'choose-kothars-gift',choice:'draw'})}>Draw a Theme Card</button>{/each}{:else if state.game.encounter.name === 'Useful Contact' && !state.game.encounter.usefulContactChoice}<button disabled={status !== 'Connected'} onclick={() => send({type:'choose-useful-contact',choice:'themes'})}>Draw two Theme Cards</button><button disabled={status !== 'Connected' || !state.game.helens?.some(token => !token.owner && token.palaceId)} onclick={() => send({type:'choose-useful-contact',choice:'helens'})}>Examine Helens at two Palaces</button>{:else}{#if state.game.encounter.name === 'Asaminthos' && !state.game.encounter.asaminthosComplete && state.game.players[state.game.activePlayer]?.themeHand?.some(path => /-divine-patroness\.webp$/.test(path))}<button disabled={status !== 'Connected'} onclick={() => send({type:'use-asaminthos'})}>Discard Divine Patroness to ally</button>{/if}{#if state.game.encounter.name === 'Supply Shortage' && !state.game.sackedPalaces?.[state.game.palaceId]?.length}<button class="progress-cue" style:--destination-color="var(--phase-diplomacy)" disabled={status !== 'Connected'} onclick={() => send({type:'choose-palace-action',choice:'diplomacy'})}>Attempt alliance at reduced rank</button>{/if}<button class="progress-cue" style:--destination-color={state.game.encounter.name === 'Ambush' ? 'var(--phase-sack)' : afterHostingColor} style:--destination-ink={state.game.encounter.name === 'Ambush' ? '#fff3e1' : afterHostingInk} onclick={() => send({type:'finish-hospitality'})}>{state.game.encounter.name === 'Ambush' ? 'Attempt sack palace' : afterHostingLabel}</button>{/if}
          {:else if state.game.phase === 'end'}<button class="progress-cue" class:player-action={!!endTurnPlayer} style:--player-button-color={endPhaseColor} disabled={status !== 'Connected'} onclick={() => send({type:'next-turn'})}>{endPhaseLabel}</button>
          {:else}<button disabled={status !== 'Connected'} onclick={() => send({type:'restart-game'})}>Start a new game</button>{/if}
        {/if}
        {#if nightAttackCard && !themePreview}<button class="progress-cue sack-choice" data-no-default-action disabled={status !== 'Connected' || !!pendingTheme} onclick={() => playTheme(nightAttackCard,'hospitality')}>Play Night Attack</button>{/if}
        {#if raidCard}<button onclick={() => alliesView=true} disabled={alliesView}>View neighboring allies</button>
        {:else if teukrosCard && !zeusPreview}<button onclick={() => { alliesView=!alliesView; previewShip=selectedShip; shipView=true; }}>{alliesView ? 'View ship' : 'View neighboring allies'}</button>
        {:else if canOpenAllies && !alliesView}<button onclick={() => alliesView=true}>Open neighboring allies</button>
        {:else if alliesView}<button class="shimmer-action" onclick={() => alliesView=false}>Close neighboring allies</button>{/if}
      </div>
    </aside>
    {#if dragPreview?.active && ['gift','helen','teukros','raid','ally-payment'].includes(dragPreview.type)}<div class="drag-preview gift-preview" style:left={`${dragPreview.x-dragPreview.offsetX}px`} style:top={`${dragPreview.y-dragPreview.offsetY}px`} style:width={`${dragPreview.width}px`}><img src={dragPreview.src} alt="" draggable="false"></div>{/if}
    <section class="play-area" aria-label="Game board">
      {@render settingsPanel()}

      {#if selectedPhase}
        {@render phaseDetails()}
      {:else if selectedDeck}
        <DeckDetails {currentSeason} {detailShipWidth} {detailDeckWidth} {statusBarHeight} bind:selectedDeck {deckCount} {deckTotal} {deckCards} {cardName} {showDeckHover} {hideDeckHover} />
      {:else if heroSelection}
        <HeroGrid selection={heroSelection} seats={state.lobby.seats} picking={heroPicking} connected={status === 'Connected'} onpick={(hero) => { heroHover = ''; send({type:'pick-hero',hero}); }} bind:hover={heroHover} bind:pointedHero />
      {:else if alliesView && canOpenAllies}
        <NeighboringAlliesView room={state} color={selectedShip} allowPayment={!!teukrosCard || !!raidCard || allyPaymentOptions.length > 0} paymentOptions={!teukrosCard && !raidCard && allyPaymentOptions.length ? allyPaymentOptions : null} paymentLabel={!teukrosCard && !raidCard && allyPaymentOptions.length ? 'Eligible gifts' : 'Sea Peoples'} selectedPayments={raidCard ? raidSelections : !teukrosCard ? allySelections : []} onclose={() => { alliesView=false; if (teukrosCard || raidCard) { previewShip=selectedShip; shipView=true; } }} onstart={teukrosCard || raidCard || allyPaymentOptions.length ? (event,option) => startPointerDrag(event,raidCard ? 'raid' : teukrosCard ? 'teukros' : 'ally-payment',{option,src:giftImage(option.gift)}) : null} onmove={updatePointerDrag} onend={finishPointerDrag} oncancel={(event)=>finishPointerDrag(event,true)} onchoose={(option)=>{ if (!consumeDragClick()) { if (raidCard) selectRaidToken(option); else if (teukrosCard) teukrosSelection=option; else selectAllyPayment(option); } }} />
      {:else if shipView}
        {@render shipDetails()}
      {/if}
      {#if boardInitialized || (!shipView && !(alliesView && canOpenAllies))}
        <div class="map-panel" hidden={!!selectedPhase || !!selectedDeck || !!heroSelection || shipView || (alliesView && canOpenAllies)}>
          {@render boardView()}
          <!-- Keep the map expansion control available for a future release. -->
          <button hidden class="map-expand" aria-label={mapExpanded ? 'Restore map layout' : 'Expand map'} title={mapExpanded ? 'Restore map layout' : 'Expand map'} aria-pressed={mapExpanded} onclick={() => mapExpanded = !mapExpanded}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              {#if mapExpanded}<path d="M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6" />
              {:else}<path d="M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6" />{/if}
            </svg>
          </button>
        </div>
      {/if}
        {@render gameDecks()}
      <div class="cards-and-ship">
      <CardTray>
          {#each ['voyage','theme'] as kind}
            <div class="card-hand" class:empty-theme-hand={kind === 'theme' && !sequenceShown && !trayThemeHand.length && !(state.game?.players?.[selectedShip]?.pirateAllies || []).length} class:selecting-bird={kind === 'theme' && !!birdOmenCard} data-hand-kind={kind} aria-label={`${kind} cards`}>
              {#if kind === 'voyage'}{#each Array((state.game?.players?.[selectedShip]?.nextVoyageDelays || 0) + (!state.gameConfiguration?.simpleVoyage && state.game?.phase === 'voyage' && !state.game?.players?.[selectedShip]?.voyageDone ? state.game?.players?.[selectedShip]?.voyageDelays || 0 : 0)) as _}<div class="hand-card delay-card"><button class="card-face" aria-label="Preview delay card" aria-pressed={delayPreview} onclick={() => { delayPreview=true; themePreview=null; expertPreview=null; viewedPalace=null; viewedLocation=null; }}><img src="/cards/voyage/delay.webp" alt="" draggable="false"></button></div>{/each}{/if}
              {#each (kind === 'theme' ? trayThemeHand : visibleVoyageHand) as card, index (card)}
                <div class="hand-card" class:theme-card={kind === 'theme'} role="group" aria-label={`${kind} card ${index + 1}`} data-card-index={index} data-card-path={card} class:card-dealing={cardFlights.some(flight => flight.kind === kind && flight.card === card)} class:drag-source={dragPreview?.active && dragPreview.type === 'card' && dragPreview.kind === kind && dragPreview.card === card} class:playable={kind === 'theme' && (hoveredApproachSchedule && state.game?.phase === 'hospitality' && !state.game?.palaceChoice && !state.game?.encounter && state.game?.encounterStep !== 'oracle' && state.game?.encounterStep !== 'helen' ? themeSchedules[card]?.includes(hoveredApproachSchedule) : (highlightedForPlayer(card) || (isThemePlayable(card) && (!card.endsWith('-intercept.webp') || interceptTargets(state,selectedShip).length) && (!card.endsWith('-leviathan.webp') || (status === 'Connected' && leviathanAvailable(state,selectedShip))) && canPlayMarriage(card) && canPlayOracleDraw(card) && canPlaySeaGodCard(card) && themeScheduleAvailable(card,state.game,themeSchedules) && (!state.lobby || state.game.activePlayer === selectedShip))))} class:active-card={(kind === 'voyage' && state.voyageInPlay?.[selectedShip] === card) || (kind === 'theme' && birdOmenSelections.includes(card))} style:--shift={cardShift(kind,index)} animate:flip={{duration:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320, easing:quintOut}} >
                  <button class="card-face" disabled={kind === 'voyage' && (state.game?.voyageStage === 'inter-voyage' || state.game?.voyageStage === 'resolve' || (simultaneousVoyage ? !canSelectVoyage : !!state.lobby && state.game?.activePlayer !== selectedShip))} aria-pressed={kind === 'theme' ? (birdOmenCard ? birdOmenSelections.includes(card) : themePreview === card) : voyagePreview === card} data-press-ignore onpointerdown={(event) => { if (!birdOmenCard && !mustDiscardThemes) startPointerDrag(event,'card',{kind,index,to:index,card,src:card}); }} onpointermove={updatePointerDrag} onpointerup={finishPointerDrag} onpointercancel={(event) => finishPointerDrag(event,true)} onclick={() => { delayPreview=false; if (!consumeDragClick()) kind === 'theme' ? (mustDiscardThemes ? (discardSelections.length < themeHand.length - 7 && (discardSelections=[...discardSelections,card])) : birdOmenCard ? (card !== birdOmenCard && (birdOmenSelections=[...birdOmenSelections,card])) : (expertPreview=null, viewedPalace=null, viewedLocation=null, themePreview=card)) : (viewedPalace=null, themePreview=null, voyagePreview=card, send({type:'play-voyage',path:card}));  }} onkeydown={(event) => { if (kind === 'theme' && !birdOmenCard && !mustDiscardThemes && event.shiftKey && ['ArrowLeft','ArrowRight'].includes(event.key)) { event.preventDefault(); const to=index+(event.key === 'ArrowLeft' ? -1 : 1); if (to >= 0 && to < (kind === 'theme' ? themeHand : voyageHand).length) send({type:'reorder-hand',kind,from:index,to}); } }} aria-label={`${kind === 'theme' ? (mustDiscardThemes || birdOmenCard ? 'Select theme for discard' : 'Preview theme') : 'Select voyage'} card ${card.split('/').at(-1).replace(/^\d+-/,'').replace('.webp','').replaceAll('-',' ')}`}><img class:wind-rotated={kind === 'voyage' && state.game?.shiftingWind} src={cardImage(card)} alt="" draggable="false">{#if kind === 'voyage' && state.game?.players?.[selectedShip]?.masterShipwork}{@render priorityZeroBadge(state.game?.shiftingWind ? 180 : 0)}{/if}</button>
                  {#if kind === 'theme' && !isThemeImplemented(card)}<span class="theme-unimplemented">{isThemePlayable(card) ? 'Partially implemented' : 'Not implemented'}</span>{/if}
                </div>
              {/each}
              <!-- Simple voyages hide upcoming cards; each back shows the week it will sail. -->
              {#if kind === 'voyage' && state.gameConfiguration?.simpleVoyage && state.game?.season}{#each Array(Math.max(0, (voyageHand.length || state.game.players?.[selectedShip]?.voyageHandCount || 0) - visibleVoyageHand.length)) as _, index}{@const week = Math.min(4, (state.game.voyagePlay || 1) + (visibleVoyageHand.length ? 1 : 0) + index)}<div class="hand-card face-down-voyage" aria-label={`Face-down voyage card for week ${week}`}><img src={`/tray/voyage/back-${state.game.season}.webp`} alt="" draggable="false"><span class="voyage-week-badge" style:--voyage-week-color={`var(--phase-voyage-${week})`} style:--voyage-week-ink={week >= 3 || (week === 2 && state.game.season === 'summer') ? '#fff7e9' : 'var(--season-ink)'}>Week {week}</span></div>{/each}{/if}
              {#if kind === 'theme' && !sequenceShown && !trayThemeHand.length && !(state.game?.players?.[selectedShip]?.pirateAllies || []).length}<span class="empty-card-tray">Card Tray</span>{/if}
              {#if kind === 'theme'}{#each state.game?.players?.[selectedShip]?.pirateAllies || [] as card}<div class="hand-card theme-card" class:playable={pirateResponse}><button class="card-face" aria-label="Preview Pirate Ally" onclick={() => { themePreview=card; expertPreview=null; }}><img src={card} alt="Pirate Ally hospitality card"></button>{#if isHospitalityPartial(card)}<span class="theme-unimplemented">Partially implemented</span>{/if}</div>{/each}{/if}
            </div>
          {/each}
          <!-- The Sequence of Play reminder stays to the right of every card until the player hides it. -->
          {#if sequenceShown}<div class="card-hand sequence-hand" aria-label="Reference card"><div class="hand-card sequence-card"><button class="card-face" aria-label="Show the Sequence of Play card" aria-pressed={sequencePreview} onclick={() => { themePreview=null; expertPreview=null; viewedPalace=null; viewedLocation=null; delayPreview=false; sequencePreview=true; }}><img src="/tray/sequence-of-play.webp" alt="" draggable="false"></button></div></div>{/if}
      </CardTray>
      <div class="tray-ship" bind:offsetWidth={detailShipWidth}>
        {#if shipView}
          <div class="board-preview"><div class="board-preview-content" inert>{@render boardView(true)}</div>{#if !watchingParis}<button class="board-preview-button" aria-label="Show game board" onclick={() => { settingsDialog?.close(); selectedDeck=null; selectedPhase=null; shipView = false; }}></button>{/if}</div>
        {:else}
          {@render smallShipPreview()}
        {/if}
      </div>
      </div>
    </section>
  {/if}
  </main>
  {/if}
      {#if palacePopup && adminMode}{@const palace=palaceById(palacePopup.id)}{#if palace}<PalaceStatus {palace} players={Object.keys(state.game?.players || {})} position={palacePopup} alliances={state.game?.alliances?.[palace.id] || []} sacked={state.game?.sackedPalaces?.[palace.id] || []} hiddenOwners={state.game?.hiddenPalaces?.[palace.id] || []} connected={status === 'Connected'} giftCount={palaceGifts(palace).length} canAddGift={!!state.decks?.gifts?.draw?.length} onaddgift={() => send({type:'admin-add-palace-gift',palaceId:palace.id})} onclose={() => palacePopup=null} onchange={(status,color,enabled) => send({type:'admin-set-palace-status',palaceId:palace.id,status,color,enabled})} />{/if}{/if}
  {#each cardFlights as flight (flight.id)}
    {#if !flight.pending}<img class="card-flight" src={flight.card} alt="" aria-hidden="true" draggable="false" style:left={`${flight.x}px`} style:top={`${flight.y}px`} style:width={`${flight.width}px`} style:--flight-x={`${flight.dx}px`} style:animation-delay={`${flight.delay}ms`} onanimationend={() => cardFlights=cardFlights.filter(item => item.id !== flight.id)}>{/if}
  {/each}
  {#if deckPreviewCard && deckPreview}<div class="deck-hover-preview" aria-hidden={deckHover ? 'true' : undefined} style:left={`${deckPreview.left}px`} style:top={`${deckPreview.top}px`} style:width={`${deckPreview.width}px`} style:height={`${deckPreview.height}px`}><img src={deckPreviewCard} alt={deckHover ? '' : cardName(deckPreviewCard)}></div>{/if}
  {#if dragPreview?.active && dragPreview.type === 'card'}<div class="drag-preview card-preview" style:left={`${dragPreview.x-dragPreview.offsetX}px`} style:top={`${dragPreview.y-dragPreview.offsetY}px`} style:width={`${dragPreview.width}px`}><img src={dragPreview.src} alt="" draggable="false"></div>{/if}
  {#each helenFlights as flight (flight.id)}
    <img class="helen-flight" class:helen-unwilling={state.game?.helenWilling === false} src="/assets/tokens/helen-back.webp" alt="" aria-hidden="true" draggable="false" style:--from-x={`${flight.from.x}px`} style:--from-y={`${flight.from.y}px`} style:--to-x={`${flight.to.x}px`} style:--to-y={`${flight.to.y}px`} style:width={`${flight.size}px`} onanimationend={() => helenFlights = helenFlights.filter(item => item.id !== flight.id)}>
  {/each}
</div>
{#snippet boardView(preview = false)}
  <BoardView {preview} {boardImage} {stormDirectionAngle} {manOverboardTargets} {playerHasTurn} {BoardHighlights} {BoardInspect} {canLookRumorsHelen} {rumorsRegion} {interceptTargets} {pirateHideouts} {leviathanTargets} {PalaceStack} {palaces} {palaceGeography} {boardViewBox} {stormSites} {boardSize} {exitNodes} {gridNodes} {gridNodeById} {heroNames} {state} {status} {selectedShip} bind:previewShip {heroColors} {lookReveal} {helenFlights} bind:manOverboardSelected {choosingManOverboardHero} {hermesCard} {hermesMoves} {hermesArea} {helenDown} {helenMove} {helenUp} {shipInHermesArea} bind:palacePopup bind:themePreview {voyagePreview} {registerBoard} bind:shipView bind:viewedLocation bind:viewedPalace {helenLink} {interceptionLink} {allyLinks} {shipAllyLinks} {settings} {adminMode} {boardDrag} {choosingSeaGod} {seaGodEligible} {canLookHelen} {hideBoardShips} {stormDisplay} {stormHeading} {sweptDisplay} {stormSweeping} {voyageSelecting} {canSelectVoyage} {parkedAtPalace} {reachableIds} {watchedVoyager} {watchedReachableIds} bind:hiddenCard bind:interceptCard bind:interceptTarget {choosingInterceptHero} {choosingLeviathanHero} {interceptSites} {chooseInterceptHero} {chooseLeviathanHero} {beginBoardDrag} {updateBoardDrag} {endBoardDrag} {openPalace} {selectDestination} {send} {mapZoom} {consumeDragClick} />
{/snippet}

<style>

.voyage-examples{position:relative;display:flex;justify-content:center;gap:8px;width:90%;height:min(48%, 260px);min-height:0;margin-top:20px}.voyage-examples img{min-width:0;max-width:24%;height:100%;object-fit:contain}.detail-close{position:absolute;right:0;bottom:0;width:var(--close-width);height:38px;border:0;background:var(--detail-color);color:var(--detail-ink,#fff);font:inherit;cursor:pointer}.detail-close:focus-visible{outline:2px solid currentColor;outline-offset:-4px}@media(max-width:700px){}
@media(max-width:700px){}@media(max-width:700px){}@media(max-width:700px){}@media(max-width:700px){}/* Match the Helen slot on the ship view: 11.5% of .ship-panel .ship-layout, which shares this board area. */@media(max-width:1300px){}@media(max-width:700px){}@media(max-width:700px){}
/* The encounter guide fills its pane: palace band, three approach columns and a note, split by dividers as thick as the pane border. */

















@media(max-height:760px){}
















@media(max-height:760px){}








@media(max-width:700px){}@media(max-width:700px){}
/* Pre-, inter- and post-voyage share one page; the clicked window takes the most room. */





























@container (max-width:520px){}

/* Deck buttons list every card in the deck, in no particular order. */






/* The Close button sits in a notch cut from the top-left corner, one 8px gap from the border. */







.deck-hover-preview{position:fixed;z-index:10000;display:flex;align-items:flex-start;justify-content:center;box-sizing:border-box;padding:12px;background:#FCF8E7;pointer-events:none}
/* With island borders hidden, the hover preview takes the pale blue paper. */
.sea-paper .deck-hover-preview{background:var(--paper)}.deck-hover-preview img{display:block;max-width:100%;max-height:100%;object-fit:contain;border-radius:0}

@media(max-width:700px){}
/* The repair guide fills its pane like the encounter guides, split by dividers as thick as the pane border. */



















@media(max-width:700px){}

.helen-unwilling{rotate:180deg}
.ship-helen.helen-unwilling,.helen-flight.helen-unwilling,.hermes-drag-ghost.helen-unwilling{rotate:none;transform:translate(-50%,-50%) rotate(180deg)}
.discard-selection-cards{display:flex;flex-wrap:wrap;gap:8px}.discard-selection-cards .revealed-hand-card{width:clamp(64px,8vw,90px)}.bird-omen-discards .revealed-hand-card{width:clamp(64px,8vw,90px)}.revealed-hand-card{flex:none;width:auto;padding:0;border:2px solid transparent;line-height:0;background:none;cursor:pointer}
.hermes-drag-ghost{position:fixed;z-index:200;width:48px;transform:translate(-50%,-50%);pointer-events:none}
.sea-god-unavailable{flex:none;color:var(--ink);padding:12px 18px;text-align:center;font-size:18px}
.intercept-prompt{flex:none;padding:12px 18px;text-align:center;font-size:22px}

.gameplay-area .storm-response-panel h2{position:static!important;width:auto!important;height:auto!important;clip-path:none!important;overflow:visible!important;margin:12px!important;text-align:center}

.player-order{list-style:none;margin:12px 0;padding:0;display:flex;flex-direction:column;gap:6px}.player-order li{background:var(--player-color);color:#171717;padding:8px 10px;border:2px solid transparent;font-weight:bold}.player-order li span{display:block;font:12px Arial,sans-serif;margin-top:3px}.welcome-panel h2,.welcome-panel .player-order{margin-left:12px;margin-right:12px}
.voyage-submissions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));flex:1;min-height:0;width:100%;background:#000;gap:3px}.voyage-cell{display:flex;flex-direction:column;align-items:center;min-width:0;min-height:0;background:var(--player-color);overflow:hidden}.voyage-cell{position:relative}.voyage-cell.voyage-inactive{filter:brightness(.55)}.voyage-order{margin-left:4px;font:bold 1em/1.2 Arial,sans-serif}.voyage-order.priority-zero{display:inline-block;padding:1px 5px;border:1px solid #fff;background:#b4413e;font-size:.85em;text-shadow:none}.voyage-player-name{flex:none;display:flex;justify-content:center;align-items:center;max-width:100%;box-sizing:border-box;padding:5px 4px;color:#fff;text-align:center;font-weight:bold;text-shadow:0 1px 3px #000b;overflow:hidden;white-space:nowrap}.voyage-hero-name{min-width:0;overflow:hidden;text-overflow:ellipsis}.voyage-player-name > :not(.voyage-hero-name){flex:none}.voyage-player-name > .voyage-status{margin-left:4px}.voyage-player-name:has(.priority-zero){position:relative;overflow:visible}.voyage-player-name .priority-zero{position:absolute;top:calc(100% - 2px);left:50%;z-index:2;margin-left:0;transform:translateX(-50%)}.submitted-voyage{flex:1;min-width:0;min-height:0;width:100%;padding:0 3px 3px;box-sizing:border-box;display:flex;justify-content:center;perspective:600px}.submitted-voyage-inner{position:relative;height:100%;max-width:100%;aspect-ratio:5/7;transform-style:preserve-3d}.submitted-voyage img{display:block;width:100%;height:100%;object-fit:contain;backface-visibility:hidden}.submitted-voyage .voyage-face{position:absolute;inset:0;transform:rotateY(180deg) rotate(var(--voyage-angle, 0deg))}
img.wind-rotated:not(.voyage-face){transform:rotate(180deg)}.submitted-voyage.revealed .submitted-voyage-inner{animation:reveal-voyage .55s ease-in-out both}@keyframes reveal-voyage{from{transform:rotateY(0)}to{transform:rotateY(180deg)}}@media (prefers-reduced-motion:reduce){.submitted-voyage.revealed .submitted-voyage-inner{animation:none;transform:rotateY(180deg)}}


.cargo [data-flip]{position:relative}.stack-target{outline:3px solid var(--summer,#e99d22);outline-offset:2px}




.sidebar-footer{height:26dvh}.ship-preview{height:100%}.sheet-button,.preview-sheet{height:100%}.board-preview{position:relative;height:100%;max-width:100%;aspect-ratio:1829/1225;overflow:hidden;background:#faf0df;container-type:size}.board-preview-content{position:absolute;inset:0;box-sizing:border-box;border:.7cqw solid var(--rule)}.board-preview-content .board{width:100%}.board-preview-button{position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;cursor:pointer}.board-preview-button:focus-visible{outline:3px solid #e99d22;outline-offset:-3px}@media(max-width:700px){.sidebar-footer{height:12dvh}.board-preview{width:min(38%,180px);height:auto;max-height:100%}}


:global(*){box-sizing:border-box;scrollbar-width:none;-ms-overflow-style:none}
:global(*::-webkit-scrollbar){display:none}
:global(html){background:#171717}
:global(body){margin:0;background:#171717;color:#e7ddcb;font-family:Georgia,serif}
button{font:inherit;cursor:pointer}
button:focus-visible,input:focus-visible{outline:2px solid #e99d22;outline-offset:3px}
.tabletop{display:flex;flex-direction:column;height:100dvh;background:#c8deef url("/assets/sea-texture.webp") center / 459px auto repeat}
.connection{position:fixed;z-index:1000;bottom:12px;left:50%;transform:translateX(-50%);box-sizing:border-box;max-width:calc(100vw - 24px);padding:10px 18px;color:#e7ddcb;background:#252525;border-radius:4px;box-shadow:0 2px 8px #0006;text-align:center;font:13px Arial,sans-serif}
.status-bar{grid-column:2;grid-row:1;display:flex;gap:8px;min-width:0;font:16px Georgia,serif}
.gameplay-area .welcome-panel .hero-intro{text-align:center}
.hero-status{flex:1;min-width:0;min-height:42px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:6px;padding:3px 12px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;background:#000;color:#fff;border:7px solid #000}
.compact-mode .hero-status,main.hide-island-borders .hero-status{border:0}

.trial-simple{display:grid;gap:12px;padding:12px}.trial-simple-heading{font:bold 18px Georgia,serif;text-align:center}.trial-simple-roll{padding:10px;border:3px solid var(--trial-player-color)}.trial-simple-roll.winner{background:color-mix(in srgb,var(--trial-player-color) 14%,transparent)}.trial-simple-name{margin:-10px -10px 10px;padding:4px 10px;background:var(--trial-player-color);color:#fff;font:bold 16px Georgia,serif}.trial-spoils{display:flex;flex-wrap:wrap;gap:10px;padding:0 16px 16px}.trial-spoils button{padding:4px;background:var(--paper);border:3px solid #000;cursor:pointer}.trial-spoils button:hover:not(:disabled){border-color:var(--interaction-color)}.trial-spoils button:disabled{opacity:.4;cursor:default}.trial-spoils img{display:block;width:72px;height:72px;object-fit:contain}/* Once the duel ends only the status bar and the result screen remain. */main.trial-ended .trial-combat-area :global(.cards-and-ship){display:none}main.trial-mode.trial-ended.trial-ended .status-bar{grid-column:1 / -1;margin-right:0}main.trial-mode.trial-ended.trial-ended .trial-combat-area :global(.combat-layout > :not(.cards-and-ship)){grid-column:1 / -1;grid-row:2 / -1}.trial-combat-area{grid-column:2;grid-row:2;min-height:0;overflow:hidden}.trial-status{display:flex;width:100%;height:47px;border:7px solid #000;box-sizing:border-box}.trial-continue{flex:none;height:47px;padding:0 24px;border:7px solid #000;border-radius:0;box-sizing:border-box;background:var(--charcoal,#252525);color:#fff;font:bold 18px Georgia,serif;white-space:nowrap;cursor:pointer}main.hide-island-borders .trial-continue{border:0}.trial-status{flex:1;width:auto;min-width:0}.trial-status span{flex:1;display:flex;align-items:center;padding:0 14px;background:var(--trial-player-color);color:#fff;font:bold 18px Georgia,serif}.trial-status span.second{justify-content:flex-end}.trial-status span.trial-round{flex:none;justify-content:center;padding:0 18px;background:#000;color:#fff;font:700 13px system-ui,sans-serif;letter-spacing:.16em;text-transform:uppercase}.trial-combat-area.ship-active{background:transparent;border:0}.trial-ship-area{height:100%;min-height:320px;container-type:size}.trial-ship-area .ship-panel{height:100%}.trial-return{width:100%;height:100%;border:7px solid #000;background:var(--paper);color:var(--ink);font:inherit;cursor:pointer}.trial-mode{padding-bottom:18px}main{display:grid;flex:1;min-height:0;grid-template-columns:minmax(310px,360px) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);gap:8px;padding:8px;align-items:stretch}
.sidebar{grid-column:1;grid-row:1 / 3;height:100%;min-width:0;min-height:0;display:flex;flex-direction:column;gap:12px}/* The gameplay box takes dropped diplomacy gifts: its border turns dashed, or, with borders hidden, a dashed outline traces its edge. */
.gameplay-area.diplomacy-drop{border-style:dashed}main.hide-island-borders .gameplay-area.diplomacy-drop{outline:3px dashed var(--phase-diplomacy);outline-offset:0}.diplomacy-gifts{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:8px 0}.gameplay-area .turn-panel .diplomacy-gifts button{flex:none;width:48px;height:48px;min-height:0;margin:0;padding:0;border:0;background:transparent;box-shadow:none;cursor:grab;touch-action:none}.diplomacy-gifts img{width:100%;height:100%;object-fit:contain}.diplomacy-gift-total{font:14px Arial,sans-serif;color:var(--ink)}
.gameplay-area{position:relative;flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;background:var(--paper);border:7px solid #000}.gameplay-area :global(p),.gameplay-area :global(h2),.gameplay-area :global(.kicker),.gameplay-area .panel-kicker,.visually-hidden{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip-path:inset(50%)!important;white-space:nowrap!important;border:0!important}.gameplay-area :global(.trial h2){position:static!important;width:auto!important;height:auto!important;padding:0!important;margin:3px 0!important;overflow:visible!important;clip-path:none!important;white-space:normal!important}.gameplay-area:focus-visible{outline:2px solid #e99d22;outline-offset:2px}.gameplay-area :global(.storm-resolution),.gameplay-area .turn-panel{background:transparent;color:var(--ink);border:0;margin:0}.gameplay-area :global(.storm-resolution .kicker),.gameplay-area .panel-kicker{color:#825000}.sidebar-footer{flex:none}.ship-preview .sheet{max-height:25dvh;width:auto;max-width:100%;margin:auto}
.gameplay-area :global(.storm-resolution h2){position:static!important;width:auto!important;height:auto!important;margin:0 0 8px!important;overflow:visible!important;clip-path:none!important;white-space:nowrap!important;font-size:min(28px, 7cqw)}
/* Keep artwork and results anchored at the top as the available actions change. */
.gameplay-content{height:100%}.gameplay-content[hidden]{display:none}
.approach-summary{position:absolute;z-index:5;bottom:0;left:0;box-sizing:border-box;width:100%;padding:12px 18px;color:#fff;pointer-events:none;font:16px/1.35 Arial,sans-serif}.approach-summary strong{display:block;margin-bottom:5px;text-align:center;color:#fff}.hospitality-summary{background:color-mix(in srgb,var(--phase-hosting) 85%,white)}.diplomacy-summary{background:color-mix(in srgb,var(--phase-diplomacy) 85%,white)}.sack-summary{background:color-mix(in srgb,var(--phase-sack) 85%,white)}
.gameplay-area .turn-panel,.gameplay-area :global(.storm-resolution),.gameplay-area :global(.helen-look){min-height:100%;display:flex;flex-direction:column;gap:10px}
.gameplay-area .turn-panel::after,.gameplay-area :global(.storm-resolution)::after,.gameplay-area :global(.helen-look)::after{content:"";order:1;flex:1 0 0}
.gameplay-area .turn-panel > button,.gameplay-area .turn-panel > .storm-choices,.gameplay-area .turn-panel > .palace-choices,.gameplay-area .turn-panel > .diplomacy-actions,.gameplay-area .turn-panel > .oracle-choices,.gameplay-area .turn-panel > .gift-count,.gameplay-area :global(.storm-resolution > button),.gameplay-area :global(.helen-look > button){order:2;flex:none}
.gameplay-area :global(.roller){display:contents}.gameplay-area :global(.roller > .roll-button){order:2;flex:none}.gameplay-area :global(.roller > .outcome){order:0;flex:none}
.gameplay-area .turn-panel > .preview-return,.gameplay-area .turn-panel > .preview-play,.gameplay-area .turn-panel > .pass-card,.gameplay-area .turn-panel > .helen-continue,.gameplay-area .turn-panel > .storm-choices,.gameplay-area .turn-panel > .gift-count{margin:0}
.gameplay-area :global(.helen-look img){align-self:center}
.play-area{position:relative;grid-column:2;grid-row:2;display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:minmax(0,1fr) auto;grid-template-areas:"board decks" "hands hands";gap:8px;min-width:0;min-height:0}
.cards-and-ship{grid-area:hands;display:flex;align-items:stretch;gap:8px;min-width:0;height:calc(clamp(64px,8vw,90px) * 1.4 + 30px)}
.cards-and-ship :global(.card-tray){flex:1;min-width:0}
.tray-ship{flex:0 0 auto;min-width:0;aspect-ratio:1829/1225;max-width:30%;height:100%}
.tray-ship .ship-preview,.tray-ship .board-preview{width:100%;height:100%;max-height:none}
.tray-ship .ship-preview .sheet{max-height:100%;max-width:100%}
.compact-mode .cards-and-ship,.compact-mode .trial-combat-area :global(.cards-and-ship){gap:0;height:calc(clamp(64px,8vw,90px) * 1.4 + 16px)}
@media(max-width:700px){.cards-and-ship{height:108px}.compact-mode .cards-and-ship,.compact-mode .trial-combat-area :global(.cards-and-ship){height:94px}.tray-ship .board-preview{width:100%;height:100%}}
.turn-panel{background:#252525;color:#e7ddcb;border:1px solid #42403c;padding:18px;margin-bottom:18px}
.turn-panel h2{font-size:22px;font-weight:normal;margin:5px 0 12px}.turn-panel p{line-height:1.45}
.turn-panel button{display:block;width:100%;border:1px solid var(--interaction-color);border-radius:0;padding:9px 15px;background:var(--interaction-color);color:var(--interaction-ink)}
.gameplay-area .discard-selection h2{position:static!important;width:auto!important;height:auto!important;padding:0!important;margin:0 0 12px!important;overflow:visible!important;clip-path:none!important;white-space:normal!important}
.turn-panel .discard-selection-cards button{width:clamp(64px,8vw,90px);padding:0;border:0;background:transparent;line-height:0}
.turn-panel button:disabled{opacity:.45;filter:saturate(.6);cursor:not-allowed}.turn-panel .hospitality-choice:disabled{filter:grayscale(1)}
.sack-garrison{margin:8px 0;font:13px/1.35 Arial,sans-serif}.sack-garrison p{margin:0 0 6px}.garrison-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:4px}.garrison-row span{min-width:64px;font-weight:bold}.garrison-token{padding:2px;border:1px solid var(--rule);background:var(--paper);cursor:pointer}.garrison-token:disabled{cursor:default}.garrison-token img{display:block;width:40px;height:40px;object-fit:contain}
.palace-closeup{display:block;width:calc(100% + 36px);height:auto;margin:-18px -18px 12px}.diplomacy-actions,.palace-choices{display:grid;gap:10px}.turn-panel :is(.spend-gifts,.roll-without,.change-approach,.hospitality-choice,.diplomacy-choice,.sack-choice){color:#fff3e1}.turn-panel .spend-gifts{background:var(--phase-hosting);border-color:var(--phase-hosting)}.turn-panel .roll-without{background:var(--phase-diplomacy);border-color:var(--phase-diplomacy)}.turn-panel .change-approach{background:#514b44;border-color:#706a60}.turn-panel .hospitality-choice{background:var(--phase-hosting);border-color:var(--phase-hosting)}.turn-panel .diplomacy-choice{background:var(--phase-diplomacy);border-color:var(--phase-diplomacy)}.turn-panel .sack-choice{background:var(--phase-sack);border-color:var(--phase-sack)}
.turn-panel:has(.helen-comparison){box-sizing:border-box;min-height:100%;display:flex;flex-direction:column}.helen-comparison{order:-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0;width:calc(100% + 36px);margin:-18px -18px 0}.helen-bucket{grid-row:1;min-width:0;text-align:center;background:color-mix(in srgb,var(--season-color) 16%,var(--paper));border:1px solid #000;color:var(--ink);font:13px/1.35 Georgia,serif}.helen-bucket + .helen-bucket{border-left:0}.helen-bucket span{display:block;padding:6px;background:var(--season-color);color:var(--season-ink);border-bottom:1px solid #000}.helen-bucket::after{content:"";display:block;width:calc(100% - 24px);aspect-ratio:1;margin:12px auto}.turn-panel .helen-flip{grid-row:1;align-self:start;justify-self:center;display:block;width:calc(100% - 24px);margin:43px 0 0;padding:0;border:0;background:transparent;line-height:0;user-select:none}.helen-flip img{width:100%;height:auto}.turn-panel .helen-continue{margin-top:12px}.ship-helen{position:absolute;left:46.03%;top:43.3%;width:11.5%;transform:translate(-50%,-50%);pointer-events:none}.panel-kicker{font:11px Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#e99d22}.gift-count{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px}.gift-count input{width:75px;padding:6px;background:#fffdf2;color:var(--ink);border:1px solid var(--rule);border-radius:0}.hospitality-card{display:block;width:100%;height:auto;margin-top:12px}
.storm-choices{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px}
.preview-card{display:block;width:100%;height:auto;margin:12px auto 0}.turn-panel .preview-return{margin-bottom:12px}.turn-panel .preview-play{margin-top:12px}.turn-panel .pass-card{display:block;width:100%;border-radius:0;margin:0 0 12px}.voyage-cell.voyage-docked .submitted-voyage{filter:grayscale(.6)}.pass-card.burn-card,.gameplay-actions button.pass-card.burn-card{background:#8a2418;border-color:#8a2418;color:#fff}
@keyframes helen-travel{from{left:var(--from-x);top:var(--from-y)}to{left:var(--to-x);top:var(--to-y)}}.helen-flight{position:fixed;z-index:100;pointer-events:none;transform:translate(-50%,-50%);animation:helen-travel 1.4s ease-in-out forwards}@media(prefers-reduced-motion:reduce){.helen-flight{animation-duration:.001s}}
.oracle-choices{display:grid;gap:10px}
@keyframes repair-target-pulse{to{outline-color:#fff3e1}}.drag-preview{position:fixed;z-index:100;pointer-events:none;line-height:0}.drag-preview img{display:block;width:100%;height:auto;animation:drag-lift .18s cubic-bezier(.22,1,.36,1) forwards;filter:drop-shadow(0 8px 6px #0006)}.gift-preview img{border-radius:50%}@keyframes drag-lift{from{transform:rotate(0) scale(1)}to{transform:rotate(4deg) scale(1.06)}}.drag-source,.card-dealing{opacity:0;pointer-events:none}.card-flight{position:fixed;z-index:90;pointer-events:none;animation:card-deal .45s cubic-bezier(.22,1,.36,1) backwards;transform-origin:top left;filter:drop-shadow(0 6px 5px #0005)}@keyframes card-deal{from{transform:translateX(var(--flight-x))}to{transform:translateX(0)}}.cargo button,.card-face{touch-action:none;user-select:none;cursor:grab}.cargo button:active,.card-face:active{cursor:grabbing}.cargo{display:flex;gap:8px;flex-wrap:wrap}.cargo button{padding:0;width:8.8cqw;border:0;border-radius:50%;background:transparent;cursor:pointer}.cargo img{display:block;width:100%;transition:transform .15s var(--ease-out)}.cargo button:hover img{transform:scale(1.06)}

/* Reachable destinations must stay above ships and palace tokens; the rest of the grid lets clicks through. */
@keyframes voyage-ripple{0%{transform:scale(.12);opacity:0}12%{opacity:1}65%{opacity:.8}100%{transform:scale(.94);opacity:0}}.lattice circle.reachable.pending-destination{fill:var(--voyage-color);fill-opacity:.9;stroke:#fff;stroke-width:4}
.board{position:relative;width:calc(min(100cqw, 149.3cqh) * var(--map-zoom, 1));line-height:0;overflow:hidden}.map{width:100%;height:auto;user-select:none}
.theme-preview-face{position:relative;height:100%;max-width:100%;aspect-ratio:5/7}.theme-unimplemented{position:absolute;top:50%;left:0;right:0;transform:translateY(-50%);padding:4px 1px;background:#342b25;color:#fff;text-align:center;font:700 10px/1.1 Arial,sans-serif;pointer-events:none}.theme-unimplemented.preview-status{font-size:clamp(12px,2vw,20px);padding:8px 2px}.theme-unavailable{padding:8px;margin:0;color:#6a2d20;font:600 14px/1.3 Arial,sans-serif}.card-tray{grid-area:hands;display:flex;align-items:center;min-width:0;background:var(--paper);border:7px solid #000}.hand-area{--card-gap:6px;display:flex;align-items:center;gap:var(--card-gap);flex:1;min-width:0;min-height:calc(clamp(64px,8vw,90px) * 1.4 + 16px);overflow-x:auto;padding:8px var(--card-gap)}.card-hand{position:relative;display:flex;align-items:center;gap:var(--card-gap);flex:none}.card-hand:empty{display:none}.card-hand.empty-theme-hand{flex:1;justify-content:center}.card-hand:not(.empty-theme-hand):not(:has(*)){display:none}.empty-card-tray{color:#888;font:600 14px Arial,sans-serif;white-space:nowrap}.delay-card img{display:block;width:100%;aspect-ratio:5/7}.face-down-voyage img{display:block;width:100%;aspect-ratio:5/7}.priority-zero-badge{position:absolute;left:var(--badge-left);top:var(--badge-top);z-index:1;transform:translate(-50%,-50%) rotate(var(--badge-turn, 0deg));padding:3px 7px;border:2px solid #fff;background:#b4413e;color:#fff;font:bold 12px/1.1 Arial,sans-serif;white-space:nowrap;pointer-events:none;box-shadow:0 1px 3px #0007}.card-face:has(> .priority-zero-badge){position:relative}.hand-card .priority-zero-badge{padding:2px 4px;border-width:1px;font-size:10px}.submitted-voyage .priority-zero-badge{box-sizing:border-box;max-width:92%;padding:2px 4px;border-width:1px;font-size:clamp(8px,1.4vw,10px);white-space:normal;text-align:center;transform:translate(-50%,-50%) rotateY(180deg) rotate(calc(-1 * var(--badge-turn, 0deg)));backface-visibility:hidden}.voyage-preview-face{margin:0 auto}.voyage-preview-face .preview-card{margin:0}.voyage-preview-face .priority-zero-badge{font-size:16px;padding:5px 12px}
.voyage-week-badge{position:absolute;bottom:5%;left:50%;transform:translateX(-50%);padding:4px 8px;border:0;border-radius:0;background:var(--voyage-week-color);color:var(--voyage-week-ink);font:bold 13px/1.1 Arial,sans-serif;white-space:nowrap;pointer-events:none}.hand-card{position:relative;flex:none;width:clamp(64px,8vw,90px);translate:calc(var(--shift, 0) * (100% + var(--card-gap, 6px))) 0;transition:translate .32s cubic-bezier(.22,1,.36,1)}.hand-card:hover,.hand-card:focus-within{z-index:2}.hand-card:hover .card-face,.hand-card:focus-within .card-face{transform:translateY(-4px)}.deck:hover{transform:translateY(-3px)}.deck.detail-dimmed{filter:grayscale(1);opacity:.55}.card-face,.deck{display:block;padding:0;border:0;background:transparent;line-height:0}.card-face{width:100%;transition:transform .15s ease;transform-origin:center bottom}.card-face img,.deck img{display:block;width:100%;height:auto;aspect-ratio:5/7}.hand-card.theme-card:not(.playable) .card-face img{filter:grayscale(1);opacity:.45}.hand-card.playable .card-face img{outline:3px solid #b47b16;outline-offset:-3px}.hand-card.active-card .card-face img{outline:3px solid #b4413e;outline-offset:-3px}.selecting-bird .hand-card.theme-card .card-face img{filter:none;opacity:1;outline:none}.selecting-bird .hand-card.theme-card.active-card .card-face img{outline:3px solid #b4413e;outline-offset:-3px}.card-face:focus-visible,.deck:focus-visible{outline:2px solid #b47b16;outline-offset:2px}.deck-area{grid-area:decks;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;min-width:0;min-height:0;overflow:auto;scrollbar-width:none;padding:0 8px;background:var(--paper);border:7px solid #000}.deck-area::-webkit-scrollbar{display:none}.deck-static{display:block;flex:none;width:clamp(64px,8vw,90px);height:auto}.deck{flex:none;width:clamp(64px,8vw,90px);transition:transform .15s ease}.deck[aria-disabled="true"]{cursor:default}

.ship{position:absolute;z-index:3;width:5%;aspect-ratio:1;transform:translate(-50%,-50%);padding:0;border:2px solid transparent;border-radius:50%;background:transparent;cursor:pointer}.ship img{width:100%;height:100%;display:block;pointer-events:none;user-select:none;transition:transform .18s cubic-bezier(.22,1,.36,1),filter .18s ease}@keyframes ship-bob{0%,100%{translate:0 0}50%{translate:0 -8%}}
.storm{position:absolute;width:4%;transform:translate(-50%,-50%);pointer-events:none;user-select:none}
.storm{z-index:1}.storm img{display:block;width:100%;transition:rotate .35s ease-out,filter .3s ease}

.sheet-button{position:relative;display:flex;justify-content:center;width:100%;padding:0;border:0;background:transparent;cursor:pointer}.delay-hover-card{position:fixed;z-index:50;height:auto;pointer-events:none;box-shadow:0 4px 14px #0008}.ship-bubble{position:absolute;top:0;left:0;z-index:2;display:grid;place-items:center;width:32px;height:32px;overflow:hidden;border-radius:0;background:#000;color:#fff;font:700 16px/1 Arial,sans-serif;pointer-events:none}.preview-sheet{position:relative;display:block;max-width:100%}.preview-gift{position:absolute;width:13.2%;transform:translate(-50%,-50%);pointer-events:none}.preview-gift.helen-slot{width:11.5%}.sheet-button:focus-visible{outline:none}.sheet{display:block;width:100%;height:auto}
.staging-column{display:flex;flex-direction:column;min-width:0}.staging-area{display:flex;flex:1;flex-direction:column;min-height:80px;padding:4px;background:var(--paper);color:var(--ink)}.staging-column{height:100%;padding:4px;box-sizing:border-box;container-type:inline-size}.staging-column [role="alert"]{color:#111}.shipwreck-art{display:block;width:calc(100% + 8px);aspect-ratio:3/2;object-fit:cover;margin:-4px -4px 10px;border-bottom:7px solid #000}.staging-area h3{margin:0 0 8px;text-align:center;font-size:21px;font-weight:normal}.staging-column .cargo button,.staging-column .swept-token{width:min(var(--ship-token-size), (100% - 16px) / 3)}.staging-column .swept-token{height:auto;aspect-ratio:1;object-fit:contain;user-select:none}.staging-area.target{outline:2px dashed #e99d22;outline-offset:-5px}.staging-drop{flex:1;min-height:60px;width:100%;border:0;background:transparent}.storm-token-rules{flex:none;border-top:1px solid #c9c0aa;padding:8px 4px 2px;color:var(--ink);font:13px/1.35 Arial,sans-serif}.storm-token-rules div{display:flex;align-items:center;gap:8px}.storm-token-rules div + div{margin-top:6px}.storm-token-rules img{width:32px;height:32px;object-fit:contain;flex:none}.storm-token-rules span:last-child{min-width:0;flex:1}
.oracle-payment-column{height:100%;box-sizing:border-box}.oracle-payment-header{flex:none;display:flex;align-items:center;justify-content:center;gap:12px;padding:6px;background:var(--phase-oracle);color:#fff;font-size:20px;text-align:center}.oracle-payment-header img{display:block;width:auto;height:min(75px,13cqh);max-width:40%;object-fit:contain}.payment-wrapper{display:contents}.repair-payment-column{display:flex;flex-direction:column;box-sizing:border-box;height:100%;min-width:0;min-height:0}.repair-payment-column :global(.payment-area){flex:1;min-height:160px}.repair-art{display:block;width:100%;aspect-ratio:3/2;object-fit:cover;border-bottom:7px solid #000;box-sizing:border-box}
@media(max-width:700px){.trial-combat-area{grid-column:1}main.trial-mode{padding-bottom:calc(min(42dvh, 330px) + 20px)}.status-bar{grid-column:1}main{grid-template-columns:1fr;padding:8px 10px 10px}main{padding-bottom:calc(min(42dvh, 330px) + 20px)}.sidebar{position:fixed;z-index:10;left:10px;right:10px;top:auto;bottom:max(10px,env(safe-area-inset-bottom));height:min(42dvh, 330px);gap:8px}.sidebar-footer{display:flex;align-items:end;gap:10px}.ship-preview{width:min(38%, 180px)}.ship-preview .sheet{max-height:12dvh}.play-area{grid-column:1;order:1;grid-template-areas:"board board" "hands decks"}.cargo button{width:13.2cqw}.staging-area{min-height:160px}.ship{width:8%}.hand-area{--card-gap:4px;min-height:94px;padding:5px var(--card-gap)}.hand-card{width:60px}.deck-area{flex-direction:row;justify-content:flex-start;gap:4px;padding:5px}.deck-area > :first-child,.deck-area > :last-child{margin-block:0}.deck,.deck-static{width:60px}}
@media(prefers-reduced-motion:reduce){.hand-card,.card-face,.deck,.ship img{transition:none}.drag-preview img,.storm img{animation:none}.storm img{transition:none}}

/* Reserve three action rows and keep the action area fixed while content scrolls. */
.gameplay-area{container-type:size;--action-space:96px}
.gameplay-area:is([data-interaction-state="arrival"],[data-interaction-state="diplomacy"],[data-interaction-state="oracle"]){--action-space:0px}
.gameplay-area:is([data-interaction-state="voyage"],[data-interaction-state="voyage-select"],[data-interaction-state="theme"],[data-interaction-state="helen-compare"],[data-interaction-state="sack"],[data-interaction-state="hospitality-value"]){--action-space:48px}
.gameplay-area[data-interaction-state="storm-result"]:has(:global(.roll-button)){--action-space:48px}
.gameplay-area .turn-panel,.gameplay-area :global(.storm-resolution),.gameplay-area :global(.helen-look){position:relative;height:100%;min-height:180px;overflow:hidden;padding-bottom:calc(18px + var(--action-space))}
.gameplay-area .turn-panel > button,.gameplay-area .turn-panel > .storm-choices button,.gameplay-area .turn-panel > .palace-choices button,.gameplay-area .turn-panel > .diplomacy-actions button,.gameplay-area .turn-panel > .oracle-choices button,.gameplay-area :global(.storm-resolution > button),.gameplay-area :global(.helen-look > button),.gameplay-area :global(.roller > .roll-button){height:38px;padding-block:0}
.gameplay-area .interaction-scroll{order:0;flex:0 1 auto;min-height:0;overflow:auto}.gameplay-area .interaction-scroll img{display:block;width:100%;height:auto;margin:0}.gameplay-area .palace-scroll{width:calc(100% + 36px);margin:-18px -18px 0}.gameplay-area .palace-scroll .palace-closeup{width:100%;height:auto;margin:0;aspect-ratio:3/2}.gameplay-area .palace-scroll .shipwreck-preview{object-fit:cover;border-bottom:7px solid #000;box-sizing:border-box}
.sack-city{position:relative;display:flex;justify-content:center;align-items:center;min-height:180px;aspect-ratio:3/2;background:linear-gradient(110deg,var(--phase-sack) 20%,color-mix(in srgb,var(--phase-sack),white 22%) 50%,var(--phase-sack) 80%);background-size:250% 100%;animation:sack-shimmer 5s ease-in-out infinite alternate;border-bottom:7px solid #000;box-sizing:border-box}@keyframes sack-shimmer{from{background-position:100% 0}to{background-position:0 0}}@media(prefers-reduced-motion:reduce){.sack-city{animation:none}}.gameplay-area .interaction-scroll .sack-city img{position:absolute;inset:10% 10%;width:80%;height:80%;object-fit:contain}.diplomacy-city{background:linear-gradient(110deg,var(--phase-diplomacy) 20%,color-mix(in srgb,var(--phase-diplomacy),white 22%) 50%,var(--phase-diplomacy) 80%);background-size:250% 100%}.gameplay-area .interaction-scroll .sack-city img.diplomacy-ally-marker{inset:auto auto 10px 12px;width:56px;height:56px;filter:drop-shadow(0 2px 3px #0008)}.sack-difficulty{position:absolute;top:10px;right:12px;display:grid;place-items:center;min-width:48px;height:48px;padding:0 4px;border:3px solid #000;border-radius:50%;background:var(--paper);color:var(--ink);font:bold 24px Arial,sans-serif}.sack-instructions{padding:12px 18px}.gameplay-area .sack-instructions p{position:static!important;width:auto!important;height:auto!important;padding:0!important;margin:0!important;overflow:visible!important;clip-path:none!important;white-space:normal!important}.gameplay-area .sack-instructions p + p{margin-top:8px!important}
.gameplay-area .palace-scroll:has(.palace-properties){align-self:flex-start}.location-details:has(> .palace-properties:first-child){padding-top:0}.location-details > .palace-properties:first-child{margin-top:0}
.gameplay-area .location-preview-scroll{display:flex;flex:1 1 auto;flex-direction:column}.location-preview-scroll .palace-closeup{flex:none}.arrived-title{padding:8px 18px;background:var(--phase-arrival);color:#fff;font:22px/1.2 Georgia,serif;text-align:left}.location-preview-scroll .location-preview-title{flex:none;padding:10px 18px;background:var(--paper);color:var(--ink);font:22px/1.2 Georgia,serif}.location-preview-scroll .location-details{display:flex;flex:1 0 auto;flex-direction:column}.location-preview-scroll .location-details :global(.location-flavor){margin-top:auto}
.sea-subtitle{text-transform:none}
.gameplay-area .palace-scroll .palace-closeup{border-bottom:7px solid #000}.gameplay-area .palace-scroll .harbor-scene{object-fit:cover}.location-details{padding:12px 18px;font-size:16px;text-transform:capitalize}.arrival-calculation{width:100%;display:grid;gap:7px;margin:14px 0 0;font:18px/1.3 Arial,sans-serif}.palace-properties{width:calc(100% + 36px);margin:6px -18px 0;gap:0}.palace-properties div{padding:5px 18px;background:var(--paper);color:var(--ink)}.palace-properties div:nth-child(odd){background:var(--paper-deep)}.palace-properties dt{color:var(--ink-muted)}.seas-traveled-title{display:block;width:calc(100% + 36px);box-sizing:border-box;margin:12px -18px 0;padding:6px 18px;background:var(--phase-arrival);color:#fff;font:18px/1.3 Georgia,serif;text-transform:none}.seas-traveled{width:calc(100% + 36px);margin:0 -18px;gap:0}.seas-traveled div{padding:5px 18px;background:var(--paper);color:var(--ink);animation:tally-row .3s ease-out both}.seas-traveled div:nth-child(odd){background:var(--paper-deep)}.seas-traveled dt{color:var(--ink-muted)}.gameplay-area .palace-scroll:has(.seas-traveled){align-self:stretch;margin-bottom:-18px;display:flex;flex:1 1 auto;flex-direction:column}.palace-scroll:has(.seas-traveled) > :not(.location-details){flex:none}.palace-scroll:has(.seas-traveled) .location-details{display:flex;flex:1 0 auto;flex-direction:column;padding-bottom:0}.palace-scroll .seas-traveled-title{margin-top:auto}.palace-scroll .palace-properties:has(+ .seas-traveled-title),.palace-scroll .sea-subtitle:has(+ .seas-traveled-title){margin-bottom:12px}@keyframes tally-row{from{opacity:0;transform:translateX(-14px)}}.seas-traveled-title + .arrival-calculation{margin-top:0}.arrival-calculation div{display:flex;justify-content:space-between;gap:12px}.arrival-calculation dt{min-width:0}.arrival-calculation dd{margin:0;font-weight:bold;font-variant-numeric:tabular-nums}.arrival-calculation .total{border-top:1px solid #ab9b7c;padding-top:9px;font-weight:bold}.arrival-calculation .total dd{font-size:22px}.staging-subtitle{margin:-4px 0 8px;text-align:center}.sack-failed{flex:none;margin:-4px -4px 8px;background:var(--paper);color:var(--ink)}.sack-failed .sack-city{min-height:0}.sack-failed .sack-city img{max-width:70%;max-height:140px;object-fit:contain}.sack-failed-title{padding:10px 12px 0;text-align:center;font:bold 21px Georgia,serif;color:var(--phase-sack)}.sack-failed-detail{padding:2px 12px 10px;text-align:center;font:16px Arial,sans-serif}.hospitality-gift-breakdown{margin:4px 0 14px;padding:0 8px;box-sizing:border-box}.gameplay-area .location-details h2{position:static!important;width:auto!important;height:auto!important;clip-path:none!important;overflow:visible!important;white-space:normal!important;margin:0 0 6px!important;font-size:22px;font-weight:normal}
.gameplay-area .gift-count{height:38px}
.gameplay-area .turn-panel:has(:global(.helen-table)){overflow:auto}.gameplay-area .helen-comparison{flex:none}
.gameplay-area .turn-panel::after,.gameplay-area :global(.storm-resolution)::after,.gameplay-area :global(.helen-look)::after{min-height:0;flex:1 1 0}
.gameplay-area :global(.storm-header),.gameplay-area :global(.tokens),.gameplay-area :global(.roller > .outcome),.gameplay-area :global(.helen-look p){min-height:0;flex:0 1 auto;overflow:auto}.gameplay-area :global(.helen-look img){min-height:0;object-fit:contain;flex:0 1 auto}
.gameplay-area .turn-panel > button,.gameplay-area .turn-panel > .storm-choices,.gameplay-area .turn-panel > .palace-choices,.gameplay-area .turn-panel > .diplomacy-actions,.gameplay-area .turn-panel > .oracle-choices,.gameplay-area .turn-panel > .gift-count,.gameplay-area :global(.storm-resolution > button),.gameplay-area :global(.helen-look > button),.gameplay-area :global(.roller > .roll-button){position:relative;z-index:1}


/* Action rows extend across the panel; content above keeps its own padding. */
.gameplay-area .turn-panel > button,.gameplay-area .turn-panel > .storm-choices,.gameplay-area .turn-panel > .palace-choices,.gameplay-area .turn-panel > .diplomacy-actions,.gameplay-area .turn-panel > .oracle-choices,.gameplay-area :global(.storm-resolution > button),.gameplay-area :global(.helen-look > button),.gameplay-area :global(.roller > .roll-button){width:calc(100% + 36px);margin-left:-18px;margin-right:-18px}


/* Gameplay content and actions are separate regions; the tabletop shows between buttons. */
.gameplay-area .turn-panel > button,.gameplay-area .turn-panel > .storm-choices,.gameplay-area .turn-panel > .palace-choices,.gameplay-area .turn-panel > .diplomacy-actions,.gameplay-area .turn-panel > .oracle-choices,.gameplay-area .turn-panel > .gift-count,.gameplay-area :global(.storm-resolution > button),.gameplay-area :global(.helen-look > button),.gameplay-area :global(.roller > .roll-button){display:none!important}
.gameplay-area .turn-panel::before,.gameplay-area :global(.storm-resolution)::before,.gameplay-area :global(.helen-look)::before{display:none}
.gameplay-area .turn-panel,.gameplay-area :global(.storm-resolution),.gameplay-area :global(.helen-look){min-height:0;height:100%;padding-bottom:18px;overflow:auto}
.gameplay-area .turn-panel::after,.gameplay-area :global(.storm-resolution)::after,.gameplay-area :global(.helen-look)::after{display:none}
.gameplay-actions{flex:0 0 134px;display:flex;flex-direction:column;gap:10px;min-width:0;background:transparent}
.gameplay-actions.pre-voyage-actions{flex:0 1 auto;min-height:0;max-height:60%}.pre-voyage-card-actions{display:flex;flex:none;flex-direction:column;gap:10px}
.gameplay-actions button{display:block;flex:none;width:100%;height:38px;padding:0 38px;border:1px solid var(--action-color,var(--interaction-color));border-radius:0;background:var(--action-color,var(--interaction-color));color:var(--action-ink,var(--interaction-ink));font:inherit;cursor:pointer}
.gameplay-actions .pre-voyage-card-actions button{padding-inline:6px}
.turn-panel button.zeus-cancel,.gameplay-actions button.zeus-cancel{background:#C4C6D8;border-color:#C4C6D8;color:#171717}
.turn-panel button.voyage-theme-play,.gameplay-actions button.voyage-theme-play{background:var(--gift-medium);border-color:var(--gift-medium);color:#fff3e1}
.gameplay-actions button.dice-modifier{background:#fff;color:#111;border:2px solid #111;padding:0 12px}.gameplay-actions button.dice-modifier[aria-pressed="true"]{background:#111;color:#fff;border-color:#fff;box-shadow:0 0 0 2px #111}.gameplay-actions button.dice-modifier[aria-pressed="true"]::before{content:"✓ ";font-weight:bold}.gameplay-actions button.dice-modifier:focus-visible{outline:3px solid #e99d22;outline-offset:3px}
.gameplay-area button.player-action,.gameplay-actions button.player-action{background:var(--player-button-color);border-color:var(--player-button-color);color:#fff}
.turn-panel button.queue-voyage,.gameplay-actions button.queue-voyage{background:var(--voyage-week-color);border-color:var(--voyage-week-color);color:var(--voyage-week-ink)}
.turn-panel button.pass-card,.gameplay-actions button.pass-card{background:#000;border-color:#000;color:#fff}
.gameplay-actions button:disabled{opacity:.45;filter:saturate(.6);cursor:not-allowed}.gameplay-actions .hospitality-choice:disabled{filter:grayscale(1)}
.gameplay-actions .voyage-rotation{display:flex;gap:4px}.gameplay-actions .voyage-rotation button{flex:1;min-width:0;padding:0;color:#fff}.gameplay-actions .voyage-rotation button[aria-pressed="true"]{outline:3px solid #825000;outline-offset:-3px}
.gameplay-actions .action-pair{display:flex;gap:10px}.gameplay-actions .action-pair button{flex:1;min-width:0}.gameplay-actions .storm-movement-choices button{padding:0 4px}
.gameplay-actions :is(.hospitality-choice,.spend-gifts){background:var(--phase-hosting);border-color:var(--phase-hosting);color:#fff3e1}
.gameplay-actions :is(.diplomacy-choice,.roll-without){background:var(--phase-diplomacy);border-color:var(--phase-diplomacy);color:#fff3e1}
.gameplay-actions .redeem-phantom{background:var(--phase-helen);border-color:var(--phase-helen);color:#fff7e9}
.intercept-gifts-message{text-align:center}.cargo button.intercept-gift-selected{outline:3px solid #e99d22;outline-offset:3px}.gameplay-actions .auto-load-gifts{background:var(--gift-light);border-color:var(--gift-light);color:#171717}.gameplay-actions .unload-gifts{background:#171717;border-color:#171717;color:var(--gift-light)}.gameplay-actions :is(.auto-load-gifts,.unload-gifts){white-space:nowrap}
.gameplay-actions .sack-choice{background:var(--phase-sack);border-color:var(--phase-sack);color:#fff3e1}.gameplay-actions .change-approach{background:#514b44;border-color:#706a60;color:#fff3e1}
.gameplay-actions .gift-count{margin:0;flex:none}
.gameplay-actions .theme-cancel,.turn-panel .theme-cancel{background:var(--gift-medium);border-color:var(--gift-medium);color:#fff3e1}
.gameplay-actions button[style*="--destination-color"]{background:var(--destination-color);border-color:var(--destination-color);color:var(--destination-ink,#fff3e1)}
.gameplay-actions button.continue-helen{background:var(--phase-helen);border-color:var(--phase-helen);color:#fff7e9}
.gameplay-actions button.continue-repair{background:var(--phase-repair);border-color:var(--phase-repair);color:#fff3e1}
.gameplay-actions button.continue-oracle{background:var(--phase-oracle);border-color:var(--phase-oracle);color:#171717}
.gameplay-actions .oracle-theme,.oracle-choices .oracle-theme{background:var(--gift-medium);border-color:var(--gift-medium);color:#fff3e1}
.gameplay-actions .oracle-helen,.oracle-choices .oracle-helen{background:var(--gift-light);border-color:var(--gift-light);color:#171717}


/* Fit card previews in the available gameplay space. */
.sidebar{gap:8px}.ship-preview .sheet{max-height:26dvh}
.gameplay-actions,.gameplay-actions.pre-voyage-actions{flex:0 1 auto;min-height:0;max-height:100%;overflow-y:auto;gap:6px}.gameplay-actions.voyage-actions{flex:0 0 calc(3 * 38px + 2 * 6px);max-height:none;justify-content:flex-start}.gameplay-actions .pre-voyage-card-actions{gap:6px}
.gameplay-area .turn-panel:has(.voyage-submissions:not(.compact)){box-sizing:border-box;padding:0;gap:0;overflow:hidden}.gameplay-area .turn-panel:has(.voyage-submissions:not(.compact))::after{display:none}
.gameplay-area .turn-panel:has(.card-view){padding:6px}
.gameplay-area .dice-card-panel h2{position:static!important;width:auto!important;height:auto!important;padding:0!important;margin:0 0 12px!important;overflow:visible!important;clip-path:none!important;white-space:normal!important;text-align:center}
.gameplay-area .dice-card-panel :global(.roller){flex:none;margin-bottom:12px}
.gameplay-area .card-view{flex:1 1 0;min-height:0;display:flex;justify-content:center;overflow:hidden}
.gameplay-area .card-view img{width:100%;height:100%;min-height:0;object-fit:contain;object-position:center top}
.gameplay-area .fair-wind-panel .card-view{flex:0 1 auto;width:100%;aspect-ratio:5/7;max-height:calc(100% - 48px)}.fair-wind-notice{text-align:center;font-weight:bold;line-height:1.35}
.gameplay-area .turn-panel:has(.voyage-submissions.compact){box-sizing:border-box;padding:0;gap:0;overflow:hidden}.gameplay-area .turn-panel:has(.voyage-submissions.compact) .card-view{flex:0 1 auto;width:100%;min-height:0;aspect-ratio:5/7}.gameplay-area .turn-panel:has(.voyage-submissions.compact) .card-view img{object-position:center bottom}.gameplay-area .turn-panel:has(.card-view) .voyage-submissions.compact{border-bottom:7px solid #000;box-sizing:border-box}
.voyage-submissions.compact{order:-1;grid-template-columns:repeat(var(--voyage-player-count),minmax(0,1fr));grid-template-rows:1fr;flex:1 0 76px;min-height:76px}.voyage-submissions.compact .voyage-player-name{padding:3px 2px;font-size:13px}.voyage-status{color:#fff;font:normal 12px Arial,sans-serif}.voyage-submissions.compact .submitted-voyage{padding:2px 2px 3px}
@media(max-width:700px){.sidebar{gap:6px}.ship-preview .sheet{max-height:12dvh}}

/* Let upkeep columns reach the panel edge; scroll only when their contents need it. */
.gameplay-area .turn-panel.upkeep-panel{box-sizing:border-box;padding:0;gap:0;overflow:hidden}
.gameplay-area .upkeep-panel .palace-scroll{width:100%;margin:0;flex:1 1 0;display:flex;flex-direction:column}
.gameplay-area .upkeep-panel .palace-closeup{flex:none}
.gameplay-area .helen-source-preview{order:-2;flex:none}
.gameplay-area .helen-outcome,.gameplay-area :global(.helen-look p){position:static!important;width:auto!important;height:auto!important;padding:0!important;margin:12px 0!important;overflow:visible!important;clip-path:none!important;white-space:normal!important;flex:none;font:15px/1.45 Arial,sans-serif}
.gameplay-area .upkeep-panel :global(.palace-upkeep){flex:1 0 auto}

.map-panel{grid-area:board;position:relative;min-width:0;min-height:0;overflow:hidden}
.map-panel > .viewport{position:relative;z-index:0;height:100%;box-sizing:border-box}
.map-expand{position:absolute;z-index:1;top:15px;right:15px;display:grid;place-items:center;width:38px;height:38px;padding:0;border:2px solid var(--rule);background:var(--paper);color:var(--ink);cursor:pointer}
.map-expand:hover{background:#eadfc9}
.map-expand[hidden]{display:none}
.map-expand:focus-visible{outline:3px solid #e99d22;outline-offset:2px}
main.map-expanded{grid-template-rows:minmax(0,1fr)}
.map-expanded .sidebar{grid-row:1}
.map-expanded .status-bar,.map-expanded .deck-area{display:none}main.hide-deck-tray .deck-area{display:none}main.hide-deck-tray .play-area{column-gap:0}
.map-expanded .play-area{grid-row:1;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;grid-template-areas:"board" "hands"}
.gameplay-area :is(.welcome-panel,.handoff-panel) :is(h2,p){position:static!important;width:auto!important;height:auto!important;padding:0!important;margin:12px!important;overflow:visible!important;clip-path:none!important;white-space:normal!important}.gameplay-area .welcome-panel h2{font-size:24px}.gameplay-area .voyage-waiting h2{position:static!important;width:auto!important;height:auto!important;margin:12px!important;overflow:visible!important;clip-path:none!important;white-space:normal!important;text-align:center;font-size:24px}.gameplay-area .handoff-panel .panel-kicker{position:static!important;width:auto!important;height:auto!important;clip-path:none!important;margin:0!important}

/* Align the turn indicator with the gameplay column and extend the decks upward. */
@media(min-width:701px){
  main:not(.map-expanded).has-turn-tracker .status-bar{grid-column:1 / 3;position:relative;z-index:1;margin-right:calc(clamp(64px,8vw,90px) + 38px)}
  main:not(.map-expanded).has-turn-tracker .status-bar :global(.turn-heading){order:-1;width:360px}
  main:not(.map-expanded).has-turn-tracker .sidebar{grid-row:2}
  main:not(.trial-mode):not(.map-expanded).has-turn-tracker .play-area{grid-row:1 / 3;grid-template-rows:42px minmax(0,1fr) auto;grid-template-areas:". decks" "board decks" "hands hands"}
  /* Without island borders the deck tray is 14px narrower. */
  main.hide-island-borders:not(.map-expanded).has-turn-tracker .status-bar{margin-right:calc(clamp(64px,8vw,90px) + 24px)}
  main.hide-deck-tray.hide-deck-tray.hide-deck-tray:not(.map-expanded).has-turn-tracker .status-bar{margin-right:0}
  /* An empty status bar must not leave its row gap above the board. */
  main:not(.map-expanded):not(.trial-mode):not(:has(> .status-bar > *)) .play-area{grid-row:1 / 3}
  main.compact-mode:not(.map-expanded).has-turn-tracker .status-bar{margin-right:calc(clamp(64px,8vw,90px) + 16px)}
  main.compact-mode:not(.trial-mode):not(.map-expanded).has-turn-tracker .play-area{grid-template-rows:42px minmax(0,1fr) auto}
  main.trial-mode.has-turn-tracker .trial-combat-area{grid-row:1 / 3}
  /* Without the turn indicator, the phase bar keeps to the board column and the sidebar rises to the top. */
  main:not(.map-expanded).has-turn-tracker.hide-turn-indicator .status-bar{grid-column:2}
  main:not(.map-expanded).has-turn-tracker.hide-turn-indicator .sidebar{grid-row:1 / 3}
  main.trial-mode .trial-combat-area :global(.combat-layout){grid-template-rows:42px minmax(0,1fr) auto;grid-template-areas:"." "board" "hands"}
  main.trial-mode{grid-template-columns:minmax(240px,300px) minmax(0,1fr) minmax(240px,300px)}
  main.trial-mode .status-bar,main.trial-mode.has-turn-tracker .status-bar{grid-column:2;margin-right:0;z-index:2}
  /* The hand tray spans the whole bottom of the screen; the combatants' boxes and the battlefield sit above it.
     Flattening the combat area lets its board and tray take their own places in this grid. */
  main.trial-mode{grid-template-rows:auto minmax(0,1fr) auto}
  main.trial-mode .trial-combat-area,main.trial-mode .trial-combat-area :global(.trial-shell),main.trial-mode .trial-combat-area :global(.combat-layout){display:contents}
  main.trial-mode .trial-combat-area :global(.combat-layout > :not(.cards-and-ship)){grid-column:2;grid-row:2;min-height:0}
  main.trial-mode .trial-combat-area :global(.cards-and-ship){grid-column:1 / -1;grid-row:3}
  main.trial-mode:not(.map-expanded).has-turn-tracker .trial-sidebar{grid-row:1 / 3}
}
@media(max-width:700px){.status-bar :global(.turn-heading){order:-1}}

/* Join the board and surrounding panels without changing their contents. */
main.compact-mode{gap:0;padding:0}
.compact-mode .play-area,.compact-mode .sidebar{gap:0}
.compact-mode .gameplay-area{border:0}
main.hide-island-borders :is(.viewport,.gameplay-area,.deck-area,.trial-mini-field,.trial-status,.trial-return),main.hide-island-borders :global(:is(.card-tray,.turn-heading,.phase-progress,.allies-view,.trial,.standalone-decks,.standalone-preview)){border:0}
.compact-mode :is(.viewport,.deck-area),.compact-mode :global(.card-tray){border:0}
.compact-mode :is(.sidebar,.deck-area),.compact-mode :global(.card-tray){background:transparent}
.compact-mode :global(.hand-area){justify-content:center}
.compact-mode .status-bar{gap:0}
.compact-mode :is(.gameplay-actions,.gameplay-actions .action-pair){gap:0}
@media(max-width:700px){
  main.compact-mode{padding-bottom:calc(min(42dvh, 330px) + env(safe-area-inset-bottom))}
  .compact-mode .sidebar{left:0;right:0;bottom:env(safe-area-inset-bottom)}
}

.end-screen{position:fixed;inset:0;z-index:500;overflow:auto;display:flex;align-items:center;justify-content:center;padding:clamp(20px,4vw,64px);background:rgba(13,39,43,.96);color:#fcf8e7;box-sizing:border-box}.end-screen-content{width:min(1400px,100%)}.end-screen-ships{display:flex;gap:clamp(12px,2vw,28px);list-style:none;margin:0;padding:0;overflow-x:auto}.end-screen-player{flex:1 0 170px;text-align:center;padding:24px 12px;background:#fcf8e7;color:#273c3b;border-top:8px solid var(--hero-color);box-sizing:border-box}.end-screen-place{display:block;color:var(--hero-color);font-weight:bold;font-size:1.1rem}.end-screen-ship{display:block;width:min(150px,80%);height:130px;object-fit:contain;margin:12px auto}.end-screen-player h2{margin:.4em 0;font-size:clamp(1.1rem,2vw,1.6rem)}.end-screen-player strong{display:block;font-size:2rem}.end-screen-player strong span{font-size:1rem;font-weight:normal}.end-screen-exited{display:block;margin-top:8px;font-size:.85rem}.end-screen-exit{display:block;margin:clamp(20px,3vw,40px) auto 0;padding:12px 32px;border:0;border-radius:0;background:#fcf8e7;color:#273c3b;font:bold 18px Georgia,serif;cursor:pointer}.end-screen-exit:hover{background:#fff}

</style>

{#if helenDragPoint}<img class="hermes-drag-ghost" class:helen-unwilling={state.game?.helenWilling === false} src="/assets/tokens/helen-back.webp" alt="" style:left={`${helenDragPoint.x}px`} style:top={`${helenDragPoint.y}px`}>{/if}


{#if state.game && (state.game.endScreenVisible ?? state.game.phase === 'complete')}
  <section class="end-screen" aria-label="Game standings" aria-live="polite">
    <div class="end-screen-content">
      <ol class="end-screen-ships">
        {#each Object.keys(state.game.players).sort((a,b) => playerFame(state,b) - playerFame(state,a)) as color, index (color)}
          {@const fame=playerFame(state,color)}
          {@const tied=index > 0 && fame === playerFame(state,Object.keys(state.game.players).sort((a,b) => playerFame(state,b) - playerFame(state,a))[index-1])}
          <li class="end-screen-player" style:--hero-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`}>
            <span class="end-screen-place">{tied ? 'Tied' : `#${index + 1}`}</span>
            <img class="end-screen-ship" src={`/assets/tokens/ship-${color === 'orange' ? 'yellow' : color}.webp`} alt="" draggable="false">
            <h2>{heroNames[color] || color}</h2><strong>{fame} <span>fame</span></strong>
            {#if state.game.players[color].exitedBoard}<span class="end-screen-exited">Exited the board</span>{/if}
          </li>
        {/each}
      </ol>
      {#if state.game.phase === 'complete'}<button class="end-screen-exit" onclick={onexit}>Exit to main menu</button>{/if}
    </div>
  </section>
{/if}

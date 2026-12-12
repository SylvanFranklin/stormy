import type { GameView, PlayerColor, PublicGame, RoomAction } from '../contracts.ts';
import { palaceLand } from './palaces.ts';
import { awaitingResponse, fairWindPlayable, voyageCardWindow, voyageFinishing } from './game-state.ts';
import themeSchedules from './theme-schedules.json' with { type: 'json' };

/** The design name of a card path such as `/cards/theme/012-hidden.webp` → `hidden`. */
// The rules ask for card names very often, so each path is read once.
const cardNames = new Map<string, string | null>();
export function themeCardName(path: string | null | undefined): string | null {
  if (typeof path !== 'string') return null;
  let name = cardNames.get(path);
  if (name === undefined) { name = path.match(/\/\d+-([a-z0-9-]+)\.webp$/)?.[1] ?? null; if (cardNames.size < 10_000) cardNames.set(path, name); }
  return name;
}
export const isThemeCard = (path: string | null | undefined, ...names: string[]) => names.includes(themeCardName(path));
type Schedules = Record<string, string[]>;
type ScheduleGame = (GameView & Partial<Pick<PublicGame, 'themeSchedule'>>) | null | undefined;

// Keep this list in sync with the checked entries in web/THEME-CARDS.md.
// Untimely Loss is no longer in data/themes.csv; its implementation is retained in case the card returns.
// Begging Off cancels both dice and alliance-card attempts before payment; the attempting player loads their gifts and continues to Helen.
// Master Shipwork is staged during Paris setup and automatically gives every voyage card priority zero. Repair timing is available at a palace.
// Dice modifiers wrap between die faces one and six; the roll controls indicate the selected direction. Kothar and Kinyras support both Oracle draws and dice rerolls.
export function hermesDestinationAvailable(moves: Record<string, string>, id: string, palaceId: string) {
  return !Object.entries(moves).some(([otherId, destination]) => otherId !== id && destination === palaceId);
}
// A Caution to All waits for all other players to finish their simultaneous private Helen looks, showing the card and pending players to its player.
// Dioskouroi grants a voyage bonus or reduces its player’s real storm result by two.
// Night Attack is played after hospitality gifts are drawn, before the Helen step; it ignores palace defenders.
// Doldrums lasts for the rest of the current turn and suppresses storm movement and effects.
// Inside Information shows the played card and step instructions in the gameplay preview, then enlarges the selected revealed hand card; Oracle actions stay hidden during selection.
// Begging Off is offered to its other holders in a response window before an alliance attempt resolves. The response view previews and names the targeted palace.
// Man Overboard is offered for each affected hero in the solo storm response, or selects a storm target on the board; it discards an expert or adds one storm token when they have none.
// Before storm movement, the response window is shown to holders of Divine Patroness or Storm Reverses; solo play controls each responding hero.
// Shifting Wind is available between voyages or at the final voyage handoff, never during a storm response.
// Hidden selects any palace in a Voyage card window (before week 1 or between weeks), or is played by a challenged hero to avoid trial combat at sea without using the challenger's one challenge.
// Fair Wind, played before week 1 or between weeks, resolves the rest of its player's voyage before the next priority round; other players see the played card during that voyage, palace arrival passes automatically to the remaining players, and storm protection ends with that player’s voyage.
// Will of Zeus cancels pending Theme Cards and modifies dice; eligible holders respond before resolution, and canceled players acknowledge the result.
// Divine Patroness offers movement distance buttons directly and can modify a die.
const implemented = new Set(['begging-off', 'famine-relief', 'military-aid', 'knowledge-sharing', 'international-style', 'dioskouroi', 'untimely-loss', 'will-of-zeus', 'man-overboard', 'trickery', 'inside-information', 'master-shipwork', 'bird-omen', 'fair-wind-and-smooth-seas', 'doldrums', 'shifting-wind', 'storm-reverses', 'rumors', 'a-caution-to-all', 'diplomatic-marriage', 'night-attack', 'leviathan', 'intercept', 'divine-patroness', 'news-from-teukros', 'kothar', 'kinyras', 'sea-peoples-raid', 'desertion', 'sea-god', 'repairs-at-sea', 'hidden', 'switching-sides']);

export function isThemeImplemented(path: unknown) {
  const match = typeof path === 'string' && path.match(/^\/cards\/theme\/\d+-([a-z0-9-]+)\.webp$/);
  return !!match && implemented.has(match[1]);
}

// Leviathan highlights only for the active hero during an available Voyage card window with a deep-water target, including the circle beneath the printed storm; selecting a target plays it.
// Pirate Ally can cancel an Intercept launched from a pirate hideout, Tyre, or Awarna in the Theme response window.
// Before an Intercept damage roll, the target sees the card and whether pirates (including Tyre and Awarna) or the initiating hero’s ally intercepted them.
// Intercept adds source rank and subtracts aboard Sea Peoples. The current trader can also play it during upkeep trade.
// Switching Sides rolls 2d6 before a Sack Palace roll; up to that many defending Sea Peoples count for the attacker instead of the defender in that roll.
// Partial cards are playable, but remain unchecked until every stated effect works.
export function isThemePlayable(path: string | null | undefined) {
  return isThemeImplemented(path) || /^\/cards\/theme\/\d+-(intercept|kothar|kinyras|will-of-zeus|divine-patroness|hermes|begging-off)\.webp$/.test(path || '');
}

/** The active hero's window for Voyage cards: before week 1, or between weeks. */
const voyageWindow = (game: ScheduleGame) => game?.themeSchedule === 'voyage' && voyageCardWindow(game);

// Alliance commodity cards add their categories to the diplomacy payment area; ship and neighboring ally gifts are selected together before rolling. Military Aid also accepts Sea Peoples, worth two fame each for that attempt.
// News from Teukros selects one Sea Peoples token from the ship or a neighboring ally using the shared payment area.
// These cards refer to resources at adjacent allies.
export function usesAdjacentAllies(path: string | null | undefined) {
  return /^\/cards\/theme\/\d+-(?:famine-relief|military-aid|knowledge-sharing|international-style|sea-peoples-raid|news-from-teukros)\.webp$/.test(path || '');
}

// Show the schedule on each alternative effect's play button.
export function scheduleLabel(schedule: string) {
  return schedule.replace(/(^|-)([a-z])/g, (_, separator, letter) => (separator ? '-' : '') + letter.toUpperCase());
}

/** The played Fair Wind card displayed to other players during its priority voyage. */
export function fairWindDisplay(game: GameView | null | undefined, viewer: string) {
  if (!game || game.activePlayer === viewer || !(game.phase === 'voyage' && (game.voyageStage === 'inter-voyage' || game.voyageStage === 'fair-wind'))) return null;
  const player=game.players?.[game.activePlayer];
  if (!player?.fairWind) return null;
  return { player: game.activePlayer, path: player.fairWindCard || '/cards/theme/020-fair-wind-and-smooth-seas.webp' };
}

/** A real storm (not Leviathan or Intercept) still awaiting its roll or result. */
const manOverboardEncounter = (encounter: GameView['stormEncounter']) => !!encounter && !encounter.source && ['roll','result'].includes(encounter.stage);
const themeStormGroup = (game: ScheduleGame) => !!game?.stormGroup?.leviathan || !!game?.stormGroup?.intercept;
export function manOverboardTargets(game: ScheduleGame): PlayerColor[] {
  if (game?.stormGroup) {
    if (game.stormGroup.stage!=='preparing' || themeStormGroup(game)) return [];
    return Object.entries(game.stormGroup.players || {}).filter(([,encounter])=>manOverboardEncounter(encounter)).map(([color])=>color as PlayerColor);
  }
  return manOverboardEncounter(game?.stormEncounter) ? [game.activePlayer] : [];
}

const isResponseAction = (action: Partial<RoomAction> | null | undefined, passType: string, card: string) =>
  action?.type === passType || (action?.type === 'play-theme' && isThemeCard(action.path, card));
export function isBeggingResponseAction(game: ScheduleGame, player: string, action: Partial<RoomAction>) {
  return awaitingResponse(game?.beggingResponse, player) && isResponseAction(action, 'pass-begging-response', 'begging-off');
}
// A responding hero can act even when another hero is sailing.
export function isStormResponseAction(game: ScheduleGame, player: string, action: Partial<RoomAction>) {
  if (game?.stormResponse?.playedCard) return game.stormResponse.playedCard.player === player && action?.type === 'continue-storm-card';
  return awaitingResponse(game?.stormResponse, player) && (isResponseAction(action, 'pass-storm-response', 'storm-reverses') || action?.type === 'play-divine-patroness' && isThemeCard(action.path, 'divine-patroness'));
}

// Storm response cards are shown to every player before the player continues to resolve them.
// Multiplayer dice-card holders must pass before the roll continues.
// A dice response window lasts while the roll is awaiting its next resolution step.
// Automatic alliance card successes have no roll and do not open this window.
export function diceScheduleAvailable(game: ScheduleGame) {
  if (!game) return false;
  // Simple trial combat: dice cards change either hero's roll until both confirm.
  if (game.trialMeeting) return !!game.trialMeeting.simple && !game.trialMeeting.simple.result;
  if (game.stormGroup) return game.stormGroup.stage === 'preparing' && Object.values(game.stormGroup.players || {}).some(encounter => encounter.stage === 'result' && encounter.roll);
  if (game.stormEncounter) return game.stormEncounter.stage === 'result' && !!game.stormEncounter.roll;
  if (game.phase !== 'hospitality' || game.encounterStep !== 'hosting') return false;
  if (game.palaceChoice === 'diplomacy') return !!game.diplomacy?.roll && !game.diplomacy.heroGiftsDrawn;
  if (game.palaceChoice === 'sack') return !!game.sack?.roll && !game.sack.loading && !game.sack.giftsDrawn;
  const encounter = game.encounter;
  return game.palaceChoice === 'hospitality' && (encounter?.hostageStage === 'result' && !!encounter.hostageRoll || encounter?.waylaidStage === 'result' && !!encounter.waylaidRoll || !!encounter?.drawPending && !!(encounter.contestRoll || encounter.warriorPoetRoll));
}

// Sack Palace cards are timed before the attack roll, while the choice is active.
export function sackPalaceScheduleAvailable(game: ScheduleGame) {
  return !!game && !game.stormEncounter && !game.stormGroup && game.phase === 'hospitality' && game.encounterStep === 'hosting' && game.palaceChoice === 'sack' && !!game.sack && !game.sack.roll;
}

// Palace geography is shared with alliance and board rules.
export function hermesRegions(path: string | null | undefined) {
  if (path === '/cards/theme/037-hermes.webp') return ['cyprus-north','cyprus-south','syria','hatti'];
  if (path === '/cards/theme/038-hermes.webp') return ['egypt','philistia','phoenicia'];
  return null;
}

export function oracleDrawRegions(path: string | null | undefined) {
  if (isThemeCard(path, 'kothar')) return ['cyprus-north','cyprus-south','phoenicia','egypt'];
  if (isThemeCard(path, 'kinyras')) return ['cyprus-north','cyprus-south','hatti','syria'];
  return null;
}
export function regionalOracleDrawAvailable(path: string, game: ScheduleGame) {
  const region=palaceLand(game?.palaceId);
  return game?.phase === 'hospitality' && game.encounterStep === 'oracle' && !game.helenLook && !game.stormEncounter && !game.stormGroup && !!oracleDrawRegions(path)?.includes(region);
}

// Shifting Wind is played before week 1, between weeks, or at the final voyage handoff.
export function shiftingWindAvailable(game: ScheduleGame) {
  return !!game && !game.stormResponse && !game.stormEncounter && !game.stormGroup && !game.interceptPlunder && (game.phase === 'voyage' && game.voyageStage === 'inter-voyage' || voyageFinishing(game));
}

export function themeScheduleAvailable(path: string, game: ScheduleGame, schedules: Schedules) {
  const options = schedules[path] || [], name = themeCardName(path);
  if (name === 'repairs-at-sea') return !game?.seaRepair && shiftingWindAvailable(game) && !!game?.players?.[game.activePlayer]?.cargo?.some(gift => gift.kind === 'damage' && gift.slot);
  if (name === 'shifting-wind') return shiftingWindAvailable(game);
  if (name === 'hidden') return voyageWindow(game);
  if (name === 'doldrums') return voyageWindow(game) && !game.doldrums;
  if (name === 'fair-wind-and-smooth-seas') return voyageWindow(game) && fairWindPlayable(game, game.activePlayer);
  if (name === 'intercept') return game?.themeSchedule === 'voyage' || game?.themeSchedule === 'trade';
  if (name === 'storm-reverses') return !!game?.stormResponse;
  if (name === 'begging-off') return !!game?.beggingResponse;
  if (name === 'divine-patroness' && game?.themeSchedule === 'voyage' && game?.doldrums) return diceScheduleAvailable(game);
  if (name === 'night-attack') return game?.themeSchedule === 'hospitality' && game?.encounter?.name !== 'Ambush' && (game?.encounter?.name !== 'Elite Merchant' || game.encounter.eliteMerchant?.complete) && (game?.encounter?.name !== "Kothar's Gift" || game.encounter.kotharsGiftComplete) && (game?.encounter?.name !== 'Harbor Market' || game.encounter.market?.complete) && !game?.sackedPalaces?.[game?.palaceId]?.length && !game?.helenLook && !game?.stormEncounter && !game?.stormGroup;
  if (name === 'man-overboard') return game?.stormGroup ? game.stormGroup.stage === 'preparing' && !themeStormGroup(game) && Object.values(game.stormGroup.players || {}).some(manOverboardEncounter) : manOverboardEncounter(game?.stormEncounter);
  if (name === 'sea-god') return !game?.stormEncounter?.source && ['roll','result'].includes(game?.stormEncounter?.stage) && (!game?.stormGroup || game.stormGroup.stage === 'preparing');
  if (oracleDrawRegions(path)) return regionalOracleDrawAvailable(path,game) || diceScheduleAvailable(game);
  if (name === 'dioskouroi') return voyageWindow(game) || game?.themeSchedule === 'storm-resolution' && !game?.stormEncounter?.source && ['roll','result'].includes(game?.stormEncounter?.stage) && (!game?.stormGroup || game.stormGroup.stage === 'preparing' && !themeStormGroup(game));
  return options.includes('dice') && diceScheduleAvailable(game) || options.includes('sack-palace') && sackPalaceScheduleAvailable(game) || options.includes(game?.themeSchedule);
}

// Highlight these timing windows even when the associated effect is unfinished.
export function highlightedThemeSchedule(path: string, game: ScheduleGame, schedules: Schedules, viewer: string) {
  const options = schedules[path] || [], name = themeCardName(path);
  if (name === 'shifting-wind') return shiftingWindAvailable(game) ? 'voyage' : null;
  if (name === 'will-of-zeus' && !game?.zeusResponse?.acknowledgment && awaitingResponse(game?.zeusResponse, viewer)) return 'theme';
  if (name === 'hidden' && themeScheduleAvailable(path,game,schedules)) return game.themeSchedule;
  if (name === 'storm-reverses') return awaitingResponse(game?.stormResponse, viewer) ? 'voyage' : null;
  if (name === 'divine-patroness' && awaitingResponse(game?.stormResponse, viewer)) return game?.doldrums ? null : 'voyage';
  if (name === 'begging-off') return awaitingResponse(game?.beggingResponse, viewer) ? 'diplomacy' : null;
  if (name === 'night-attack' && options.includes('hospitality') && themeScheduleAvailable(path,game,schedules)) return 'hospitality';
  if (options.includes('dice') && diceScheduleAvailable(game)) return 'dice';
  if (options.includes('oracle') && game?.themeSchedule === 'oracle' && !game.helenLook && themeScheduleAvailable(path,game,schedules)) return 'oracle';
  if (themeStormGroup(game)) return null;
  if (name === 'divine-patroness' && game?.doldrums) return null;
  if (['doldrums','fair-wind-and-smooth-seas','dioskouroi'].includes(name) && game?.themeSchedule === 'voyage' && !themeScheduleAvailable(path,game,schedules)) return null;
  if (options.includes('sack-palace') && sackPalaceScheduleAvailable(game)) return 'sack-palace';
  return ['voyage', 'storm-resolution', 'trade'].includes(game?.themeSchedule) && options.includes(game.themeSchedule) ? game.themeSchedule : null;
}

export const themeScheduleOptions: Schedules = themeSchedules;

/**
 * Compact numeric views of a room for learning agents (see rl/SPEC.md).
 *
 * encodeState(room, seat): what that seat may see (roomView rules), as a fixed-length Float32Array.
 * encodeAction(room, seat, action): one candidate action as a fixed-length Float32Array.
 * Seats are relative to the actor: index 0 is the actor, then the next seats in seat order.
 * Vocabularies are fixed lists in this file, so a trained model keeps its meaning; unknown names map to nothing.
 */
import type { Gift, HelenToken, PlayerColor, Room, RoomAction } from '../contracts.ts';
import { palaces } from '../src/palaces.ts';
import { publicFame, HELEN_FAME } from '../src/fame.ts';
import { catalogGift, giftCatalog, giftFace, giftFame } from '../src/gift-stacks.ts';
import { boardSize } from '../src/board-sites.ts';
import { playerHasTurn } from '../src/game-state.ts';
import { beliefs, type HelenMemory } from '../src/bot-helen.ts';
import voyageData from '../src/voyage-data.json' with { type: 'json' };
import grid from '../src/board-grid.json' with { type: 'json' };

// ---------- Fixed vocabularies ----------
export const ACTION_TYPES: string[] = [
  'pick-hero', 'begin-game', 'finish-starting-cargo', 'play-starting-master-shipwork', 'finish-helen-year',
  'finish-upkeep', 'answer-upkeep-trade', 'cancel-upkeep-trade', 'propose-upkeep-trade', 'move-all-upkeep-gifts', 'move-upkeep-gift', 'flip-upkeep-gift', 'trade-upkeep-gift',
  'accept-handoff', 'commit-voyage', 'play-voyage', 'rotate-voyage', 'discard-voyage', 'move-ship', 'choose-storm-order',
  'finish-pre-voyage', 'finish-inter-voyage', 'skip-inter-voyage', 'finish-voyage', 'draw-arrival-themes',
  'continue-zeus-cancellation', 'pass-zeus-response', 'pass-dice-response', 'pass-solo-storm-response', 'pass-storm-response', 'pass-begging-response', 'continue-storm-card',
  'roll-storm', 'advance-storm', 'finish-storm-cargo', 'finish-shipwreck', 'finish-storm', 'finish-storm-arrival', 'choose-sea-god-palace',
  'finish-sea-repair', 'select-sea-repair', 'repair-ship', 'repair-with-rope', 'draw-repair-delay',
  'transfer-cargo', 'move-cargo', 'flip-cargo', 'stack-gifts', 'split-gift', 'auto-merge-gifts', 'finish-intercept-plunder',
  'choose-palace-action', 'draw-hospitality', 'resolve-hospitality', 'draw-hospitality-gifts', 'roll-warrior-poet', 'choose-hostage', 'pay-hostage', 'apply-hostage-damage',
  'roll-waylaid', 'apply-waylaid-damage', 'dedicate-gift', 'choose-useful-contact', 'choose-kothars-gift', 'use-asaminthos', 'finish-elite-merchant', 'exchange-elite-merchant',
  'depart-port', 'finish-loading-gifts', 'finish-hospitality',
  'roll-diplomacy', 'pay-alliance-card', 'undo-alliance-payment', 'finish-diplomacy',
  'roll-sack', 'draw-sack-gifts', 'load-sack-damage', 'leave-sack-sea-peoples', 'reclaim-sack-sea-peoples', 'finish-sack',
  'choose-oracle', 'look-at-helen', 'finish-helen-look', 'select-escape-helen', 'use-fugitive-diviner', 'redeem-phantom', 'swap-helens',
  'finish-helen', 'finish-helen-and-continue', 'finish-encounter', 'next-turn',
  'trial-meeting-choice', 'trial-challenge-response', 'trial-play', 'trial-pass', 'trial-done', 'trial-continue', 'trial-take-spoil', 'trial-finish-spoils',
  'play-theme', 'discard-excess-theme', 'discard-excess-themes', 'cancel-with-zeus', 'cancel-with-pirate-ally', 'play-dice-theme', 'play-divine-patroness',
  'play-man-overboard', 'play-intercept', 'play-leviathan', 'play-inside-information', 'take-inside-information', 'play-trickery', 'play-desertion',
  'play-untimely-loss', 'play-news-from-teukros', 'play-bird-omen', 'play-hermes', 'play-sea-peoples-raid',
  'other',
];
export const THEME_NAMES = ['begging-off', 'a-caution-to-all', 'famine-relief', 'military-aid', 'diplomatic-marriage', 'knowledge-sharing', 'international-style',
  'night-attack', 'sea-peoples-raid', 'desertion', 'doldrums', 'shifting-wind', 'fair-wind-and-smooth-seas', 'dioskouroi', 'leviathan', 'intercept', 'hidden',
  'will-of-zeus', 'kothar', 'kinyras', 'sea-god', 'divine-patroness', 'storm-reverses', 'man-overboard', 'master-shipwork', 'trickery', 'inside-information',
  'bird-omen', 'rumors', 'news-from-teukros', 'switching-sides', 'repairs-at-sea', 'untimely-loss', 'hermes'];
export const COMBAT_NAMES = ['cheap-shot', 'disarm', 'epic-taunt', 'divine-mist', 'deflect', 'first-strike', 'compare-lineage', 'new-weapon', 'sweat-blinded',
  'vicious-thrust', 'savage-slash', 'knife-in-ribs', 'bloodlust', 'time-out', 'stunned', 'crushing-blow', 'boastful-prayer', 'hurl-spear', 'all-out-defense',
  'huge-rock', 'truce-broken', 'bulwark-of-the-achaeans', 'zeus-balance', 'greaves', 'massive-boulder', 'divine-aid', 'nightfall-draw', 'lion-s-fury'];
export const HOSPITALITY_NAMES = ['expert-healer', 'chief-herald', 'expert-helmsman', 'master-archer', 'master-navigator', 'famous-singer', 'fugitive-diviner', 'ambush',
  'asaminthos', 'contest', 'elite-merchant', 'favorable-omen', 'gift-to-the-gods', 'great-harvest', 'harbor-market', 'hostage', 'kinnaru-s-gift', 'kothar-s-gift',
  'micrologos', 'nepenthe', 'new-ship', 'old-windbag', 'pirate-ally', 'queen-of-heaven', 'queen-s-mercy', 'rumors-of-helen', 'sea-god-festival', 'storm-god-festival',
  'supply-shortage', 'useful-contact', 'warrior-poet', 'waylaid', 'wise-elder', 'wrath-of-baal'];
export const HELEN_YEAR_NAMES = ['summer', 'autumn', 'winter', 'spring', 'willing', 'unwilling', 'escape-1', 'escape-2', 'escape-3', 'escape-4', 'pleisthenes', 'agauos', 'hermes'];
export const EXPERT_NAMES = ['Expert Healer', 'Famous Singer', 'Master Archer', 'Chief Herald', 'Expert Helmsman', 'Fugitive Diviner', 'Master Navigator'];
const COLORS: PlayerColor[] = ['blue', 'red', 'green', 'yellow', 'purple', 'olive', 'wine'];
const PHASES = ['welcome', 'paris', 'helen-year', 'upkeep', 'handoff', 'voyage', 'hospitality', 'end', 'encounter-wait', 'complete'];
const VOYAGE_STAGES = ['select', 'resolve', 'fair-wind', 'inter-voyage'];
const ENCOUNTER_STEPS = ['hosting', 'arrival', 'oracle', 'helen', 'repair'];
const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
const STORM_STAGES = ['roll', 'result', 'sea-god', 'cargo', 'ready', 'waiting', 'dropped', 'wrecked', 'sweeping', 'sweep-drop', 'sweep-choice', 'arrival', 'shipwreck'];
const GROUP_STAGES = ['preparing', 'sweeping', 'choosing', 'complete'];
const MEETING_STAGES = ['choice', 'challenge', 'combat', 'spoils', 'lineage'];
const LOOK_SOURCES = ['ship', 'ally', 'escape', 'hospitality-rumors', 'intercept', 'leviathan', 'caution', 'oracle'];
const HELEN_CASES = ['both', 'ship', 'palace', 'neither'];
const CHOICES = ['stay-outside', 'hospitality', 'diplomacy', 'sack', 'yes', 'no', 'accept', 'decline', 'hidden', 'look', 'theme', 'cancel', 'gifts', 'damage',
  'themes', 'helens', 'draw', 'before', 'after', 'stored', 'circulating', 'take', 'dump'];
const SLOTS = ['gift-1', 'gift-2', 'gift-3', 'gift-4', 'gift-5', 'gift-6', 'gift-7', 'gift-8'];
const WEIGHTS = ['light', 'medium', 'heavy'];
const DECKS = ['theme', 'hospitality', 'helen-year', 'voyage-winter', 'voyage-spring', 'voyage-summer', 'voyage-autumn', 'gifts', 'experts', 'combat'];

const index = (list: string[]) => new Map(list.map((name, i) => [name, i]));
const TYPE_INDEX = index(ACTION_TYPES), THEME_INDEX = index(THEME_NAMES), COMBAT_INDEX = index(COMBAT_NAMES), HOSP_INDEX = index(HOSPITALITY_NAMES);
const YEAR_INDEX = index(HELEN_YEAR_NAMES), EXPERT_INDEX = index(EXPERT_NAMES), COLOR_INDEX = index(COLORS), PHASE_INDEX = index(PHASES);
const STAGE_INDEX = index(VOYAGE_STAGES), STEP_INDEX = index(ENCOUNTER_STEPS), SEASON_INDEX = index(SEASONS), STORM_INDEX = index(STORM_STAGES);
const GROUP_INDEX = index(GROUP_STAGES), MEETING_INDEX = index(MEETING_STAGES), LOOK_INDEX = index(LOOK_SOURCES), CASE_INDEX = index(HELEN_CASES);
const CHOICE_INDEX = index(CHOICES), SLOT_INDEX = index(SLOTS), WEIGHT_INDEX = index(WEIGHTS);
const PALACE_INDEX = index(palaces.map(palace => palace.id));
const NP = palaces.length;
/** Grid node id -> palace index, and node id -> normalized position. */
const NODE_PALACE = new Map(palaces.map((palace, i) => [palace.node, i]));
const NODE_POS = new Map(grid.nodes.map(node => [node.id, [node.x / boardSize.width, node.y / boardSize.height]]));
/** Palace pixel position key -> palace index (board gifts and ships sit exactly on the palace). */
const posKey = (x: number, y: number) => Math.round(x) * 100000 + Math.round(y);
const PALACE_AT = new Map(palaces.map((palace, i) => [posKey(palace.x, palace.y), i]));
const palaceAt = (pos: {x: number; y: number} | undefined | null) => pos && typeof pos.x === 'number' ? PALACE_AT.get(posKey(pos.x * boardSize.width, pos.y * boardSize.height)) : undefined;

/** Card slug from a path such as /cards/theme/012-hidden.webp (cached). */
const slugs = new Map<string, string>();
function slug(path: unknown): string {
  if (typeof path !== 'string') return '';
  let s = slugs.get(path);
  if (s === undefined) { s = path.match(/\/\d+-([a-z0-9-]+)\.webp$/)?.[1] ?? ''; if (slugs.size < 20000) slugs.set(path, s); }
  return s;
}
const VOYAGE = voyageData as unknown as Record<string, {season: string; priority: number; winds: number[]; storm: boolean}>;
/** Voyage card number (0..63) from a path /cards/voyage/001-winter-01.webp or a card id. */
function voyageIndex(value: unknown): number {
  if (typeof value !== 'string') return -1;
  const m = value.match(/(\d+)-(winter|spring|summer|autumn)/);
  if (m) return Number(m[1]) - 1;
  return VOYAGE[value] ? Number(value) : -1;
}
const VOYAGE_FEATURES = 4 + 1 + 9 + 1;
function writeVoyage(out: Float32Array, at: number, card: number) {
  const data = VOYAGE[String(card)];
  if (!data) return;
  const s = SEASON_INDEX.get(data.season); if (s !== undefined) out[at + s] = 1;
  out[at + 4] = data.priority / 16;
  for (let i = 0; i < 9; i++) out[at + 5 + i] = (data.winds[i] || 0) / 8;
  out[at + 14] = data.storm ? 1 : 0;
}

// ---------- State layout ----------
let size = 0;
const block = (n: number) => { const at = size; size += n; return at; };
const S = {
  phase: block(PHASES.length + 1), stage: block(VOYAGE_STAGES.length + 1), step: block(ENCOUNTER_STEPS.length + 1), round: block(2), season: block(4),
  scalars: block(8), heroSelection: block(1 + 4 + 7),
  active: block(4), responding: block(4), deciding: block(1),
  responses: block(5 * 2 + 1), zeusCard: block(THEME_NAMES.length),
  storm: block(STORM_STAGES.length + 6), group: block(GROUP_STAGES.length + STORM_STAGES.length + 2),
  upkeep: block(6), look: block(LOOK_SOURCES.length + 4), year: block(HELEN_YEAR_NAMES.length + 3 + HELEN_CASES.length),
  encounter: block(HOSPITALITY_NAMES.length + 12), palaceHere: block(NP + 1), diplomacy: block(12), sack: block(12), oracle: block(8),
  meeting: block(MEETING_STAGES.length + 4 + 4), trial: block(16 + 2 * COMBAT_NAMES.length + COMBAT_NAMES.length),
  inside: block(3 + THEME_NAMES.length), misc: block(6),
  // Memory of the current season's voyage cards already played (public): count, storms, mean winds.
  voyageSeen: block(2 + 9),
  players: 0, own: 0, palaces: 0, decks: 0, discard: 0,
};
const PLAYER = 7 + 2 + NP + 12 + SLOTS.length * 4 + 4 + EXPERT_NAMES.length + 4 + 4 + 20 + VOYAGE_FEATURES + 4;
S.players = block(4 * PLAYER);
const MAX_VOYAGE_HAND = 6;
S.own = block(THEME_NAMES.length + 1 + MAX_VOYAGE_HAND * VOYAGE_FEATURES + 1 + VOYAGE_FEATURES + 6);
// rank, hidden, allies (4), sackers (4), visitors (4), gifts (3), Helen token (4), seats that looked at it (4), seats whose last palace it is (4).
const PALACE = 2 + 4 + 4 + 4 + 3 + 4 + 4 + 4;
S.palaces = block(NP * PALACE);
S.decks = block(DECKS.length * 2);
S.discard = block(THEME_NAMES.length);
export const STATE_DIM = size;
export const STATE_LAYOUT = {...S, PLAYER, PALACE};

const clip = (v: number, lo = -2, hi = 2) => v < lo ? lo : v > hi ? hi : v;
const hot = (out: Float32Array, at: number, map: Map<string, number>, key: unknown, other = -1) => {
  const i = map.get(key as string);
  if (i !== undefined) out[at + i] = 1; else if (other >= 0 && key != null) out[at + other] = 1;
};

const seatHelenMemory = (room: Room, seatIndex: number) => (room.lobby?.seats[seatIndex]?.botMemory as {helen?: HelenMemory} | undefined)?.helen;
/** What the seat believes of each Helen token: what it was shown, followed through public moves, plus deductions (only one is real). */
function helenBeliefs(room: Room, seatIndex: number): Map<string, string> {
  return room.game ? beliefs(room.game, seatHelenMemory(room, seatIndex), 2) : new Map();
}
/** What the seat knows of a Helen token: 1 real, -1 phantom, 0 unknown. */
function helenKnown(room: Room, seatIndex: number, token: HelenToken, known = helenBeliefs(room, seatIndex)): number {
  if (token.owner && token.faceUp) return token.identity === 'helen' ? 1 : -1;
  const identity = known.get(token.id);
  return identity === 'helen' ? 1 : identity ? -1 : 0;
}

function countGifts(gift: Gift): number { return gift.components ? gift.components.reduce((n, part) => n + countGifts(part), 0) : 1; }
function expertIndex(gift: Gift): number | undefined {
  return EXPERT_INDEX.get(gift.name || '') ?? EXPERT_INDEX.get(catalogGift(gift)?.names?.front || '');
}
const EXPERT_FRONT = new Map<string, number>();
function expertOf(gift: Gift): number | undefined {
  let i = EXPERT_FRONT.get(gift.front);
  if (i === undefined) { i = expertIndex(gift) ?? EXPERT_NAMES.findIndex(name => gift.front?.includes(name.toLowerCase().replace(/ /g, '-'))); EXPERT_FRONT.set(gift.front, i); }
  return i >= 0 ? i : undefined;
}

/** The fixed-length view of the room for the seat at seatIndex. out: optional buffer to fill (zeroed here). */
export function encodeState(room: Room, seatIndex: number, out = new Float32Array(STATE_DIM)): Float32Array {
  out.fill(0);
  const game = room.game, seats = room.lobby?.seats || [];
  const n = seats.length || 1;
  const rel = (color: string | null | undefined) => { for (let i = 0; i < n; i++) if (seats[i].color === color) return (i - seatIndex + n) % n; return -1; };
  const color = seats[seatIndex]?.color;
  const selection = room.lobby?.heroSelection;
  if (selection) {
    out[S.heroSelection] = 1;
    const picker = selection.order?.[selection.picks?.filter(Boolean).length ?? 0];
    if (picker !== undefined) out[S.heroSelection + 1 + ((picker - seatIndex + n) % n)] = 1;
    for (const pick of selection.picks || []) if (pick) hot(out, S.heroSelection + 5, COLOR_INDEX, pick);
  }
  if (!game) { out[S.phase + PHASES.length] = 1; return out; }
  hot(out, S.phase, PHASE_INDEX, game.phase, PHASES.length);
  hot(out, S.stage, STAGE_INDEX, game.voyageStage, VOYAGE_STAGES.length);
  hot(out, S.step, STEP_INDEX, game.encounterStep, ENCOUNTER_STEPS.length);
  if (game.roundPhase === 'voyage') out[S.round] = 1; else if (game.roundPhase === 'encounter') out[S.round + 1] = 1;
  hot(out, S.season, SEASON_INDEX, game.season);
  const sc = S.scalars;
  out[sc] = (game.turn || 0) / 12; out[sc + 1] = (game.voyagePlay || 0) / 4; out[sc + 2] = game.doldrums ? 1 : 0; out[sc + 3] = game.shiftingWind ? 1 : 0;
  out[sc + 4] = game.preVoyage ? 1 : 0; out[sc + 5] = game.helenWilling ? 1 : 0; out[sc + 6] = game.arrivalDrawsPending ? 1 : 0; out[sc + 7] = game.endScreenVisible ? 1 : 0;
  const active = rel(game.activePlayer); if (active >= 0) out[S.active + active] = 1;

  // Response windows: open, and waiting on this seat.
  const windows = [game.zeusResponse, game.stormResponse, game.beggingResponse, game.diceResponse, game.soloStormResponse];
  for (let w = 0; w < 5; w++) {
    const win = windows[w];
    if (!win) continue;
    out[S.responses + 2 * w] = 1;
    if (win.players.includes(color as PlayerColor) && !win.passed.includes(color as PlayerColor)) out[S.responses + 2 * w + 1] = 1;
  }
  if (game.stormResponse?.playedCard) out[S.responses + 10] = 1;
  if (game.zeusResponse) hot(out, S.zeusCard, THEME_INDEX, slug(game.zeusResponse.card));
  let responder = -1;
  for (const win of windows) if (win && responder < 0) { const next = win.players.find(c => !win.passed.includes(c)); if (next) responder = rel(next); }
  if (responder >= 0) out[S.responding + responder] = 1;

  // Storms.
  const group = game.stormGroup;
  const storm = group ? group.players[color as string] : game.stormEncounter;
  if (storm) {
    hot(out, S.storm, STORM_INDEX, storm.stage);
    const st = S.storm + STORM_STAGES.length;
    out[st] = 1; out[st + 1] = clip((storm.roll?.total ?? 0) / 12); out[st + 2] = (storm.tokens?.length || 0) / 4;
    out[st + 3] = clip((storm.modifier?.value ?? 0) / 4); out[st + 4] = (storm.sweepRemaining || 0) / 4; out[st + 5] = storm.willShipwreck ? 1 : 0;
  }
  if (group) {
    hot(out, S.group, GROUP_INDEX, group.stage);
    const own = group.players[color as string];
    if (own) hot(out, S.group + GROUP_STAGES.length, STORM_INDEX, own.stage);
    out[S.group + GROUP_STAGES.length + STORM_STAGES.length] = group.order.length / 4;
    out[S.group + GROUP_STAGES.length + STORM_STAGES.length + 1] = group.leviathan || group.intercept ? 1 : 0;
  }

  // Upkeep.
  const upkeep = game.upkeep;
  if (upkeep && game.phase === 'upkeep') {
    out[S.upkeep] = upkeep.stage === 'trade' ? 1 : 0.5;
    out[S.upkeep + 1] = upkeep.offer?.to === color ? 1 : 0;
    out[S.upkeep + 2] = upkeep.offer?.from === color ? 1 : 0;
    out[S.upkeep + 3] = (upkeep.palaces?.length || 0) / 8;
    out[S.upkeep + 4] = upkeep.ready?.includes(color as PlayerColor) ? 1 : 0;
    out[S.upkeep + 5] = upkeep.traders?.[upkeep.trader ?? 0] === color ? 1 : 0;
  }

  // Helen look and the Helen year.
  const look = game.helenLook;
  if (look) {
    hot(out, S.look, LOOK_INDEX, look.source);
    const lk = S.look + LOOK_SOURCES.length;
    out[lk] = 1; out[lk + 1] = (look.player || game.activePlayer) === color ? 1 : 0; out[lk + 2] = (look.remaining || 0) / 3;
    out[lk + 3] = look.cautionPlayers?.[color as PlayerColor] ? 1 : 0;
  }
  hot(out, S.year, YEAR_INDEX, slug(game.helenYearCard));
  const yr = S.year + HELEN_YEAR_NAMES.length;
  out[yr] = game.helenYearReady?.includes(color as PlayerColor) ? 1 : 0; out[yr + 1] = game.helenPending ? 1 : 0; out[yr + 2] = game.helenRedeemed ? 1 : 0;
  hot(out, yr + 3, CASE_INDEX, game.helenCase);

  // Hospitality encounter.
  const enc = game.encounter;
  if (enc) {
    hot(out, S.encounter, HOSP_INDEX, slug(enc.path));
    const e = S.encounter + HOSPITALITY_NAMES.length;
    out[e] = 1; out[e + 1] = (enc.rank || 0) / 4; out[e + 2] = (enc.requested ?? 0) / 8; out[e + 3] = (enc.drawn ?? 0) / 8;
    out[e + 4] = enc.needsValue ? 1 : 0; out[e + 5] = enc.drawPending ? 1 : 0; out[e + 6] = enc.portPending ? 1 : 0;
    out[e + 7] = (enc.drawnGiftIds?.length || 0) / 8; out[e + 8] = (enc.damageIds?.length || 0) / 4;
    out[e + 9] = enc.waylaidStage ? (['roll', 'result', 'payment', 'complete'].indexOf(enc.waylaidStage) + 1) / 4 : 0;
    out[e + 10] = enc.hostageStage ? (['choice', 'payment', 'result', 'complete'].indexOf(enc.hostageStage) + 1) / 4 : 0;
    out[e + 11] = (enc.allianceGifts || 0) / 8;
  }
  const here = game.palaceId ? PALACE_INDEX.get(game.palaceId) : undefined;
  if (here !== undefined) out[S.palaceHere + here] = 1;
  out[S.palaceHere + NP] = game.palacePreviouslyVisited ? 1 : 0;
  for (const [attempt, at] of [[game.diplomacy, S.diplomacy], [game.sack, S.sack]] as const) {
    if (!attempt) continue;
    out[at] = 1; out[at + 1] = clip((attempt.roll?.total ?? 0) / 12); out[at + 2] = clip((attempt.target ?? 0) / 12);
    out[at + 3] = attempt.success === true ? 1 : attempt.success === false ? -1 : 0; out[at + 4] = (attempt.spent || 0) / 10; out[at + 5] = (attempt.defenders || 0) / 6;
    out[at + 6] = attempt.loading ? 1 : 0; out[at + 7] = attempt.giftsDrawn ? 1 : 0; out[at + 8] = (attempt.alliancePayments?.length || 0) / 3;
    out[at + 9] = attempt.automatic ? 1 : 0; out[at + 10] = attempt.surprise || attempt.ambush ? 1 : 0; out[at + 11] = attempt.roll ? 1 : 0;
  }
  const or = S.oracle;
  out[or] = game.oracleChoice === 'look' ? 1 : 0; out[or + 1] = game.oracleChoice === 'theme' ? 1 : 0; out[or + 2] = game.repairComplete ? 1 : 0;
  out[or + 3] = game.repairDelayPending ? 1 : 0; out[or + 4] = (game.repairCredit || 0) / 4; out[or + 5] = game.helenMode === 'transfer' ? 1 : 0;
  out[or + 6] = game.seaRepair?.player === color ? 1 : 0; out[or + 7] = (game.seaRepair?.remaining || 0) / 3;

  // Trial meeting and combat.
  const meeting = game.trialMeeting;
  let side = -1;
  if (meeting) {
    hot(out, S.meeting, MEETING_INDEX, meeting.stage);
    side = meeting.players.indexOf(color as PlayerColor);
    const m = S.meeting + MEETING_STAGES.length;
    out[m] = side >= 0 ? 1 : 0; out[m + 1] = meeting.challenger === color ? 1 : 0; out[m + 2] = meeting.winner === color ? 1 : meeting.winner ? -1 : 0;
    out[m + 3] = meeting.declined.includes(color as PlayerColor) ? 1 : 0;
    if (side >= 0) { const opp = rel(meeting.players[1 - side]); if (opp >= 0) out[m + 4 + opp] = 1; }
  }
  const trial = room.trialCombat;
  if (trial && side >= 0) {
    const t = S.trial, o = 1 - side;
    out[t] = 1; out[t + 1] = (trial.hitPoints?.[side] ?? 0) / 5; out[t + 2] = (trial.hitPoints?.[o] ?? 0) / 5;
    out[t + 3] = (trial.weapon?.[side] ?? 0) / 3; out[t + 4] = (trial.weapon?.[o] ?? 0) / 3; out[t + 5] = (trial.defense?.[side] ?? 0) / 3; out[t + 6] = (trial.defense?.[o] ?? 0) / 3;
    out[t + 7] = (trial.round || 0) / 10; out[t + 8] = trial.turn === side ? 1 : 0; out[t + 9] = trial.acted?.[side] ? 1 : 0; out[t + 10] = trial.acted?.[o] ? 1 : 0;
    out[t + 11] = trial.reviewed?.[side] ? 1 : 0; out[t + 12] = trial.outcome ? 1 : 0; out[t + 13] = trial.winner === side ? 1 : trial.winner === o ? -1 : 0;
    out[t + 14] = (trial.hands?.[o]?.length || 0) / 5; out[t + 15] = (trial.deck?.length || 0) / 32;
    const lp = t + 16;
    hot(out, lp, COMBAT_INDEX, slug(trial.lastPlayed?.[side])); hot(out, lp + COMBAT_NAMES.length, COMBAT_INDEX, slug(trial.lastPlayed?.[o]));
    const hand = lp + 2 * COMBAT_NAMES.length;
    for (const card of trial.hands?.[side] || []) { const i = COMBAT_INDEX.get(slug(card)); if (i !== undefined) out[hand + i] += 0.5; }
  }

  // Inside Information: the actor sees the target's hands.
  const inside = game.insideInformation;
  if (inside) {
    out[S.inside] = 1;
    if (inside.actor === color) {
      const target = game.players[inside.target];
      out[S.inside + 1] = 1; out[S.inside + 2] = (target?.voyageHand?.length || 0) / 6;
      for (const card of target?.themeHand || []) { const i = THEME_INDEX.get(slug(card)); if (i !== undefined) out[S.inside + 3 + i] += 0.5; }
    }
  }
  const mi = S.misc;
  out[mi] = game.interceptPlunder ? 1 : 0; out[mi + 1] = game.interceptPlunder?.player === color ? 1 : 0; out[mi + 2] = game.handoff ? 1 : 0;
  out[mi + 3] = game.handoff?.player === color ? 1 : 0; out[mi + 4] = game.voyageFinish?.player === color ? 1 : 0; out[mi + 5] = (game.fairWindQueue?.length || 0) / 4;

  // Players, the actor first.
  const tokens = game.helens || [];
  const order = game.playerOrder || [];
  const believed = helenBeliefs(room, seatIndex), looks = seatHelenMemory(room, seatIndex)?.looks;
  const revealVoyages = game.voyageStage !== 'select';
  for (let r = 0; r < 4 && r < n; r++) {
    const seat = seats[(seatIndex + r) % n], pc = seat.color, player = game.players[pc];
    const p = S.players + r * PLAYER;
    hot(out, p, COLOR_INDEX, pc);
    if (!player) continue;
    let k = p + 7;
    const pos = room.pieces?.[pc];
    if (pos) { out[k] = pos.x; out[k + 1] = pos.y; }
    k += 2;
    const at = palaceAt(pos); if (at !== undefined) out[k + at] = 1;
    k += NP;
    const fame = publicFame(room, pc);
    out[k] = fame / 200; out[k + 1] = r === 0 && tokens.some(t => t.owner === pc && t.identity === 'helen') ? HELEN_FAME / 200 : 0;
    out[k + 2] = (player.trialFame || 0) / 50; out[k + 3] = (player.redeemedPhantomFame || 0) / 50;
    out[k + 4] = player.exitedBoard ? 1 : 0; out[k + 5] = (player.themeHand?.length || 0) / 7; out[k + 6] = (player.voyageHand?.length || 0) / 6;
    out[k + 7] = (player.visitedPalaces?.length || 0) / NP; out[k + 8] = (player.pirateAllies?.length || 0) / 2; out[k + 9] = (player.fameTokens?.length || 0) / 4;
    const turnAt = order.indexOf(pc); out[k + 10] = turnAt >= 0 ? (turnAt + 1) / 4 : 0;
    out[k + 11] = player.shipwrecked ? 1 : 0;
    k += 12;
    // Cargo, per slot: gift count, fame, damage, experts; then staging (no slot).
    const staging = k + SLOTS.length * 4;
    for (const gift of player.cargo || []) {
      const s = gift.slot ? SLOT_INDEX.get(gift.slot) : undefined;
      const base = s !== undefined ? k + s * 4 : staging;
      out[base] += countGifts(gift) / 4;
      if (gift.kind === 'damage') out[base + 2] += 0.5;
      else if (gift.kind === 'expert') { out[base + 3] += 1; const e = expertOf(gift); if (e !== undefined && s !== undefined) out[staging + 4 + e] = 1; }
      else out[base + 1] += giftFame(gift) / 20;
    }
    k = staging + 4 + EXPERT_NAMES.length;
    // Helen token aboard: known identity.
    for (const token of tokens) if (token.owner === pc) {
      out[k] = 1; const known = helenKnown(room, seatIndex, token, believed); out[k + 1 + (known === 1 ? 0 : known === -1 ? 1 : 2)] = 1;
      for (const c of looks?.[token.id] || []) { const r2 = rel(c); if (r2 >= 0) out[k + 4 + r2] = 1; }
    }
    k += 8;
    out[k] = player.voyageDone ? 1 : 0; out[k + 1] = player.voyageStarted ? 1 : 0; out[k + 2] = player.voyageThemePending ? 1 : 0; out[k + 3] = player.voyageFinishPending ? 1 : 0;
    out[k + 4] = player.themeDiscardPending ? 1 : 0; out[k + 5] = (player.voyageDelays || 0) / 2; out[k + 6] = (player.nextVoyageDelays || 0) / 2; out[k + 7] = player.fairWind ? 1 : 0;
    out[k + 8] = (player.voyageBonus || 0) / 3; out[k + 9] = player.skipInterVoyage ? 1 : 0; out[k + 10] = player.nextVoyageTwoCards ? 1 : 0; out[k + 11] = (player.voyageSeas?.length || 0) / 4;
    out[k + 12] = game.voyageCommitted?.[pc] ? 1 : 0; out[k + 13] = game.helenYearReady?.includes(pc) ? 1 : 0; out[k + 14] = (player.voyageRotation || 0) / 90;
    out[k + 15] = player.masterShipwork ? 1 : 0; out[k + 16] = player.stormChoice ? 1 : 0; out[k + 17] = game.palaceArrivals?.some(a => a.player === pc) ? 1 : 0;
    out[k + 18] = player.encounterPalace ? 1 : 0; out[k + 19] = player.priorityVoyage && r === 0 ? 1 : 0;
    k += 20;
    // The voyage card in play: own always, others once cards are revealed.
    const card = room.voyages?.[pc];
    if (card != null && (r === 0 || revealVoyages)) writeVoyage(out, k, voyageIndex(String(card)));
    k += VOYAGE_FEATURES;
    out[k] = playerHasTurn(game, pc) ? 1 : 0; out[k + 1] = seat.bot === false ? 1 : 0;
  }

  // Own private hands.
  const me = color ? game.players[color] : undefined;
  if (me) {
    let k = S.own;
    for (const card of me.themeHand || []) { const i = THEME_INDEX.get(slug(card)); if (i !== undefined) out[k + i] += 0.5; }
    out[k + THEME_NAMES.length] = (me.themeHand?.length || 0) / 7;
    k += THEME_NAMES.length + 1;
    const hand = (me.voyageHand || []).map(voyageIndex).filter(i => i >= 0).sort((a, b) => (VOYAGE[a]?.priority ?? 99) - (VOYAGE[b]?.priority ?? 99));
    for (let i = 0; i < hand.length && i < MAX_VOYAGE_HAND; i++) writeVoyage(out, k + i * VOYAGE_FEATURES, hand[i]);
    k += MAX_VOYAGE_HAND * VOYAGE_FEATURES;
    out[k] = hand.length / 6; k += 1;
    const committed = game.voyageCommitted?.[color as PlayerColor];
    if (committed) writeVoyage(out, k, voyageIndex(committed));
    k += VOYAGE_FEATURES;
    out[k] = me.fairWindCard ? 1 : 0; out[k + 1] = (me.voyageDelayTotal || 0) / 4; out[k + 2] = me.lastThemeDraw ? me.lastThemeDraw.drawn / 4 : 0;
    out[k + 3] = me.voyagePlay ? me.voyagePlay / 4 : 0; out[k + 4] = me.preappliedStormPath ? 1 : 0; out[k + 5] = (me.fugitiveDivinerTurn ?? -1) === game.turn ? 1 : 0;
  }

  // Palaces: rank, allies, sackers, visitors (relative seats), Helen token and what the seat knows of it, gifts there.
  const giftCount = new Float32Array(NP), giftStored = new Float32Array(NP), giftFameAt = new Float32Array(NP);
  for (const id in room.boardGifts || {}) {
    const gift = room.boardGifts![id], i = palaceAt(gift);
    if (i === undefined) continue;
    giftCount[i] += 1; if ((gift.palaceArea || 'stored') === 'stored') giftStored[i] += 1; giftFameAt[i] += giftFame(gift);
  }
  for (let i = 0; i < NP; i++) {
    const palace = palaces[i], p = S.palaces + i * PALACE;
    out[p] = palace.rank / 4;
    out[p + 1] = game.hiddenPalaces?.[palace.id]?.length ? (game.hiddenPalaces[palace.id].includes(color as PlayerColor) ? 1 : -1) : 0;
    for (const c of game.alliances?.[palace.id] || []) { const r = rel(c); if (r >= 0) out[p + 2 + r] = 1; }
    for (const c of game.sackedPalaces?.[palace.id] || []) { const r = rel(c); if (r >= 0) out[p + 6 + r] = 1; }
    for (let r = 0; r < 4 && r < n; r++) if (game.players[seats[(seatIndex + r) % n].color]?.visitedPalaces?.includes(palace.id)) out[p + 10 + r] = 1;
    out[p + 14] = giftCount[i] / 10; out[p + 15] = giftFameAt[i] / 30;
    out[p + 16] = giftStored[i] / 10;
    for (let r = 0; r < 4 && r < n; r++) if (game.players[seats[(seatIndex + r) % n].color]?.lastPalace === palace.id) out[p + 25 + r] = 1;
  }
  for (const token of tokens) {
    if (!token.palaceId || token.owner) continue;
    const i = PALACE_INDEX.get(token.palaceId);
    if (i === undefined) continue;
    const p = S.palaces + i * PALACE + 17, known = helenKnown(room, seatIndex, token, believed);
    out[p] = 1; out[p + 1 + (known === 1 ? 0 : known === -1 ? 1 : 2)] = 1;
    for (const c of looks?.[token.id] || []) { const r = rel(c); if (r >= 0) out[p + 4 + r] = 1; }
  }

  // Decks: draw and discard sizes; the theme discard pile is public.
  const decks = room.decks || {};
  for (let d = 0; d < DECKS.length; d++) {
    const deck = decks[DECKS[d]];
    if (DECKS[d] === 'combat' && room.trialCombat) { out[S.decks + 2 * d] = (room.trialCombat.deck?.length || 0) / 32; continue; }
    if (!deck) continue;
    out[S.decks + 2 * d] = deck.draw.length / 64; out[S.decks + 2 * d + 1] = deck.discard.length / 64;
  }
  for (const card of decks.theme?.discard || []) { const i = THEME_INDEX.get(slug(card)); if (i !== undefined) out[S.discard + i] += 0.25; }
  // Voyage cards of this season already played: what is left in the deck is the rest.
  const seen = game.season ? decks['voyage-' + game.season]?.discard || [] : [];
  let storms = 0, count = 0; const winds = new Float32Array(9);
  for (const card of seen) { const data = VOYAGE[String(voyageIndex(card))]; if (!data) continue; count++; if (data.storm) storms++; for (let w = 0; w < 9; w++) winds[w] += data.winds[w] || 0; }
  out[S.voyageSeen] = count / 16; out[S.voyageSeen + 1] = storms / 8;
  if (count) for (let w = 0; w < 9; w++) out[S.voyageSeen + 2 + w] = winds[w] / count / 8;
  return out;
}

// ---------- Action layout ----------
size = 0;
const A = {
  type: block(ACTION_TYPES.length), palace: block(NP), target: block(4), hero: block(COLORS.length), side: block(2), choice: block(CHOICES.length),
  theme: block(THEME_NAMES.length), combat: block(COMBAT_NAMES.length), voyage: block(VOYAGE_FEATURES), node: block(3),
  gift: block(10), helen: block(6), numbers: block(6), slot: block(SLOTS.length + 3), extra: block(2),
};
export const ACTION_DIM = size;
export const ACTION_LAYOUT = A;

const CATALOG_INDEX = new Map(giftCatalog.map((gift, i) => [gift.front, i]));
const CATALOG_SIZE = giftCatalog.length;
function giftById(room: Room, id: string): Gift | undefined {
  const players = room.game?.players;
  for (const color in players) for (const gift of players[color].cargo || []) if (gift.id === id) return gift;
  return room.boardGifts?.[id];
}
function writeGift(out: Float32Array, at: number, gift: Gift | undefined) {
  if (!gift) return;
  out[at] += countGifts(gift) / 4;
  out[at + 1] += giftFame(gift) / 20;
  if (gift.kind === 'damage') out[at + 2] = 1;
  if (gift.kind === 'expert') out[at + 3] = 1;
  const w = WEIGHT_INDEX.get(gift.weights?.[giftFace(gift)] || ''); if (w !== undefined) out[at + 4 + w] = 1;
  if (!gift.slot) out[at + 7] = 1;
  // Which gift it is, so two gifts of equal fame and weight differ.
  const entry = CATALOG_INDEX.get(gift.front);
  if (entry !== undefined) out[at + 8] = (entry + 1) / CATALOG_SIZE;
  if (gift.faceUp) out[at + 9] = 1;
}
function writePath(out: Float32Array, path: unknown) {
  if (typeof path !== 'string') return;
  if (path.includes('/theme/')) hot(out, A.theme, THEME_INDEX, slug(path));
  else if (path.includes('/combat/')) hot(out, A.combat, COMBAT_INDEX, slug(path));
  else if (path.includes('/voyage/')) writeVoyage(out, A.voyage, voyageIndex(path));
}

/** One candidate action as a fixed-length vector. out: optional buffer to fill (zeroed here). */
export function encodeAction(room: Room, seatIndex: number, action: RoomAction, out: Float32Array = new Float32Array(ACTION_DIM)): Float32Array {
  out.fill(0);
  const t = TYPE_INDEX.get(action.type);
  out[A.type + (t ?? ACTION_TYPES.length - 1)] = 1;
  const seats = room.lobby?.seats || [], n = seats.length || 1;
  if (action.palaceId) hot(out, A.palace, PALACE_INDEX, action.palaceId);
  if (typeof action.target === 'string') {
    if (action.target === 'attacker') out[A.side] = 1;
    else if (action.target === 'defender') out[A.side + 1] = 1;
    else for (let i = 0; i < n; i++) if (seats[i].color === action.target) { out[A.target + (i - seatIndex + n) % n] = 1; break; }
  }
  if (action.hero) hot(out, A.hero, COLOR_INDEX, action.hero);
  if (typeof action.choice === 'string') {
    if (action.choice.startsWith('/cards/')) writePath(out, action.choice);
    else hot(out, A.choice, CHOICE_INDEX, action.choice);
  }
  if (typeof action.direction === 'string') hot(out, A.choice, CHOICE_INDEX, action.direction);
  if (action.path) writePath(out, action.path);
  if (action.node) {
    const pos = NODE_POS.get(action.node);
    if (pos) { out[A.node] = pos[0]; out[A.node + 1] = pos[1]; out[A.node + 2] = 1; }
    const p = NODE_PALACE.get(action.node); if (p !== undefined) out[A.palace + p] = 1;
  }
  if (action.giftIds) {
    for (const id of action.giftIds) writeGift(out, A.gift, giftById(room, id.includes(':') ? id.split(':')[0] : id));
    if (!action.giftIds.length) out[A.extra + 1] = 1;
  }
  const one = action.id || action.damageId;
  if (one) writeGift(out, A.gift, giftById(room, one));
  if (action.targetId) { const g = giftById(room, action.targetId); if (g?.kind === 'damage') out[A.gift + 2] = 1; }
  if (action.tokenId) {
    const token = room.game?.helens?.find(t => t.id === action.tokenId);
    if (token) {
      const known = helenKnown(room, seatIndex, token);
      out[A.helen + (known === 1 ? 0 : known === -1 ? 1 : 2)] = 1;
      if (token.owner) out[A.helen + 3] = 1;
      else if (token.palaceId) hot(out, A.palace, PALACE_INDEX, token.palaceId);
      if (typeof token.x === 'number') { out[A.helen + 4] = token.x; out[A.helen + 5] = token.y ?? 0; }
    }
  }
  const num = A.numbers;
  if (typeof action.index === 'number') out[num] = action.index / 8;
  if (typeof action.value === 'number') out[num + 1] = action.value / 12;
  if (typeof action.delta === 'number') out[num + 2] = action.delta / 2;
  if (typeof action.rotation === 'number') out[num + 3] = action.rotation / 90;
  if (action.swap) out[num + 4] = 1;
  if (action.cards) { out[num + 5] = action.cards.length / 4; for (const card of action.cards) { const i = THEME_INDEX.get(slug(card)); if (i !== undefined) out[A.theme + i] += 0.5; } }
  if (action.slot !== undefined) {
    const s = action.slot === null ? SLOTS.length : SLOT_INDEX.get(action.slot) ?? (action.slot === 'stored' ? SLOTS.length + 1 : action.slot === 'circulating' ? SLOTS.length + 2 : -1);
    if (s >= 0) out[A.slot + s] = 1;
  }
  if (action.source) out[A.extra] = 1;
  return out;
}

/** Encode a list of actions into rows of out (length >= actions.length * ACTION_DIM). Returns the rows written. */
export function encodeActions(room: Room, seatIndex: number, actions: RoomAction[], out: Float32Array, limit = actions.length): number {
  const count = Math.min(actions.length, limit);
  for (let i = 0; i < count; i++) encodeAction(room, seatIndex, actions[i], out.subarray(i * ACTION_DIM, (i + 1) * ACTION_DIM));
  return count;
}

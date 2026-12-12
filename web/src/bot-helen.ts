/**
 * Bot Helen memory (feature "helenMemory" in src/bot-config.ts).
 * Level 0: forget everything; look at the first Helen offered; never swap or redeem.
 * Level 1: remember each identity this seat was shown, and where the token was then. Look at unknown
 * Helens first, use a Fugitive Diviner when a palace Helen is unknown, redeem a phantom at every
 * compare (+5 fame) and swap for the real Helen (+150 fame at the end of the game).
 * The bot updates where its known tokens are only after its own moves, so swaps by others make it wrong.
 * Level 2: also follow known tokens through every public move by any seat, learn that a token another
 * hero redeemed was a phantom, and deduce the real Helen when every other token is a known phantom.
 * When Helen escapes on its hero's card, it removes the token aboard the leading rival.
 * Fairness: a bot reads a hidden identity only when its seat is shown it: its own look, or both
 * tokens of its own compare (the player may reveal either side). Positions and owners are public.
 */
import type { Game, HelenToken, PlayerColor, Room, RoomAction, Seat } from '../contracts.ts';
import { asyncEncounterView } from './async-encounters.ts';
import { playerFame } from './fame.ts';

/** What one bot seat knows. tokens: identity by token id, with where the bot last placed it ("ship:color" or a palace id). */
export interface HelenMemory {
  tokens: Record<string, {identity: string; at: string | null}>;
  /** Token ids on the board at the last observation (level 2), to see which ones left the game. */
  present?: string[];
  /** A token left the game without being a known phantom, so it may have been the real Helen. */
  lostUnknown?: boolean;
  /** Level 2: which heroes looked at each token (a look is public; what it showed is not). */
  looks?: Record<string, PlayerColor[]>;
}

const REAL = 'helen', PHANTOM = 'illusion';
const place = (token: Partial<HelenToken>) => token.owner ? `ship:${token.owner}` : token.palaceId || null;

export function helenMemory(seat: Seat | undefined): HelenMemory | undefined {
  if (!seat) return undefined;
  const memory = (seat.botMemory ??= {}) as Record<string, unknown>;
  const helen = (memory.helen ??= {tokens: {}}) as HelenMemory;
  helen.tokens ??= {};
  return helen;
}
function learn(memory: HelenMemory, token: HelenToken | undefined) {
  if (token?.identity) memory.tokens[token.id] = {identity: token.identity, at: place(token)};
}

/**
 * Identity this bot believes each board token has, by token id. Level 1 places known identities where
 * it last saw them, so it names the token now at that place. Level 2 follows token ids and deduces.
 */
export function beliefs(game: Game, memory: HelenMemory | undefined, level: number): Map<string, string> {
  const known = new Map<string, string>();
  if (!memory || level < 1) return known;
  const tokens = game.helens || [];
  if (level === 1) {
    for (const token of tokens) {
      const where = place(token);
      const seen = Object.entries(memory.tokens).find(([, record]) => record.at === where);
      if (seen) known.set(token.id, seen[1].identity);
    }
    return known;
  }
  for (const token of tokens) if (memory.tokens[token.id]) known.set(token.id, memory.tokens[token.id].identity);
  const real = tokens.find(token => known.get(token.id) === REAL);
  if (real) for (const token of tokens) known.set(token.id, token === real ? REAL : PHANTOM);
  else if (!memory.lostUnknown) {
    // Only one Helen is real: if every other token is a known phantom, the last one is Helen.
    const unknown = tokens.filter(token => !known.has(token.id));
    if (unknown.length === 1) known.set(unknown[0].id, REAL);
  }
  return known;
}

/** The look this seat may act on now, with the token it has selected. */
function ownLook(game: Game, color: PlayerColor) {
  const look = game.helenLook;
  if (!look || look.source === 'escape') return null;
  if (look.source === 'caution' && look.cautionPlayers) return look.cautionPlayers[color] ? {look, tokenId: look.cautionPlayers[color]!.tokenId} : null;
  return (look.player || game.activePlayer) === color ? {look, tokenId: look.tokenId} : null;
}

/** Helen actions (looks, swaps, Oracle choices) tried before the level-0 defaults. Level 0 adds none. */
export function helenActions(room: Room, color: PlayerColor, level: number, seat?: Seat): RoomAction[] {
  if (level < 1 || !room.game || room.disableHelens) return [];
  const game = asyncEncounterView(room.game, color);
  if (!game.helenLook && (game.phase !== 'hospitality' || game.activePlayer !== color ||
      (game.encounterStep !== 'helen' && game.encounterStep !== 'oracle'))) return [];
  const memory = helenMemory(seat);
  const known = beliefs(game, memory, level);
  const board = game.helens.filter(token => token.palaceId && !token.owner);
  const actions: RoomAction[] = [];

  // Helen escapes and this hero picks the token that leaves: at level 2, take the one aboard the rival
  // with the most fame, so that rival has no token to compare (and redeem) at its next palace.
  const escape = game.helenLook;
  if (level >= 2 && escape?.source === 'escape' && escape.player === color && !escape.tokenId) {
    const rivals = game.helens.filter(token => token.owner && token.owner !== color && !game.players[token.owner]?.exitedBoard)
      .sort((a, b) => playerFame(room, b.owner!, false) - playerFame(room, a.owner!, false) || a.id.localeCompare(b.id));
    if (rivals[0]) actions.push({type: 'select-escape-helen', tokenId: rivals[0].id});
    return actions;
  }

  // Looks: unknown tokens first. The level-0 list after this one still finishes the look.
  const mine = ownLook(game, color);
  if (mine) {
    const viewed = new Set([...(mine.look.viewed || []), mine.tokenId].filter(Boolean));
    const more = !mine.tokenId || (mine.look.remaining ?? 1) > 1;
    if (more) for (const token of board.filter(token => !known.has(token.id) && !viewed.has(token.id)).slice(0, 3)) actions.push({type: 'look-at-helen', tokenId: token.id});
    return actions;
  }
  if (game.phase !== 'hospitality' || game.activePlayer !== color || game.helenLook) return actions;

  // Compare: the seat may reveal both tokens, so it reads them and decides.
  if (game.encounterStep === 'helen' && game.helenMode === 'compare') {
    const aboard = game.helens.find(token => token.owner === color), atPalace = game.helens.find(token => !token.owner && token.palaceId === game.palaceId);
    if (memory) { learn(memory, aboard); learn(memory, atPalace); }
    // A phantom redeemed is +5 fame. With two phantoms the rules take the palace one.
    const phantom = [atPalace, aboard].find(token => token?.identity === PHANTOM);
    if (phantom && !game.helenRedeemed) actions.push({type: 'redeem-phantom', tokenId: phantom.id});
    // Take the palace token when the ship has none (so the next compare can redeem again) or when it is the real Helen.
    // Each swap makes its own condition false, so the bot cannot swap back and forth.
    if (atPalace && (!aboard || (atPalace.identity === REAL && aboard.identity !== REAL))) actions.push({type: 'swap-helens'});
    return actions;
  }
  // Oracle: a Fugitive Diviner look is free; take it when a palace Helen is still unknown.
  // A paid look costs 3 fame of gifts and gives no fame, so the bot does not buy one.
  if (game.encounterStep === 'oracle' && !game.oracleChoice && board.some(token => !known.has(token.id)) && game.players[color]?.fugitiveDivinerTurn !== game.turn)
    actions.push({type: 'use-fugitive-diviner'});
  return actions;
}

/**
 * Called after every accepted action in the room, by any seat (actor), so a bot can update what it
 * knows. seat is the observing bot seat; seat.botMemory persists with the room.
 */
export function observeHelens(room: Room, seat: Seat, actor: PlayerColor | undefined, action: RoomAction, level: number) {
  if (level < 1 || !room.game) return;
  const memory = helenMemory(seat)!, color = seat.color, tokens = room.game.helens || [];
  // Face-up tokens aboard ships are public (trial combat).
  for (const token of tokens) if (token.owner && token.faceUp) learn(memory, token);
  if (actor === color && action.type === 'look-at-helen' && typeof action.tokenId === 'string') {
    // The seat was just shown this token: it is the one its look now holds.
    const mine = ownLook(asyncEncounterView(room.game, color), color);
    if (mine?.tokenId === action.tokenId) learn(memory, tokens.find(token => token.id === action.tokenId));
  }
  if (level === 1) {
    // Level 1 sees only its own moves: it moves its known tokens after its own actions.
    if (actor === color) for (const [id, record] of Object.entries(memory.tokens)) record.at = place(tokens.find(token => token.id === id) || {} as HelenToken);
    return;
  }
  for (const token of tokens) if (memory.tokens[token.id]) memory.tokens[token.id].at = place(token);
  if (action.type === 'look-at-helen' && actor && typeof action.tokenId === 'string') {
    const seen = ((memory.looks ??= {})[action.tokenId] ??= []);
    if (!seen.includes(actor)) seen.push(actor);
  }
  // Most actions move no Helen off the board. In that case the ids and their order haven't
  // changed, so reuse the observation instead of allocating and searching four lists per move.
  if (memory.present?.length === tokens.length && tokens.every((token, i) => token.id === memory.present[i])) return;
  const now = tokens.map(token => token.id);
  for (const id of memory.present || []) {
    if (now.includes(id)) continue;
    // Only a phantom can be redeemed; another way out (Helen escapes) may take the real Helen.
    if (action.type === 'redeem-phantom') memory.tokens[id] = {identity: PHANTOM, at: null};
    else if (memory.tokens[id]?.identity !== PHANTOM) memory.lostUnknown = true;
  }
  memory.present = now;
}

/**
 * Palace ids this bot would like to visit for a Helen, best first. Pathing may weigh them. Level 0: none.
 * A compare needs a token aboard and one at the palace, and each compare redeems a phantom (+5 fame),
 * so with a token aboard every palace with a token is a target: the believed real Helen first (when the
 * ship does not hold it), then known phantoms (a sure redeem), then unknown tokens.
 */
export function helenTargets(room: Room, color: PlayerColor, level: number, seat?: Seat): string[] {
  if (level < 1 || !room.game || room.disableHelens) return [];
  const game = room.game, known = beliefs(game, helenMemory(seat), level);
  const aboard = game.helens.find(token => token.owner === color);
  const holdsReal = !!aboard && known.get(aboard.id) === REAL;
  const rank = (token: HelenToken) => known.get(token.id) === REAL ? (holdsReal ? 3 : 0) : known.get(token.id) === PHANTOM ? 1 : 2;
  return game.helens.filter(token => token.palaceId && !token.owner)
    .sort((a, b) => rank(a) - rank(b) || a.palaceId!.localeCompare(b.palaceId!))
    .map(token => token.palaceId!);
}

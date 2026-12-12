/** Shared shapes used by the room server and its clients. Persisted rooms can
 * also contain fields from older versions, so optional fields represent both
 * lobby rooms and rooms that have not yet been initialized. */
export type PlayerColor = 'blue' | 'red' | 'green' | 'yellow' | 'purple' | 'olive' | 'wine';
export interface Position { x: number; y: number }
export type SiteKind = 'oracle' | 'palace' | 'start' | 'storm';
export interface Palace extends Position { id: string; name: string; node: string; rank: number }
export interface GridNode extends Position { id: string; col: number; row: number; palace: boolean }
export interface BoardGrid { width: number; height: number; nodes: GridNode[]; edges: [string, string][] }
export interface VoyageCard { id: string; season: Season; priority: number; winds: number[]; storm: boolean }
export interface Destination { id: string; route?: string[] }
export interface ReachableNode extends GridNode { distance: number; cost: number; route: string[] }
export interface SeaNodeData { sea: string | null; shade: string | null; confidence: number }
export interface SeaRegion extends Position { id: string; path: string; fillPath?: string }
export interface HospitalityCard { name: string; gifts: string; text: string; expert?: string }
export type Season = 'winter' | 'spring' | 'summer' | 'autumn';
/** bot: the server plays this seat (see src/bot.ts). */
export interface Seat { color: PlayerColor; name: string; token: string; bot?: boolean; botConfig?: import('./src/bot-config.ts').BotConfig; /** The hero this bot picks when it can. */ botHero?: PlayerColor; /** What a bot remembers, by feature. Server-side only. */ botMemory?: Record<string, unknown> }
export interface HeroRoll { seat: number; dice: number[]; difference: number }
/** Hero choice: `rounds` holds the roll that set the order (older rooms also hold the tied rolls before it), `order` and `picks` use seat indexes. */
export interface HeroSelection { rounds: HeroRoll[][]; order: number[]; picks: (PlayerColor | null)[] }
/** demo: bots hold every seat and the host watches. botDelay: ms between bot moves. */
export interface Lobby { started: boolean; seats: Seat[]; solo?: boolean; mode?: 'trial'; heroSelection?: HeroSelection; demo?: boolean; botDelay?: number }
export type GiftFace = 'front' | 'back';
export interface GiftFaces<T> { front: T; back: T }
export interface GiftStacking { key: string; name: string; values: number[]; images: string[] }
export interface Gift {
  front: string; back: string; name?: string; id?: string; kind?: string; faceUp?: boolean;
  palaceArea?: 'stored' | 'circulating';
  slot?: string | null; weights?: GiftFaces<string>; fame?: GiftFaces<number>;
  themeFame?: GiftFaces<number>;
  names?: GiftFaces<string>;
  stacking?: GiftFaces<GiftStacking | null>;
  components?: Gift[];
}
/** A gift-pair entry in gifts.json. */
export interface GiftCatalogEntry extends Gift { names: GiftFaces<string>; allianceCategories?: GiftFaces<string>; combatRoles?: GiftFaces<string | null>; weights: GiftFaces<string>; fame: GiftFaces<number>; themeFame: GiftFaces<number>; stacking: GiftFaces<GiftStacking | null> }
/** A gift on the board; position is normalized. */
export type BoardGift = Gift & Position;
export type ShipSlot = (Position & { id: string; type: 'gift'; weights: string[]; capacity: number }) | (Position & { id: string; type: 'helen'; weights?: undefined; capacity?: undefined });
/** A pirate hideout or palace that can intercept a hero at sea. */
export interface InterceptLocation extends Position { id: string; name: string; rank: number; seas?: string[] }
/** One physical token inside a board or cargo stack. */
export interface TokenSelection { rootId: string; partId: string }
export type AllianceCardKind = 'famine-relief' | 'military-aid' | 'diplomatic-marriage' | 'knowledge-sharing' | 'international-style';
export interface Deck<T = string | Gift> { draw: T[]; discard: T[]; held?: T[]; faceUp?: boolean }
export type RoomDecks = Record<string, Deck<string | Gift>> & { gifts?: Deck<Gift>; experts?: Deck<Gift>; theme?: Deck<string>; hospitality?: Deck<string> };
export interface DieModifier { label: string; value: number }
export interface DifferentialRoll { dice: number[]; difference: number; modifiers: DieModifier[]; total: number }
export interface PalaceAttempt {
  /** Sea Peoples left at a palace after sacking it this visit; they can be taken back aboard until the sack finishes. */
  garrisonIds?: string[];
  roll: DifferentialRoll | null; rank?: number; success?: boolean; spent?: number; target?: number; defenders?: number; surprise?: boolean; ambush?: boolean; previousSacked?: string[];
  removedAlliance?: string[]; supplyShortage?: boolean; cautionBonus?: number; marriageBonus?: number; hadAlliance?: boolean; previousAlliance?: string | null; damageIds?: string[]; loading?: boolean; heroGiftsDrawn?: boolean; automatic?: boolean; giftsDrawn?: boolean; beggedOff?: PlayerColor;
  alliancePayments?: {card: string; giftIds: string[]; selections: TokenSelection[]}[]; allianceCards?: string[]; zeusDeclined?: string[];
  desertion?: { target: string; dice: number[]; removed: number };
  switchingSides?: { dice: number[]; switched: number };
}
export interface HelenToken {
  id: string; identity: string; faceUp?: boolean; x?: number; y?: number; palaceId?: string | null; owner?: PlayerColor;
}
export interface HelenLook { source: string; tokenId: string | null; card?: string; remaining?: number; viewed?: string[]; regions?: string[]; player?: PlayerColor; queue?: PlayerColor[]; cautionPlayers?: Partial<Record<PlayerColor, {tokenId: string | null}>>; pendingPlayers?: PlayerColor[] }
export interface StormWater { sea: string; shade: string | null; node: string }
export interface StormEncounter {
  stage: 'roll' | 'result' | 'sea-god' | 'cargo' | 'ready' | 'waiting' | 'dropped' | 'wrecked' | 'sweeping' | 'sweep-drop' | 'sweep-choice' | 'arrival' | 'shipwreck'; sea: string;
  water: StormWater; modifier: DieModifier | null; roll?: DifferentialRoll;
  soloResponsesStarted?: boolean; stormModifiers?: DieModifier[]; extraStormTokens?: ('damage' | 'swept')[]; source?: 'leviathan' | 'intercept'; tokens?: ('damage' | 'swept')[]; damageIds?: string[]; sweptIds?: string[]; pendingVoyage?: boolean; interceptLocationId?: string; palaceId?: string; sweepRemaining?: number; noAvailablePalace?: boolean; willShipwreck?: boolean; sweepStart?: number; seaGodPalace?: string;
}
export interface HospitalityEncounter {
  path: string; name: string; gifts: string; text: string; palace: string; rank: number; requested: number | null; drawn: number | null;
  drawPending: boolean; needsValue: boolean; manual: boolean; portPending?: boolean; drawnGiftIds?: string[]; damageIds?: string[];
  kotharsGiftComplete?: boolean; asaminthosComplete?: boolean; usefulContactChoice?: string; allianceGifts?: number; giftBreakdown?: {base: number; abilities: {name: string; count: number}[]; season: number}; dedicationComplete?: boolean; newShipUsed?: boolean; contestRoll?: number[]; warriorPoetRoll?: DifferentialRoll; waylaidRoll?: DifferentialRoll; waylaidStage?: 'roll' | 'result' | 'payment' | 'complete'; hostageStage?: 'choice' | 'payment' | 'result' | 'complete'; hostageRoll?: DifferentialRoll; expert?: string;
  eliteMerchant?: {offers: Gift[]; complete?: boolean; single?: boolean};
  market?: {initialCount?: number; initialValue?: number; giftIds: string[]; complete?: boolean; savedStaging?: Gift[]};
}
export interface ThemeDraw { regions: string[]; requested: number; drawn: number }
export interface Player {
  exitedBoard?: boolean; exitFame?: number; exitHelenFame?: number;
  /** View only: the Helen fame this viewer may see (src/fame.ts). */
  helenFame?: number;
  voyageHand: string[]; themeHand: string[]; pirateAllies?: string[]; cargo: Gift[];
  voyageSeas: string[]; voyageThemePending: boolean; voyageTrail?: string[][];
  fugitiveDivinerTurn?: number;
  redeemedPhantomFame?: number; trialFame?: number; fameTokens?: PlayerColor[]; visitedPalaces?: string[]; /** The palace of the hero's last arrival: not a voyage destination until they arrive at another. */ lastPalace?: string; voyageStarted?: boolean; voyageDone?: boolean; voyageFinishPending?: boolean; voyagePlay?: number; encounterPalace?: string | null;
  voyageRotation?: -90 | 0 | 90; masterShipwork?: string; themeDiscardPending?: boolean; priorityVoyage?: string; voyageBonus?: number; fairWind?: boolean; fairWindCard?: string; nextVoyageTwoCards?: boolean; nextVoyageDelays?: number; voyageDelays?: number; voyageDelayTotal?: number; skipInterVoyage?: boolean;
  preappliedStormPath?: string; stormChoice?: string; lastThemeDraw?: ThemeDraw | null; shipwrecked?: boolean;
  /** Sent in place of hidden hands to other seats. */
  voyageHandCount?: number; themeHandCount?: number;
}
export interface PalaceUpkeep { palaceId: string; giftIds: string[] }
/** A proposal between allies of different heroes; both must agree before gifts move. */
export interface UpkeepTradeOffer { from: PlayerColor; to: PlayerColor; fromPalace: string; toPalace: string; give: string[]; take: string[] }
/**
 * Upkeep has two stages. During generation each hero privately works through their own
 * allied palaces at the same time; trade then follows turn order among heroes with neighbors.
 */
export interface Upkeep {
  palaces: PalaceUpkeep[]; stage?: 'generate' | 'trade';
  cursors?: Partial<Record<PlayerColor, number>>; ready?: PlayerColor[];
  traders?: PlayerColor[]; trader?: number; offer?: UpkeepTradeOffer | null;
  /** The turn's first hero, restored once traders have each held the active turn. */
  turnPlayer?: PlayerColor;
  /** Older saves advanced one palace at a time. */
  index?: number;
}
/** Players who may respond before a pending action resolves. */
export interface ResponseWindow { players: PlayerColor[]; passed: PlayerColor[] }
export interface PendingResponse extends ResponseWindow { action: RoomAction; actor: PlayerColor; ignoreStorm: boolean; playedCard?: {player: PlayerColor; card: string; action: RoomAction} }
export interface ZeusResponse extends PendingResponse { card: string; pirateIntercept?: boolean; parent?: ZeusResponse; acknowledgment?: boolean }
/** One hero's encounter fields, parked while another hero's encounter is loaded. */
export type EncounterContext = Partial<Game>;
/** Experimental asynchronous encounter round: each hero resolves encounter through Helen independently. */
export interface AsyncEncounters { players: PlayerColor[]; done: PlayerColor[]; current: PlayerColor; contexts: Partial<Record<PlayerColor, EncounterContext>> }
export interface Game {
  turn: number; season: Season; phase: string; activePlayer: PlayerColor;
  endScreenVisible?: boolean;
  helenYearCard?: string | null; helenYearReady?: PlayerColor[];
  helenYearSeasonCard?: string;
  helenWilling?: boolean;
  players: Record<string, Player>; playerOrder?: PlayerColor[];
  palaceArrivals?: {player: PlayerColor; palaceId: string}[];
  /** Trial combat challenges made this game, as "challenger>target". */
  trialChallenges?: string[];
  trialMeeting?: {players: [PlayerColor, PlayerColor]; declined: PlayerColor[]; stage: 'choice' | 'challenge' | 'combat' | 'spoils' | 'lineage'; challenger?: PlayerColor; lineageDone?: PlayerColor[]; winner?: PlayerColor; turn: number; route: string[]; others: PlayerColor[]; ignoreStorm: boolean; simple?: import('./src/trial-simple.ts').SimpleTrial};
  soloArrivalQueue?: PlayerColor[];
  arrivalDrawsPending?: boolean;
  voyageStage?: 'select' | 'resolve' | 'fair-wind' | 'inter-voyage'; interVoyageQueue?: PlayerColor[]; preVoyage?: boolean; voyageCommitted?: Partial<Record<PlayerColor, string>>; voyageResolution?: PlayerColor[]; voyageResolutionOrder?: PlayerColor[];
  roundPhase?: 'voyage' | 'encounter'; handoff?: {player: PlayerColor; phase: 'voyage' | 'encounter'} | null;
  startingGiftIds?: string[]; startingMasterShipwork?: string; initialParisStorm?: boolean; fairWindQueue?: PlayerColor[]; doldrums?: boolean; shiftingWind?: boolean; voyageFinish?: {player: PlayerColor; confirmed: boolean}; preVoyageQueue?: PlayerColor[]; preVoyageFirst?: PlayerColor;
  helens: HelenToken[]; palaceId?: string | null; palacePreviouslyVisited?: boolean; encounter?: HospitalityEncounter | null;
  encounterStep?: string | null; palaceChoice?: string | null; helenMode?: string; helenRedeemed?: boolean; helenCase?: 'both' | 'ship' | 'palace' | 'neither';
  helenLook?: HelenLook | null; helenLooked?: string | null; helenResult?: string | null; helenSourcePalaceId?: string | null;
  oracleChoice?: string | null; diplomacy?: PalaceAttempt | null; sack?: PalaceAttempt | null;
  oraclePaymentPreview?: string[]; repairPaymentPreview?: string[]; helenPending?: boolean; repairComplete?: boolean; repairDelayPending?: boolean; repairDamageRemoved?: number; repairHealerUsed?: boolean; repairCredit?: number;
  upkeep?: Upkeep | null;
  seaRepair?: { player: PlayerColor; remaining: number; removed: number };
  stormReversed?: boolean; stormResponse?: PendingResponse;
  zeusResponse?: ZeusResponse; diceResponse?: ResponseWindow; beggingResponse?: PendingResponse; soloStormResponse?: ResponseWindow & {target?: PlayerColor; targets?: PlayerColor[]};
  /** The intercepting player loads gifts displaced from the intercepted ship. */
  interceptPlunder?: {player: PlayerColor; target: PlayerColor; giftIds: string[]; palaceId?: string} | null;
  insideInformation?: {actor: PlayerColor; target: PlayerColor; card: string; themeHand?: string[]; voyageHand?: string[]};
  stormGroup?: {players: Record<string, StormEncounter>; order: PlayerColor[]; activePlayer: PlayerColor; stage: 'preparing' | 'sweeping' | 'choosing' | 'complete'; step: number; distance?: number; resumeHandoff?: boolean; themeMovement?: boolean; pendingStormResponse?: PendingResponse; leviathan?: boolean; intercept?: boolean};
  stormEncounter?: StormEncounter | null; alliances?: Record<string, string[]>;
  asyncEncounters?: AsyncEncounters;
  hiddenPalaces?: Record<string, string[]>; sackedPalaces?: Record<string, string[]>; seasonColor?: string; voyagePlay?: number;
  /** Host setting: Cyprus North and Cyprus South count as one region. New games turn it on. */
  cyprusOneRegion?: boolean;
}
export interface GameConfiguration { trade: boolean; voyage: boolean; encounter: boolean; helen: boolean; themes: boolean; trial: boolean; simpleVoyage?: boolean; asyncEncounters?: boolean }
export interface Room {
  gameConfiguration?: GameConfiguration;
  trailClearing?: 'season' | 'never';
  disableTrialCombat?: boolean;
  /** Host setting: trial combat uses hit points, combat dice and combat cards. Off: each hero rolls a 2d6 differential. */
  advancedTrialCombat?: boolean;
  /** Host setting: every seat sees every hand (theme and voyage cards) and every Helen on a ship. */
  openPlay?: boolean;
  trialCombat?: import('./src/trial-multiplayer.ts').Trial;
  history?: import('./src/room-history.ts').RoomHistory;
  pieces: Record<string, Position>; log: string[]; boardVersion: number;
  lobby?: Lobby; game?: Game; decks?: RoomDecks;
  shuffleState?: { seed: string; counter: number };
  boardGifts?: Record<string, BoardGift>; storm?: Position;
  giftLock?: boolean; voyages?: Record<string, string>;
  voyageInPlay?: Record<string, string>; themeCatalogVersion?: number; hospitalityCatalogVersion?: number;
  excludeImplementedThemes?: boolean; excludedThemeCards?: string[]; excludedHospitalityCards?: string[]; excludedExpertTokens?: Gift[]; disableHelens?: boolean; disableTrade?: boolean; disabledHelenTokens?: HelenToken[];
}
/** Wire messages are parsed before their existing per-action checks. */
export interface RoomAction {
  type: string; name?: string; hero?: string; clientSwapId?: number; clientFlipId?: number; configuration?: GameConfiguration; save?: any; kind?: string; from?: number; to?: number; index?: number;
  path?: string; source?: string; priorityPath?: string; choice?: string; enabled?: boolean; ignoreStorm?: boolean; palaceId?: string;
  status?: string; color?: string; phase?: string; step?: string;
  x?: number; y?: number; ship?: string; node?: string; giftIds?: string[]; damageId?: string; cards?: string[];
  selections?: {rootId:string; partId:string}[]; moves?: {id:string; palaceId:string}[];
  value?: number; rotation?: number; side?: string; tokenId?: string; direction?: string;
  id?: string; targetId?: string; target?: string; delta?: number; slot?: string | null; front?: string; back?: string;
  faceUp?: boolean; deck?: string; soloCount?: number; bots?: number | unknown[]; autoplay?: boolean; hostBot?: unknown; botDelay?: number; heroes?: unknown[]; swap?: boolean; offer?: unknown;
}
export interface PublicHelenToken extends Omit<HelenToken, 'identity'> { identity?: string }
export interface HelenOptions {
  hasOracle: boolean; canCompare: boolean; canSwap: boolean; canLook: boolean;
  palaces: { id: string; name?: string }[];
}
export interface PublicGame extends Omit<Game, 'helens'> {
  helens: PublicHelenToken[]; themeSchedule: string | null; helenOptions: HelenOptions | null;
}
export interface PublicRoom extends Omit<Room, 'game'> { game: PublicGame }
/** Game fields readable from both server state and a client's public view. */
export type GameView = Omit<Game, 'helens'> & { helens: PublicHelenToken[] };
/** Room fields readable from both server state and a client's public view. */
export interface RoomState {
  pieces?: Record<string, Position>; game?: GameView; boardGifts?: Record<string, BoardGift>; storm?: Position;
  voyages?: Record<string, string>; voyageInPlay?: Record<string, string>; decks?: Partial<RoomDecks>; lobby?: Lobby | LobbyView;
}
export interface LobbyView {
  started: boolean; seats: Omit<Seat, 'token'>[]; you?: PlayerColor; host: boolean; solo?: boolean; mode?: 'trial'; heroSelection?: HeroSelection; demo?: boolean;
}
export interface RoomView extends Omit<Room, 'game' | 'lobby' | 'history'> {
  history?: { canBack: boolean; canForward: boolean };
  themeDrawCount?: number;
  deckContents?: Record<string, string[]>;
  deckCounts?: Record<string, number>;
  deckTotals?: Record<string, number>;
  game?: PublicGame; lobby?: LobbyView;
}
export interface CreateRoomResponse { id: string }
export interface JoinRequest { room: string; token?: string; name?: string }
export interface JoinResponse { token: string; color: PlayerColor }
export interface ErrorResponse { error: string }
export interface HelenIdentityReveal { tokenId: string; identity: string }
export interface HelenComparisonReveal { palace: string; ship: string }
export interface HelenPalaceReveal { palace: string; name?: string }
export type HelenReveal = HelenIdentityReveal | HelenComparisonReveal | HelenPalaceReveal;
export interface HelenLookMessage { type: 'helen-look-reveal'; reveal: HelenIdentityReveal }
export interface HelenRevealMessage { type: 'helen-reveal'; reveal: HelenReveal; palaceId: string }
export type ServerMessage = RoomView | HelenLookMessage | HelenRevealMessage;
export interface RoomSocketData { lobbyOnly?: boolean; room?: string; seat?: Seat; adminMode?: boolean; ignoreStorm?: boolean; compactView?: boolean; countsOnly?: boolean; deltaView?: boolean; viewState?: RoomView }

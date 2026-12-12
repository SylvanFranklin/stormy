import type { PlayerColor, Room, Seat } from '../contracts.ts';

/**
 * Randomness for the game. The server uses crypto randomness. A headless simulation (sim.ts)
 * sets a seeded source with withRandom, so the same seed plays the same game.
 */
let seeded: (() => number) | null = null;
// The rules also run in the browser, which has no node:crypto: a static import breaks the game there.
// Node gives its crypto module through process.getBuiltinModule; the browser uses Web Crypto.
type NodeCrypto = typeof import('node:crypto');
const nodeCrypto = (globalThis as {process?: {getBuiltinModule?: (id: string) => unknown}}).process?.getBuiltinModule?.('node:crypto') as NodeCrypto | undefined;
const webBytes = (count: number) => globalThis.crypto.getRandomValues(new Uint8Array(count));
/** A uniform integer in [min, max) from Web Crypto (rejection sampling, as crypto.randomInt). */
function webInt(min: number, max: number) {
  const range = max - min, limit = Math.floor(0x100000000 / range) * range, word = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(word); while (word[0] >= limit);
  return min + word[0] % range;
}

/** A fast seeded source of numbers in [0, 1) (sfc32). */
export function seededRandom(seed: number): () => number {
  let a = 0x9e3779b9, b = 0x243f6a88, c = 0xb7e15162, d = seed >>> 0;
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b) | 0;
    a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    const r = (t + d) | 0;
    c = (c + r) | 0;
    return (r >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return next;
}
/** Run with a seeded source in place of crypto randomness. */
export function withRandom<T>(source: () => number, run: () => T): T {
  const previous = seeded;
  seeded = source;
  try { return run(); } finally { seeded = previous; }
}
/** A number in [0, 1). */
export const random = () => seeded ? seeded() : Math.random();
/** An integer in [min, max), or [0, min) with one argument, as crypto.randomInt. */
export function randomInt(min: number, max?: number): number {
  if (max === undefined) { max = min; min = 0; }
  return seeded ? min + Math.floor(seeded() * (max - min)) : nodeCrypto ? nodeCrypto.randomInt(min, max) : webInt(min, max);
}
const randomHex = (bytes: number) => {
  if (!seeded) return nodeCrypto ? nodeCrypto.randomBytes(bytes).toString('hex') : Array.from(webBytes(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  let text = '';
  for (let i = 0; i < bytes; i++) text += Math.floor(seeded() * 256).toString(16).padStart(2, '0');
  return text;
};
/** Unique identifiers for gifts, damage tokens and board objects. */
export const newId = () => randomHex(12);
/** A seat's secret token. */
export const newToken = () => seeded || !nodeCrypto ? randomHex(24) : nodeCrypto.randomBytes(24).toString('base64url');

// Persist the seed and counter so future reshuffles continue after a restart.
export function shuffle<T>(room: Room, items: T[]): T[] {
  const state = room.shuffleState ??= { seed: randomHex(32), counter: 0 };
  if (!nodeCrypto) throw new Error('Deck shuffles run on the server only.');
  for (let i = items.length - 1; i > 0; i--) {
    const hash = nodeCrypto.createHash('sha256').update(`${state.seed}:${state.counter++}`).digest();
    const j = Math.floor(hash.readUInt32BE(0) / 0x100000000 * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/** Assign heroes without changing seat order or tokens. */
export function shuffleHeroes(room: Room, seats: Seat[]): void {
  // Paris is always in play; larger games fill the remaining seats from the other heroes.
  const heroes: PlayerColor[] = seats.length === 2 ? ['yellow', 'green'] : ['yellow', ...shuffle(room, ['blue', 'red', 'green'] as PlayerColor[]).slice(0, seats.length - 1)];
  const assignments = shuffle(room, heroes);
  seats.forEach((seat, index) => { seat.color = assignments[index]; });
}

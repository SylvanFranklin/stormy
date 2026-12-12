/**
 * Trained networks as drop-in bots. A bot seat whose config names a policy (BotConfig.policy) plays the move its
 * network picks, as in training (rl/worker.ts): the level 3 cargo planner arranges its cargo, and the network chooses
 * among the other legal actions (sim.ts agentLegalActions). The weights are the JSON rl/export.py writes, read from
 * rl/bots/NAME.json (kept bots) or rl/checkpoints/NAME.json (training runs; Stop and save exports it).
 * Imported for its side effect by server.ts and sim.ts (so Bot lab and headless games use it too).
 */
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PlayerColor, Room, RoomAction, Seat } from './contracts.ts';
import { botActions, setPolicyHook } from './src/bot.ts';
import { BOT_SEARCH, validPolicyName, type BotConfig } from './src/bot-config.ts';
import { cargoMoves } from './src/legal-actions.ts';
import { agentLegalActions, cargoPlanner } from './sim.ts';
import { policyFromJson, type Policy } from './rl/policy.ts';
import { seededRandom } from './src/random.ts';
import { ACTION_DIM, STATE_DIM } from './rl/encode.ts';
import { searchChoose } from './rl/search.ts';

const web = dirname(fileURLToPath(import.meta.url));
// STORMY_POLICY_DIR replaces the two folders (tests use a folder of small networks).
const folders = process.env.STORMY_POLICY_DIR ? [process.env.STORMY_POLICY_DIR] : [join(web, 'rl', 'bots'), join(web, 'rl', 'checkpoints')];

/** True when a weights file was trained with the encoder this code has: its header names the same dimensions. */
const fits = new Map<string, {modified: number; ok: boolean}>();
function compatible(file: string, modified: number) {
  const known = fits.get(file);
  if (known?.modified === modified) return known.ok;
  const head = Buffer.alloc(300), fd = openSync(file, 'r');
  try { readSync(fd, head, 0, head.length, 0); } finally { closeSync(fd); }
  const ok = new RegExp(`"state_dim":\\s*${STATE_DIM},\\s*"action_dim":\\s*${ACTION_DIM}\\b`).test(head.toString('utf8'));
  fits.set(file, {modified, ok});
  return ok;
}

/** The networks a bot can use: every exported weights file that fits this encoder, newest first. */
export function policyNames(): {name: string; modified: number}[] {
  const found = new Map<string, number>();
  for (const folder of folders) {
    if (!existsSync(folder)) continue;
    for (const file of readdirSync(folder)) if (file.endsWith('.json')) {
      const name = file.slice(0, -5);
      const modified = statSync(join(folder, file)).mtimeMs;
      if (validPolicyName(name) && !found.has(name) && compatible(join(folder, file), modified)) found.set(name, modified);
    }
  }
  return [...found].map(([name, modified]) => ({name, modified})).sort((a, b) => b.modified - a.modified);
}

const cache = new Map<string, {modified: number; policy: Policy | null}>();
const warned = new Set<string>();
/** The network of that name, reloaded when its file changes (a training run exports again). Null when missing or broken. */
export function loadPolicy(name: string): Policy | null {
  if (!validPolicyName(name)) return null;
  const file = folders.map(folder => join(folder, name + '.json')).find(existsSync);
  if (!file) { if (!warned.has(name)) { warned.add(name); console.warn(`No weights for bot network "${name}": it plays as its built-in difficulty.`); } return null; }
  const modified = statSync(file).mtimeMs, cached = cache.get(name);
  if (cached?.modified === modified) return cached.policy;
  let policy: Policy | null = null;
  try { policy = policyFromJson(JSON.parse(readFileSync(file, 'utf8'))); }
  catch (err) { console.warn(`Bot network "${name}" does not load (${(err as Error).message}): it plays as its built-in difficulty.`); }
  cache.set(name, {modified, policy});
  return policy;
}

/** Per room: decisions made by its network seats (seeds the sampling) and each seat's last choices (the loop guard). */
const memory = new WeakMap<Room, {decisions: number; recent: string[][]}>();
const LOOP_WINDOW = 12, LOOP_LIMIT = 3;

/**
 * The network's candidates for a bot seat: cargo planner moves first, then the network's choice. It samples from its
 * move probabilities, as it played in training; the seed comes from the room, so a headless game replays the same.
 * Loop guard: a move the seat already chose LOOP_LIMIT times in its last LOOP_WINDOW choices is left out (a pay and
 * undo pair could otherwise repeat forever).
 * config.search (ms; unset: BOT_SEARCH.default headless, BOT_SEARCH.live in the room server): plan at play time (rl/search.ts) on the network's own move; not while cargo moves come first
 * (the server plays the cargo move, and asks again).
 */
let defaultSearch = BOT_SEARCH.default;
/** The room server plans for network bots by default (BOT_SEARCH.live); headless games keep 0 so a seed replays the same game. */
export function setLiveSearch(ms = BOT_SEARCH.live) { defaultSearch = ms; }
export function policyActions(room: Room, color: PlayerColor, seatIndex: number, config: BotConfig, seat?: Seat): RoomAction[] | null {
  const policy = loadPolicy(config.policy!);
  if (!policy) return null;
  const cargo = botActions(room, color, seatIndex, cargoPlanner, seat).filter(action => cargoMoves.has(action.type));
  const state = memory.get(room) ?? {decisions: 0, recent: [[], [], [], []]};
  memory.set(room, state);
  const recent = state.recent[seatIndex] ??= [];
  const all = agentLegalActions(room, seatIndex), keys = all.map(action => JSON.stringify(action));
  const open = all.filter((_, i) => recent.filter(key => key === keys[i]).length < LOOP_LIMIT);
  const legal = open.length ? open : all;
  if (!legal.length) return cargo.length ? cargo : null;
  const random = seededRandom(++state.decisions * 7919 + seatIndex * 104729 + (room.game?.turn ?? 0));
  const ms = config.search ?? defaultSearch;
  const index = ms > 0 && !cargo.length && legal.length > 1
    ? searchChoose(policy, room, seatIndex, legal, {ms, random, memoryRoom: room}).index
    : policy.choose(room, seatIndex, legal, {sample: true, random});
  const action = legal[index];
  recent.push(JSON.stringify(action));
  if (recent.length > LOOP_WINDOW) recent.shift();
  return [...cargo, action];
}

setPolicyHook(policyActions);

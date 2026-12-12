// Run headless games where bots hold every seat (sim.ts), and report how far they get.
// Usage: node --import tsx scripts/bot-sim.js [--players N] [--seconds S] [--seed N] [--dump FILE] [--config JSON] [--json] [--serve]
// --config takes {"bots": [BotConfig, ...], "hostBot": BotConfig, "heroes": [color, ...]}: settings for seats 2+ and seat 1,
// and the hero (by color) each seat's bot picks when it is free.
// --seed makes the game repeatable: the same seed and settings play the same game. Without it the seed is random.
// --json prints one line of game statistics (used by the Bot lab) instead of the debug report.
// --serve plays many games in one process (the Bot lab's workers): each stdin line is a game,
// {"game": N, "seed": N, "seconds": S, "config": {...}}, and its PROGRESS and STATS lines carry "game": N.
import { randomInt } from 'node:crypto';
import { createInterface } from 'node:readline';
import { SimGame, commerceStats } from '../sim.ts';
import { finalFameSources, playerFame, trackFameSources } from '../src/fame.ts';
import { palaces } from '../src/palaces.ts';

const flag = name => process.argv.indexOf(name);
const arg = (name, fallback) => { const i = flag(name); return i < 0 ? fallback : process.argv[i + 1]; };
const json = flag('--json') >= 0, serve = flag('--serve') >= 0;
// At most STORMY_SIM_SLOTS simulations (default 1) run at once on this machine: others wait here for a
// free slot, so parallel callers never stack more servers than asked for.
const { mkdirSync, rmSync, readFileSync, writeFileSync } = await import('node:fs');
const slots = Math.max(1, Math.min(64, Number(process.env.STORMY_SIM_SLOTS) || 1));
const lockBase = (await import('node:path')).join((await import('node:os')).tmpdir(), 'stormy-bot-sim.lock');
let lock;
for (;;) {
  for (let slot = 0; slot < slots && !lock; slot++) {
    const path = slot ? `${lockBase}.${slot}` : lockBase;
    try { mkdirSync(path); writeFileSync(path + '/pid', String(process.pid)); lock = path; } catch {
      let holder = 0; try { holder = Number(readFileSync(path + '/pid', 'utf8')); } catch {}
      let alive = false; try { if (holder) { process.kill(holder, 0); alive = true; } } catch {}
      if (holder && !alive) rmSync(path, { recursive: true, force: true });
    }
  }
  if (lock) break;
  await new Promise(resolve => setTimeout(resolve, 500));
}
const unlock = () => rmSync(lock, { recursive: true, force: true });
process.on('exit', unlock);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { unlock(); process.exit(1); });

/** Per-seat results read from the room's full state. */
export function gameStats(sim) {
  const room = sim.room;
  const game = room.game || {};
  return room.lobby.seats.map((seat, index) => {
    const player = game.players?.[seat.color] || {}, cargo = player.cargo || [];
    const allied = palaces.filter(palace => game.alliances?.[palace.id]?.includes(seat.color));
    return {
      seat: index, color: seat.color, config: seat.botConfig, fame: game.players ? playerFame(room, seat.color) : 0,
      ...(sim.commerce[index] ?? commerceStats()),
      fameSources: finalFameSources(room, seat.color), rivalTokensOnly: true,
      shipGifts: cargo.filter(gift => gift.slot && gift.kind !== 'damage' && gift.kind !== 'expert').length,
      damage: cargo.filter(gift => gift.kind === 'damage').length,
      alliances: allied.length, sacked: palaces.filter(palace => game.sackedPalaces?.[palace.id]?.includes(seat.color)).length,
      themesPlayed: sim.themesPlayed[index] ?? 0, visited: player.visitedPalaces?.length || 0, themeCards: player.themeHand?.length || 0,
      shipwrecked: !!player.shipwrecked, choseExit: sim.choseExit(index), exited: !!player.exitedBoard,
      helen: (game.helens || []).find(token => token.owner === seat.color)?.identity || null,
      redeemedFame: player.redeemedPhantomFame || 0,
    };
  });
}


/** Bot settings for seats 2+ from --config, or --players default bots. */
function simConfig(config, players, seed) {
  return { seed, hostBot: config.hostBot, bots: config.bots || Array.from({ length: players - 1 }, () => ({})), heroes: config.heroes };
}
/** Play one game to its end, a stall, or the time limit. progress gets the game now and then. */
export function playGame(config, seconds, progress) {
  const started = Date.now(), deadline = started + seconds * 1000;
  const sim = new SimGame(config);
  trackFameSources(sim.room);
  let last = 0, timedOut = false;
  let result = sim.run({ onStep: () => {
    if (sim.steps % 256) return;
    const now = Date.now();
    if (now > deadline) { timedOut = true; throw stop; }
    if (progress && now - last >= 100) { last = now; progress(sim, (now - started) / 1000); }
  } });
  return { sim, result: timedOut ? 'timeout' : result, seconds: (Date.now() - started) / 1000 };
}
const stop = new Error('time limit');
// run() stops at the first error; the time limit uses one to end the game early.
const run = (config, seconds, progress) => { try { return playGame(config, seconds, progress); } catch (err) { if (err !== stop) throw err; } };

const where = game => [game.phase, game.voyageStage, game.encounterStep, game.encounter?.name, game.stormGroup && 'group:' + game.stormGroup.stage, game.stormEncounter && 'storm:' + game.stormEncounter.stage, game.helenLook && 'look:' + game.helenLook.source,
  ...['zeusResponse','stormResponse','beggingResponse','diceResponse','soloStormResponse','interceptPlunder','trialMeeting','seaRepair'].filter(k => game[k])].filter(Boolean).join(' / ');
const progressLine = (sim, seconds, extra) => 'PROGRESS ' + JSON.stringify({ ...extra, turn: sim.game?.turn, phase: sim.game?.phase, seconds,
  players: sim.room.lobby.seats.map((seat, index) => ({ seat: index, color: seat.color, fame: sim.game?.players?.[seat.color] ? playerFame(sim.room, seat.color) : 0 })) });

/** The STATS line of a finished game. A stall keeps its room in a file, so it can be studied later. */
async function statsLine({ sim, result, seconds }, seed, extra) {
  const room = sim.room, g = room.game || {};
  let stall;
  if (result !== 'complete') {
    const { mkdirSync, writeFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const dir = join((await import('node:os')).tmpdir(), 'stormy-stalls');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${Date.now()}-turn${g.turn}.json`);
    writeFileSync(file, JSON.stringify({ ...room, recentActions: sim.recent }));
    stall = { where: where(g), active: g.activePlayer, botLines: [...sim.stuck].map(([color, at]) => `Bot ${color} has no accepted action at ${at}`), recentActions: sim.recent.slice(-8), file };
  }
  return 'STATS ' + JSON.stringify({ ...extra, result, seed, turn: g.turn, phase: g.phase, seconds, steps: sim.steps, stall, players: gameStats(sim) });
}

if (serve) {
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    const request = JSON.parse(line), seed = request.seed ?? randomInt(2 ** 31);
    const extra = { game: request.game };
    try {
      const played = run(simConfig(request.config || {}, 4, seed), request.seconds ?? 600, (sim, seconds) => console.log(progressLine(sim, seconds, extra)));
      console.log(await statsLine(played, seed, extra));
    } catch (err) { console.log('STATS ' + JSON.stringify({ ...extra, error: String(err?.stack || err).slice(0, 500) })); }
  }
} else {
  const config = JSON.parse(arg('--config', '{}'));
  const players = config.bots ? config.bots.length + 1 : Number(arg('--players', 4)), seconds = Number(arg('--seconds', 120));
  const seed = flag('--seed') >= 0 ? Number(arg('--seed')) : randomInt(2 ** 31);
  const played = run(simConfig(config, players, seed), seconds, json ? (sim, s) => console.log(progressLine(sim, s)) : undefined);
  const dump = flag('--dump');
  if (dump >= 0) (await import('node:fs')).writeFileSync(process.argv[dump + 1], JSON.stringify(played.sim.room));
  if (json) console.log(await statsLine(played, seed));
  else {
    const { sim, result } = played, g = sim.game || {};
    console.log(JSON.stringify({ result, seed, steps: sim.steps, seconds: played.seconds, turn: g.turn, phase: g.phase, voyageStage: g.voyageStage, encounterStep: g.encounterStep, activePlayer: g.activePlayer,
      encounter: g.encounter && Object.fromEntries(Object.entries(g.encounter).filter(([k]) => !/text|path|gifts$|art/.test(k))),
      stormGroup: g.stormGroup?.stage, stormEncounter: g.stormEncounter?.stage, helenLook: g.helenLook, upkeep: g.upkeep && { stage: g.upkeep.stage, ready: g.upkeep.ready, offer: g.upkeep.offer },
      responses: ['zeusResponse','stormResponse','beggingResponse','diceResponse','soloStormResponse'].filter(k => g[k]), lobby: sim.room.lobby?.heroSelection ? 'hero selection' : undefined,
      stuck: [...sim.stuck], recentActions: sim.recent.slice(-10) }, null, 1));
  }
}

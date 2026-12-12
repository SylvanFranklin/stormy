// Speed of headless games played the way a learning agent plays them: every seat picks one of its legal
// actions (here at random, one action type then one action), through SimGame.choices().
// Usage: node scripts/agent-bench.js [games] [first seed] [--all-cargo] [--forced] [--workers N]
// --all-cargo lists every cargo move to the agent instead of letting the cargo planner arrange cargo (autoCargo).
// --forced asks the agent even when a seat has a single legal action (choices skipForced off).
// --workers N plays the games in N worker threads (one game stream per core) and reports the total rate.
// Plain node (22.18 or later strips the types) runs it faster than node --import tsx.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { SimGame } from '../sim.ts';
import { seededRandom } from '../src/random.ts';

/** Play the games of these seeds; times count only the play, not the module loading. */
function play(seeds, {autoCargo, skipForced}) {
  let time = 0, decisions = 0, options = 0, complete = 0;
  for (const seed of seeds) {
    const sim = new SimGame({seed, bots: [{}, {}, {}], autoCargo}), random = seededRandom(seed), pick = list => list[Math.floor(random() * list.length)];
    const start = performance.now();
    for (let step = 0; step < 6000; step++) {
      const open = sim.choices({skipForced});
      if (!open.length) break;
      const {seat, legal} = pick(open), byType = {};
      for (const action of legal) (byType[action.type] ??= []).push(action);
      sim.act(seat, pick(byType[pick(Object.keys(byType))]));
      decisions++; options += legal.length;
    }
    time += performance.now() - start;
    if (sim.complete) complete++;
  }
  return {games: seeds.length, time, decisions, options, complete};
}

if (!isMainThread) parentPort.postMessage(play(workerData.seeds, workerData.options));
else {
  const args = process.argv.slice(2), at = args.indexOf('--workers'), workers = at >= 0 ? Math.max(1, Number(args[at + 1])) : 1;
  const numbers = args.filter((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--workers');
  const games = Number(numbers[0] ?? 5), first = Number(numbers[1] ?? 1);
  const options = {autoCargo: !args.includes('--all-cargo'), skipForced: !args.includes('--forced')};
  const seeds = Array.from({length: games}, (_, i) => first + i);
  const start = performance.now();
  // Worker k plays seeds k, k + N, k + 2N, ...
  const parts = workers === 1 ? [play(seeds, options)] : await Promise.all(Array.from({length: Math.min(workers, games)}, (_, k) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {workerData: {seeds: seeds.filter((_, i) => i % workers === k), options}});
    worker.once('message', resolve); worker.once('error', reject);
  })));
  const wall = performance.now() - start, sum = key => parts.reduce((total, part) => total + part[key], 0);
  const time = sum('time'), decisions = sum('decisions');
  console.log(JSON.stringify({...options, workers, games, complete: sum('complete'), msPerGame: Math.round(time / games), decisionsPerGame: Math.round(decisions / games),
    msPerDecision: +(time / decisions).toFixed(3), meanLegal: +(sum('options') / decisions).toFixed(1),
    wallSeconds: +(wall / 1000).toFixed(1), gamesPerSecond: +(games / wall * 1000).toFixed(2), decisionsPerSecond: Math.round(decisions / wall * 1000)}));
}

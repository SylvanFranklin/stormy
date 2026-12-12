/**
 * Mirrored evolution strategy in the real game. A table produces one or two gradient estimates.
 * node rl/captain-train.ts <run> <first seed> <generations> [games/generation] [initial weights or -] [mixed]
 */
import { writeFileSync, renameSync, mkdirSync, appendFileSync, existsSync } from 'node:fs';
import { seededRandom } from '../src/random.ts';
import { match, fitness } from './captain-match.ts';
import { generationLog } from './captain-log.ts';
import { readWeights, keys, vector, scales } from './captain-weights.ts';
import start from './captain-start.json' with {type:'json'};

const [run, seedText, genText, gamesText = '64', initial, mode = 'four'] = process.argv.slice(2);
const first = Number(seedText), generations = Number(genText), games = Number(gamesText);
if (!run || !/^[a-zA-Z0-9_-]+$/.test(run) || ![first,generations,games].every(n => Number.isSafeInteger(n) && n > 0)
    || !['four','mixed'].includes(mode)) throw new Error('Expected run name, first seed, generations and optional batch size, starting weights and mode');
const mixed = mode === 'mixed';
const dir = 'rl/runs/' + run;
if (existsSync(dir)) throw new Error('Use a new run name');
mkdirSync(dir,{recursive:true});
function save(name: string, data: object) {
  const path = dir + '/' + name + '.json';
  writeFileSync(path + '.tmp',JSON.stringify(data,null,2)+'\n');
  renameSync(path + '.tmp',path);
}
// Warm starts can come from a smaller feature set. New coefficients start at the documented prior.
const anchor = initial && initial !== '-' ? readWeights(initial,true) : start;
let model = anchor;
const rand = seededRandom(first * 99991);
const noise = () => Math.sqrt(-2 * Math.log(Math.max(1e-12,rand()))) * Math.cos(2 * Math.PI * rand());
const moment = vector(() => 0), variance = vector(() => 0);
const started = Date.now(), cpu = process.cpuUsage();
let played = 0;
save('settings',{first,generations,games,mode,initial});
save('g0',model);
for (let gen = 1; gen <= generations; gen++) {
  const t = (gen-1) / Math.max(1,generations-1);
  const sigma = mixed ? .65 - .43*t : .85 - .54*t;
  const fuzz = 0.18 - 0.13 * t;
  const gradient = vector(() => 0);
  const log = generationLog(gen);
  let complete = 0, steps = 0, pairs = 0;
  for (let g = 0; g < games; g++) {
    // Mixed training includes duels, three seats, four-seat self-play and fixed opponents.
    // Give some opponents a persistent preference throughout the game, not just a random action.
    const scenario = mixed ? played % 6 : 5;
    const size = Math.min(4,scenario + 2);
    const directions = scenario < 3 ? [vector(noise)] : [vector(noise),vector(noise)];
    const candidates = directions.flatMap(e => [1,-1].map(sign => ({model:vector(k => model[k] + sign * sigma * e[k] * scales[k]), fuzz})));
    if (size > candidates.length) {
      const style = (['host','negotiate','sack','challenge'] as const)[Math.floor(rand()*4)];
      candidates.push({model:{...anchor,[style]:anchor[style]+12},fuzz:fuzz/2});
      if (size === 4) candidates.push({model:anchor,fuzz:0});
    }
    const order = Array.from({length:size},(_,i) => i);
    for (let i = size-1; i; i--) { const j = Math.floor(rand()*(i+1)); [order[i],order[j]] = [order[j],order[i]]; }
    const result = match(first + played++, order.map(i => candidates[i]));
    if (!result.complete) {
      appendFileSync(dir + '/failures.jsonl',JSON.stringify(result)+'\n');
      continue;
    }
    complete++; steps += result.steps;
    // Seats are shuffled. Identify the trained pairs before counting their exits.
    log.record(played, result, i => order[i] < directions.length*2 ? 'learner' :
      candidates[order[i]].model === anchor ? 'anchor' : 'practice');
    for (let i = 0; i < directions.length; i++) {
      const advantage = fitness(result,order.indexOf(2*i)) - fitness(result,order.indexOf(2*i+1));
      for (const k of keys) gradient[k] += directions[i][k] * advantage;
      pairs++;
    }
  }
  if (complete < games * 0.95) throw new Error('Too many unfinished games');
  // Adam ascent in units of each feature's initial noise scale.
  model = vector(k => {
    const grad = gradient[k] / pairs;
    moment[k] = .8 * moment[k] + .2 * grad;
    variance[k] = .95 * variance[k] + .05 * grad * grad;
    const step = moment[k] / (1 - .8**gen) / (Math.sqrt(variance[k] / (1 - .95**gen)) + .005);
    const next = model[k] + (mixed ? .105 - .085*t : .19 - .14*t) * scales[k] * step;
    return Math.max(anchor[k] - scales[k]*4, Math.min(anchor[k] + scales[k]*4, next));
  });
  const seconds = (Date.now()-started)/1000;
  const used = process.cpuUsage(cpu);
  save('g'+gen,model);
  log.write(dir,{played, complete, steps, seconds, cpuSeconds:(used.user+used.system)/1e6,
    gps:+(played/seconds).toFixed(2), pairs, fuzz, sigma});
}

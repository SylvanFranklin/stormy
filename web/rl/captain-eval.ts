/**
 * Head-to-head tournament. One new seed per table, rotate through every assignment of seats.
 * node rl/captain-eval.ts <candidate> <opponent> <first seed> <games> [players=4] [candidate seats=2] [fixed]
 * A side is "Captain", a path to coefficients, "level5", or an installed PPO model, e.g. night2-best@300.
 */
import { readWeights } from './captain-weights.ts';
import diplomacyWeights from '../src/diplomacy-weights.json' with {type:'json'};
import { diplomacyPolicy, botPreset, BOT_SEARCH } from '../src/bot-config.ts';
import type { PlayerColor } from '../contracts.ts';
import { captainWeights, modelVersion } from '../src/captain-policy.ts';
import { loadPolicy } from '../policy-bots.ts';
import { match, counters, type Contestant } from './captain-match.ts';

const [candidate, opponent, firstText, gamesText, seatsText = '4', sizeText = '2', draft = 'open'] = process.argv.slice(2);
const first = Number(firstText), games = Number(gamesText), seats = Number(seatsText), size = Number(sizeText);
if (!candidate || !opponent || ![first,games,seats,size].every(n => Number.isSafeInteger(n) && n > 0)
    || seats > 4 || size >= seats || !['open','fixed'].includes(draft))
  throw new Error('Expected candidate, opponent, first seed, games, [player count, candidate count, open or fixed]');
const heroes = draft === 'fixed' ? (['yellow','green','red','blue'] as PlayerColor[]).slice(0,seats) : undefined;

function resolve(name: string): Contestant {
  if (name === diplomacyPolicy) return {model:diplomacyWeights};
  if (name === 'Captain') return {model:captainWeights};
  if (name.endsWith('.json')) return {model:readWeights(name)};
  if (/^level[1-5]$/.test(name)) return {bot:botPreset(Number(name[5])-1)};
  const [policy, budget] = name.split('@');
  const search = budget === undefined ? 0 : Number(budget);
  if (name.split('@').length > 2 || budget === '' || !Number.isSafeInteger(search) || search < BOT_SEARCH.min || search > BOT_SEARCH.max)
    throw new Error('Invalid PPO search budget in ' + name);
  if (!loadPolicy(policy)) throw new Error('No compatible weights for ' + policy);
  return {bot:{...botPreset(4),policy,search}};
}

const teams = [resolve(candidate), resolve(opponent)];
const versions = teams.map(side => 'model' in side ? modelVersion(side.model) : side.bot.policy ? loadPolicy(side.bot.policy)!.engine : 'built-in');
const assignments: number[][] = [];
for (let mask = 1; mask < 1 << seats; mask++) {
  const assignment = Array.from({length:seats}, (_,i) => mask & (1 << i) ? 0 : 1);
  if (assignment.filter(side => !side).length === size) assignments.push(assignment);
}
const summary = () => ({
  seats:0, fame:0, bank:0, wins:0, hero: {} as Record<string,{games:number; wins:number; fame:number}>,
  bySeat:Array.from({length:seats},() => ({games:0,wins:0,fame:0})),
  actions:counters(),
});
const results = [summary(), summary()];
let steps = 0, ties = 0, failed = 0;
const start = Date.now(), cpu = process.cpuUsage();
for (let n = 0; n < games; n++) {
  const assignment = assignments[n % assignments.length];
  const result = match(first+n,assignment.map(side => teams[side]),6000,heroes);
  steps += result.steps;
  if (!result.complete) { failed++; console.error(JSON.stringify(result)); }
  if (result.win.some(w => w > 0 && w < 1)) ties++;
  assignment.forEach((side,i) => {
    const row = results[side];
    row.seats++;
    row.fame += result.fame[i];
    row.bank += result.bank[i];
    row.wins += result.win[i];
    const hero = row.hero[result.heroes[i]] ??= {games:0,wins:0,fame:0};
    for (const group of [hero,row.bySeat[i]]) {
      group.games++; group.wins += result.win[i]; group.fame += result.fame[i];
    }
    for (const k of Object.keys(row.actions) as (keyof typeof row.actions)[]) row.actions[k] += result.counts[i][k];
  });
  if ((n+1)%Math.min(24,Math.max(1,Math.floor(games/10))) === 0)
    console.error(JSON.stringify({played:n+1,points:results[0].wins,failed,seconds:(Date.now()-start)/1000}));
}
// Approximate Wilson interval for the share of first places. Ties split a point, failures earn zero.
const share = results[0].wins / games, z = 1.96, denominator = 1+z*z/games;
const midpoint = (share + z*z/(2*games)) / denominator;
const radius = z * Math.sqrt((share * (1-share) + z*z/(4*games))/games) / denominator;
const used = process.cpuUsage(cpu);
console.log(JSON.stringify({candidate,opponent,versions,first,games,seats,size,draft,share,ci95:[midpoint-radius,midpoint+radius],
  expected:size/seats,failed,ties,steps,seconds:(Date.now()-start)/1000,cpuSeconds:(used.user+used.system)/1e6,
  results:results.map(row => ({...row,avgFame:row.fame/row.seats,avgBank:row.bank/row.seats}))},null,2));
if (failed) process.exitCode = 1;

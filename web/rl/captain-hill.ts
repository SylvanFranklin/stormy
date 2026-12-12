/**
 * Seeded local search for the deterministic player. Screen four players on the same deal,
 * then challenge the incumbent on fresh paired deals with the seats reversed.
 * node rl/captain-hill.ts RUN FIRST_SEED ROUNDS CHECKPOINT [SCREEN_DEALS] [PAIRED_DEALS] [--diplomacy] [--economy] [--commerce]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Coefficients } from '../src/captain-policy.ts';
import { seededRandom } from '../src/random.ts';
import { fitness, match } from './captain-match.ts';
import { generationLog } from './captain-log.ts';
import { economyKeys, readWeights, scales, vector } from './captain-weights.ts';

const commerce = process.argv.includes('--commerce');
const economy = process.argv.includes('--economy');
const diplomacy = process.argv.includes('--diplomacy');
const [run, seed, roundsText, path, screenText='16', pairsText='64'] = process.argv.slice(2).filter(arg => arg !== '--diplomacy' && arg !== '--economy' && arg !== '--commerce');
const first = Number(seed), rounds = Number(roundsText), screen = Number(screenText), pairs = Number(pairsText);
if (!run || !/^[a-zA-Z0-9_-]+$/.test(run) || !path || pairs < 2 ||
    ![first,rounds,screen,pairs].every(n => Number.isSafeInteger(n) && n > 0))
  throw Error('Expected run name, first seed, rounds, starting model, optional screen deals and paired deals');
const anchor = readWeights(path,true);
let champion = anchor;
// Give older models a chance to explore purchases before comparing mutations.
if (commerce && !anchor.oracle && !anchor.barter)
  champion = {...anchor, spend:2.5*anchor.palaceFame, oracle:5, barter:1};
else if (diplomacy && !economy && !commerce)
  champion = {...anchor, negotiate:anchor.negotiate + 10, influence:anchor.influence + 12,
    herald:anchor.herald + 4, rich:anchor.rich + 3, raid:anchor.raid - 2, rank:anchor.rank - 1};
const dir = 'rl/runs/' + run;
mkdirSync('rl/runs',{recursive:true});
mkdirSync(dir);
const save = (name: string, data: object) => writeFileSync(dir+'/'+name+'.json',JSON.stringify(data,null,2)+'\n');
save('settings',{first,rounds,path,screen,pairs,diplomacy,economy,commerce});
save('g0',champion);

const groups = {
  commerce:['barter','oracle','spend','transfer'],
  economy:economyKeys,
  voyage:['harbor','fresh','rank','near','noPort','burn','storm','endStorm','before','compare','acquire','raid','ally'],
  exits:['earlyWest','lateWest','lateStop','lastWest','westTime','shortfall','storm','endStorm'],
  pursuit:['meeting','edge','prey','unguarded','bounty','gear'],
  palace:['host','space','gifts','negotiate','influence','herald','sack','prize','loss','wounded','enemy','safe','recruit','rich','full','lateRaid'],
  trial:['challenge','advantage','defend','empty','loot','risk','counter','counterEdge','unpaid','threat'],
  cargo:['soldier','gear','metal'],
  draft:['paris','red','green','blue'],
  all:[] as string[],
};
const cycle: (keyof typeof groups)[] = commerce ? ['commerce'] : economy
  ? ['economy','economy','palace','economy','voyage']
  : diplomacy ? ['palace','voyage','palace','cargo'] : Object.keys(groups) as (keyof typeof groups)[];
const random = seededRandom(first * 3877);
function shuffle<T>(items: T[]): T[] {
  for (let i=items.length-1; i; i--) {
    const j = Math.floor(random()*(i+1));
    [items[i],items[j]] = [items[j],items[i]];
  }
  return items;
}
function rivals(group: keyof typeof groups, radius: number) {
  if (group === 'draft') {
    // Test neighboring preference orders directly. A small weight change often has no effect.
    const names = (groups.draft.slice() as (keyof Coefficients)[]).sort((a,b) => champion[b]-champion[a]);
    return names.slice(1).map((b,i) => {
      const a=names[i];
      return {...champion,[a]:champion[b],[b]:champion[a]};
    });
  }
  const change = () => vector(k =>
    group === 'all' || groups[group].includes(k) ? radius * scales[k] * (random()*2-1) : 0);
  const d = change(), e = change();
  return [vector(k=>champion[k]+d[k]),vector(k=>champion[k]-d[k]),vector(k=>champion[k]+2*e[k])];
}

let played=0, accepted=0;
const start=Date.now();
for (let gen=1; gen<=rounds; gen++) {
  const group=cycle[(gen-1)%cycle.length];
  const radius=2.25 - 1.7*(gen-1)/Math.max(1,rounds-1);
  const models=[champion,...rivals(group,radius)];
  const log=generationLog(gen);
  const deal=first+(gen-1)*(screen+pairs);
  function play(seed: number, table: Coefficients[], anchorSeat = -1) {
    const result=match(seed,table.map(model=>({model})));
    if (!result.complete) {
      save('failure',{result,table});
      throw Error('Unfinished game at seed '+seed);
    }
    played++;
    log.record(played,result,i => i === anchorSeat ? 'anchor' : table[i] === champion ? 'champion' : 'challenger');
    // Reward retained value, never the number of moves taken to reach it.
    const score = result.counts.map((stats,i) => fitness(result,i)
      + (diplomacy ? 0.4 * stats.alliances : 0) + (economy ? stats.allyFame / 30 : 0));
    return {score,win:result.win};
  }
  // Rotate all four models through every seat before changing the deal.
  const scores=[0,0,0,0], wins=[0,0,0,0];
  for (let n=0; n<screen; n++) {
    const order=shuffle([0,1,2,3]);
    for (let j=0; j<4; j++) {
      const result=play(deal+n,order.map(i=>models[i]));
      order.forEach((i,seat) => {
        scores[i]+=result.score[seat];
        wins[i]+=result.win[seat];
      });
      order.push(order.shift()!);
    }
  }
  const top=scores.indexOf(Math.max(...scores));
  const best=scores[top]>scores[0]+1e-9 ? top : 0;
  let gain=0, sumSquares=0, lead=0, promoted=false, error=0;
  if (best) {
    // Keep one opponent unchanged at three-seat tables. At two or four seats swap all
    // players in the second game, so a strong draft position benefits each side equally.
    for (let n=0; n<pairs; n++) {
      const order=shuffle(n%4===0 ? [1,-1] : n%4===1 ? [1,-1,0] : [1,-1,1,-1]);
      const teamSize=order.length===4 ? 2 : 1;
      let margin=0;
      for (const sign of [1,-1]) {
        const table=order.map(i=>i===0 ? anchor : i*sign>0 ? models[best] : champion);
        const result=play(deal+screen+n,table,order.indexOf(0));
        order.forEach((i,seat) => {
          margin+=sign*i*result.score[seat]/(2*teamSize);
          lead+=sign*i*result.win[seat];
        });
      }
      gain+=margin;
      sumSquares+=margin*margin;
    }
    gain/=pairs;
    error=Math.sqrt(Math.max(0,sumSquares-pairs*gain*gain)/(pairs*(pairs-1)));
    // A search filter only. Report strength on untouched seeds after all selection.
    if (lead >= 0 && gain > Math.max(0.001,0.75*error)) {
      champion=models[best];
      promoted=true;
      accepted++;
    }
  }
  // The counters already include individual trial wins. Keep the tournament points separate.
  save('g'+gen,champion);
  log.write(dir,{deal,group,radius,scores,firstPlaces:wins,best,gain,error,lead,promoted,accepted,played,
    seconds:(Date.now()-start)/1000});
}

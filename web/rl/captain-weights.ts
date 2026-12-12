/** Training tooling only. Keep file access out of the browser policy. */
import { readFileSync } from 'node:fs';
import type { Coefficients } from '../src/captain-policy.ts';
import start from './captain-start.json' with {type:'json'};

export const economyKeys: (keyof Coefficients)[] = ['reserve','palaceFame','frontFace','garrison','commodity','merge','transfer','spend'];
export const keys = Object.keys(start) as (keyof Coefficients)[];
export const vector = (fn: (key:keyof Coefficients) => number) => Object.fromEntries(keys.map(k => [k,fn(k)])) as Coefficients;

export function readWeights(path: string, warm = false): Coefficients {
  const data = JSON.parse(readFileSync(path,'utf8'));
  const names = Object.keys(data);
  if (!names.length || names.some(k => !Object.hasOwn(start,k))) throw Error('Unknown weight schema in ' + path);
  // A checkpoint predating upkeep must still replay its original pass-only policy.
  if (economyKeys.every(key => !Object.hasOwn(data,key))) {
    for (const key of economyKeys) data[key] = 0;
  }
  if (!('barter' in data) && !('oracle' in data)) Object.assign(data,{barter:0,oracle:0});
  return vector(key => {
    const value = warm && !Object.hasOwn(data,key) ? start[key] : data[key];
    if (!Number.isFinite(value)) throw Error('Missing or invalid weight ' + key + ' in ' + path);
    return value;
  });
}

/** Typical perturbation of each feature in the self-play and hill-climbing runs. */
export const scales: Coefficients = {
  paris:4, red:2, blue:2, green:2, harbor:3, fresh:2, rank:1.2, near:0.8, noPort:1, burn:0.8,
  storm:4, endStorm:3, before:0.5, compare:2, acquire:3, raid:2, ally:2,
  earlyWest:0.8, lateWest:1.8, lateStop:3, lastWest:2, meeting:2.5, edge:1.8, prey:2,
  challenge:1.5, advantage:1.2, defend:2, empty:2, loot:2, risk:2, host:2, space:2, gifts:1.8,
  negotiate:3, influence:4, herald:2.5, sack:3, prize:3, loss:1.5, wounded:2, enemy:2, safe:2,
  westTime:2, shortfall:2, unguarded:1.5, bounty:2, counter:2, counterEdge:1, unpaid:2, threat:2,
  recruit:2, rich:2, full:2, lateRaid:2,
  barter:1, oracle:3, reserve:1, palaceFame:1, frontFace:1, garrison:3, commodity:2, merge:2, transfer:2, spend:4,
  soldier:3, gear:3, metal:1,
};

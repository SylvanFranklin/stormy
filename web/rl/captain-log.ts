import { appendFileSync } from 'node:fs';
import { heroNames } from '../src/heroes.ts';
import { counters, type Outcome } from './captain-match.ts';

type Role = 'learner' | 'practice' | 'anchor' | 'champion' | 'challenger';
const header = 'Generation,Game,Seed,Seat,Hero,Role,Chose to leave map,Left map';

/** Buffer one generation. A repeated deal in the hill climb still has a distinct game number. */
export function generationLog(gen: number) {
  const totals = counters();
  const keys = Object.keys(totals) as (keyof typeof totals)[];
  const rows: string[] = [];
  let learnerSeats = 0, learnerChoices = 0, learnerExits = 0;

  function record(game: number, result: Outcome, roleAt: (seat: number) => Role) {
    if (!result.complete) return;
    result.counts.forEach((counts, i) => {
      const role = roleAt(i);
      for (const key of keys) totals[key] += counts[key];
      if (role === 'learner') {
        learnerSeats++;
        learnerChoices += counts.exitChoices;
        learnerExits += counts.exits;
      }
      rows.push([gen, game, result.seed, i+1, heroNames[result.heroes[i]], role,
        counts.exitChoices ? 'yes' : 'no', counts.exits ? 'yes' : 'no'].join(','));
    });
  }

  function write(dir: string, fields: object) {
    const seats = rows.length;
    if (!seats) throw Error('No completed games in generation ' + gen);
    const row = {gen, ...fields, ...totals, seats, stayed:seats-totals.exits,
      exitRate:totals.exits/seats, exitChoiceRate:totals.exitChoices/seats,
      ...(learnerSeats && {learnerSeats, learnerExitRate:learnerExits/learnerSeats,
        learnerExitChoiceRate:learnerChoices/learnerSeats})};
    const line = JSON.stringify(row);
    appendFileSync(dir+'/exits.csv', (gen === 1 ? header+'\n' : '') + rows.join('\n')+'\n');
    appendFileSync(dir+'/progress.jsonl', line+'\n');
    console.log(line);
  }

  return {record, write};
}

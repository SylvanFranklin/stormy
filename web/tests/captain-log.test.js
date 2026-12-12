import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generationLog } from '../rl/captain-log.ts';
import { counters } from '../rl/captain-match.ts';
import { trainingRows, trainingRuns } from '../training-log.ts';

test('the Training tab can open either published Captain run and poll for later generations', () => {
  const runs = trainingRuns();
  for (const [name, length] of [['captain/c01',80],['captain/c02',120]]) {
    const listed = runs.filter(run => run.name === name);
    assert.equal(listed.length,1);
    assert.equal(listed[0].checkpoint,false);
    const rows = trainingRows(name);
    assert.equal(rows.length,length);
    assert.deepEqual(trainingRows(name,length-1),[rows.at(-1)]);
    assert.deepEqual(trainingRows(name,length),[]);
    for (const row of rows) {
      assert.equal(row.exitRate,row.exits / row.seats);
      assert.equal(row.exitChoiceRate,undefined);
    }
  }
});

test('exit logs separate interrupted choices, finished exits and learner seats', t => {
  const dir = mkdtempSync(join(tmpdir(), 'captain-log-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const game = {seed:42, complete:true, heroes:['red','green','yellow'], counts:[
    {...counters(), exitChoices:1},
    {...counters(), exitChoices:1, exits:1},
    counters(),
  ]};
  const training = generationLog(1);
  training.record(1, {...game, complete:false}, () => 'learner');
  training.record(2, game, i => ['learner','practice','learner'][i]);
  training.write(dir, {complete:1});
  const hill = generationLog(2);
  for (const n of [3,4]) hill.record(n, game, i => ['anchor','champion','challenger'][i]);
  hill.write(dir, {played:4});

  const lines = file => readFileSync(join(dir,file),'utf8').trim().split('\n');
  const rows = lines('exits.csv');
  assert.equal(rows.length,10);
  assert.deepEqual(rows.slice(0,4),[
    'Generation,Game,Seed,Seat,Hero,Role,Chose to leave map,Left map',
    '1,2,42,1,Odysseus,learner,yes,no',
    '1,2,42,2,Menelaos,practice,yes,yes',
    '1,2,42,3,Paris,learner,no,no',
  ]);
  assert.equal(rows[4],'2,3,42,1,Odysseus,anchor,yes,no');
  assert.equal(rows[7],'2,4,42,1,Odysseus,anchor,yes,no');
  const [a,b] = lines('progress.jsonl').map(line => JSON.parse(line));
  assert.deepEqual([a.seats,a.exitChoices,a.exits,a.stayed],[3,2,1,2]);
  assert.deepEqual([a.exitChoiceRate,a.exitRate],[2/3,1/3]);
  assert.deepEqual([a.learnerSeats,a.learnerExitChoiceRate,a.learnerExitRate],[2,1/2,0]);
  assert.deepEqual([b.seats,b.exitChoices,b.exits,b.stayed],[6,4,2,4]);
  assert.ok(!('learnerSeats' in b));
});

test('historical exit percentages use the ships in completed games of each size', () => {
  const file = new URL('../rl/captain-history.csv',import.meta.url);
  const [columns,...rows] = readFileSync(file,'utf8').trim().split(/\r?\n/).map(row => row.split(','));
  let ships = 0, exits = 0;
  for (const row of rows) {
    const get = name => row[columns.indexOf(name)];
    const gen = Number(get('Generation'));
    // The mixed schedule repeats over three 64-game batches. Seed 465157 failed with four seats.
    const seats = get('Run') === 'c01' ? 48*4 : [223,223,226][(gen-1)%3] - (gen === 81 ? 4 : 0);
    const left = Number(get('Board exits'));
    assert.equal(Number(get('Ships')),seats);
    assert.equal(Number(get('Stayed on map')),seats-left);
    assert.equal(get('Left map (%)'),(100*left/seats).toFixed(2));
    ships += seats;
    exits += left;
  }
  assert.deepEqual([rows.length,ships,exits],[200,42236,29796]);
});

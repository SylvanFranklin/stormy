// Play games with random legal actions and report what breaks.
// Usage: node --import tsx scripts/sim-fuzz.js [games] [first seed] [--steps N] [--json] [--trace] [--auto-cargo] [--agent]
// --auto-cargo lets the cargo planner arrange cargo (SimConfig.autoCargo), as agents play.
// --agent plays from the agents' lists (sim.ts agentActions: no undo, the loop guard) and reports agent decisions per game.
// --trace adds the last 12 steps (action, phase, active hero) to each problem.
// Each step a seat that has a decision sends a random legal action (sim.ts legalActions): first a
// random action type, then a random action of that type, so rare actions come up as often as common ones.
// Cargo moves get less weight, and after a long run of only cargo moves a bot makes the move.
// A dead end's room is saved in stormy-fuzz/ in the temporary directory.
// It reports, with the seed and step to replay them:
//   error        an action threw inside the rules engine
//   rejected     a listed legal action was rejected when sent
//   dead-end     the game is not over and no seat has a legal action
//   silent       an action was rejected but changed the room (the server saves it but sends no view)
//   leak         a seat's view shows another hero's hand
//   fame         a hero's Fame is not a whole number
// and the action types it used, so gaps in coverage show.
import { SimGame } from '../sim.ts';
import { seededRandom } from '../src/random.ts';
import { playerFame } from '../src/fame.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const flag = name => process.argv.indexOf(name);
const numbers = process.argv.slice(2).filter((arg, i, all) => !arg.startsWith('--') && !all[i - 1]?.startsWith('--'));
const games = Number(numbers[0] ?? 5), first = Number(numbers[1] ?? 1);
const trace = flag('--trace') >= 0, autoCargo = flag('--auto-cargo') >= 0, agent = flag('--agent') >= 0;
const maxSteps = flag('--steps') >= 0 ? Number(process.argv[flag('--steps') + 1]) : 20000, json = flag('--json') >= 0;

const problems = [], used = {}, offered = {};
const cargoTypes = new Set(['move-cargo', 'flip-cargo', 'stack-gifts', 'split-gift', 'transfer-cargo', 'auto-merge-gifts', 'move-upkeep-gift', 'flip-upkeep-gift', 'move-all-upkeep-gifts', 'repair-with-rope']);
/** Keep a dead end's room, to load with SimGame.fromRoom. */
function dump(sim, seed) {
  const dir = join(tmpdir(), 'stormy-fuzz'); mkdirSync(dir, {recursive: true});
  const file = join(dir, `seed${seed}-step${sim.steps}.json`);
  writeFileSync(file, JSON.stringify(sim.room));
  return file;
}
const summary = {games: 0, complete: 0, unfinished: 0, steps: 0, turns: [], ...(agent ? {decisions: []} : {})};
const where = game => [game.phase, game.voyageStage, game.encounterStep, game.encounter?.name, game.stormEncounter?.stage, game.stormGroup?.stage].filter(Boolean).join('/');

for (let seed = first; seed < first + games; seed++) {
  const sim = new SimGame({seed, hostBot: {}, bots: [{}, {}, {}], autoCargo}), random = seededRandom(seed * 31 + 7);
  const pick = list => list[Math.floor(random() * list.length)];
  const history = [];
  const report = (kind, detail) => { problems.push({kind, seed, step: sim.steps, at: sim.game ? where(sim.game) : 'lobby', turn: sim.game?.turn, ...detail, ...(trace ? {trace: history.slice(-12)} : {})}); };
  let errors = 0, cargoRun = 0, decisions = 0;
  const list = seat => agent ? sim.agentActions(seat) : sim.legalActions(seat);
  while (sim.steps < maxSteps) {
    sim.settle();
    if (sim.complete) break;
    // Seats with a decision first; when none of them can act, every seat is asked.
    let choices = sim.deciding().map(seat => ({seat, legal: list(seat)})).filter(choice => choice.legal.length);
    if (!choices.length) choices = sim.room.lobby.seats.map((_, seat) => ({seat, legal: list(seat)})).filter(choice => choice.legal.length);
    if (!choices.length) { report('dead-end', {recent: sim.recent.slice(-6), file: dump(sim, seed)}); break; }
    const {seat, legal} = pick(choices);
    const byType = {};
    for (const action of legal) { (byType[action.type] ??= []).push(action); offered[action.type] = (offered[action.type] || 0) + 1; }
    // Random cargo moves rarely reach a layout that lets the game go on. After a run of them, a bot moves instead.
    const progress = Object.keys(byType).filter(type => !cargoTypes.has(type));
    cargoRun = progress.length ? 0 : cargoRun + 1;
    if (cargoRun > 30 && sim.botMove()) { cargoRun = 0; sim.steps++; continue; }
    const action = pick(byType[pick(progress.length && random() < 0.8 ? progress : Object.keys(byType))]);
    used[action.type] = (used[action.type] || 0) + 1;
    if (legal.length > 1) decisions++;
    const before = JSON.stringify(sim.room);
    if (trace) { const g = sim.game; history.push(`${sim.room.lobby.seats[seat].color} ${JSON.stringify(action).slice(0, 90)} | ${g ? where(g) : ''} active ${g?.activePlayer} queue ${JSON.stringify(g?.interVoyageQueue)}`); }
    if (!sim.act(seat, action)) { report('rejected', {seat, action, file: dump({room: JSON.parse(before), steps: sim.steps}, seed)}); break; }
    sim.steps++;
    for (const error of sim.errors.slice(errors)) report('error', {seat: error.seat, action: error.action, error: error.error.split('\n').slice(0, 4).join(' | ')});
    errors = sim.errors.length;
    for (const change of sim.silent.splice(0)) report('silent', {seat: change.seat, action: change.action});
    if (sim.steps % 25 === 0 && sim.game) {
      for (const [index, viewer] of sim.room.lobby.seats.entries()) {
        const view = sim.observe(index);
        for (const [color, player] of Object.entries(view.game?.players || {})) if (color !== viewer.color && (player.themeHand?.length || player.voyageHand?.length)) report('leak', {viewer: viewer.color, of: color});
      }
      for (const color of Object.keys(sim.game.players)) { const fame = playerFame(sim.room, color); if (!Number.isInteger(fame)) report('fame', {color, fame}); summary.lowestFame = Math.min(summary.lowestFame ?? 0, fame); }
    }
  }
  summary.games++; summary.steps += sim.steps; summary.turns.push(sim.game?.turn ?? 0);
  if (agent) summary.decisions.push(decisions);
  if (sim.complete) summary.complete++; else summary.unfinished++;
  if (!json) console.log(`seed ${seed}: ${sim.complete ? 'complete' : 'unfinished at ' + (sim.game ? where(sim.game) : 'lobby')} after ${sim.steps} steps, turn ${sim.game?.turn}`);
}
const types = Object.keys({...offered, ...used}).sort();
const result = {summary, problems: problems.length, byKind: problems.reduce((count, p) => (count[p.kind] = (count[p.kind] || 0) + 1, count), {}),
  coverage: Object.fromEntries(types.map(type => [type, `${used[type] || 0}/${offered[type] || 0}`])), first: problems.slice(0, 20)};
console.log(json ? JSON.stringify(result) : JSON.stringify(result, null, 1));

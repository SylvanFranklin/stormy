/** Training and tournaments share the room engine, bot priority and action acceptance used in live play. */
import type { BotConfig } from '../src/bot-config.ts';
import { botPreset } from '../src/bot-config.ts';
import { botActions, captainActions } from '../src/bot.ts';
import { captainPlan } from '../src/captain.ts';
import { scoreMoves, type Coefficients } from '../src/captain-policy.ts';
import { finalFameSources, trackFameSources, playerFame, trialTokenFame } from '../src/fame.ts';
import { possibleNow } from '../src/legal-actions.ts';
import { currentPicker } from '../src/hero-selection.ts';
import { seededRandom } from '../src/random.ts';
import { themeCardName } from '../src/theme-implementation.ts';
import type { PlayerColor } from '../contracts.ts';
import { SimGame, commerceStats } from '../sim.ts';

export type Contestant = {model: Coefficients; fuzz?: number} | {bot: BotConfig};
const seatConfig = (side: Contestant) => 'bot' in side ? side.bot : {...botPreset(4), policy:'Captain'};
export const counters = () => ({hospitality:0, diplomacy:0, sack:0, challenges:0, fights:0, declined:0, wins:0, losses:0, spoils:0,
  dice:0, hidden:0, surprises:0, alliances:0, allyFame:0, stores:0, flips:0, merges:0, ...commerceStats(), sacked:0, exitChoices:0, exits:0, moves:0, fuzzed:0, decisions:0});

/** A separate exploration stream for each player keeps game randomness independent of mutations. */
export function match(seed: number, sides: Contestant[], limit = 6000, heroes?: PlayerColor[]) {
  const sim = new SimGame({seed, hostBot:seatConfig(sides[0]), bots:sides.slice(1).map(seatConfig), advancedTrialCombat:false, heroes});
  const room = sim.room, seats = room.lobby.seats;
  trackFameSources(room);
  // For an optional fixed-hero comparison, use the same legal picks even for a network that
  // would override a seat's preferred hero. Ordinary training and tournaments include the draft.
  while (heroes && room.lobby.heroSelection) {
    const i = currentPicker(room.lobby.heroSelection);
    if (i === undefined || !sim.act(i,{type:'pick-hero',hero:heroes[i]},{auto:true})) throw Error('Invalid hero assignment');
    sim.steps++;
  }
  const random = seats.map((_,i) => seededRandom(seed * 37 + i + 32313));
  const counts = seats.map(counters);
  let stalled = false;
  while (!sim.complete && sim.steps < limit) {
    if (sim.automate()) { sim.steps++; continue; }
    let moved = false;
    for (const i of sim.deciding()) {
      const seat = seats[i], side = sides[i], stats = counts[i], color = seat.color;
      let actions;
      if ('model' in side) {
        const plan = captainPlan(room, seat, i);
        let scores: number[] | undefined;
        if (plan.length > 1) {
          stats.decisions++;
          const kind = plan[0].action.type;
          // A random palace choice or trial decision changes the rest of the game. Occasionally
          // perturb a voyage or pick too, so the learners see unfamiliar routes and heroes.
          const rate = kind === 'choose-palace-action' || kind === 'trial-meeting-choice' ? 1 :
            kind === 'trial-challenge-response' ? .5 : kind === 'pick-hero' ? 2 : 0.18;
          if (side.fuzz && random[i]() < side.fuzz * rate) {
            scores = scoreMoves(plan.map(p => p.features), side.model);
            scores[Math.floor(random[i]() * plan.length)] += 1000;
            stats.fuzzed++;
          }
        }
        actions = captainActions(room, seat, i, side.model, plan, scores);
      } else actions = botActions(room, color, i, seat.botConfig, seat);
      // Skip known rejections without making a copy of the room or committing a move directly.
      // Short lists (e.g. a ranked voyage) normally succeed on the first try.
      const possible = actions.length > 6 && !room.lobby.heroSelection && !actions[0].node ? possibleNow(room,color) : undefined;
      for (const a of actions) {
        if (possible && !possible(a)) continue;
        if (!sim.act(i, a, {auto:true})) continue;
        moved = true;
        stats.moves++;
        if (a.type === 'move-upkeep-gift' && a.slot === 'stored') stats.stores++;
        if (a.type === 'flip-upkeep-gift') stats.flips++;
        if (a.type === 'stack-gifts' && sim.game.phase === 'upkeep') stats.merges++;
        if (a.type === 'choose-palace-action' && (a.choice === 'hospitality' || a.choice === 'sack' || a.choice === 'diplomacy')) stats[a.choice]++;
        if (a.type === 'trial-meeting-choice' && a.choice === 'yes') stats.challenges++;
        if (a.type === 'trial-challenge-response' && a.choice === 'decline') stats.declined++;
        if (a.type === 'trial-challenge-response' && a.choice === 'hidden') stats.hidden++;
        if (a.type === 'play-theme' && themeCardName(a.path) === 'night-attack') stats.surprises++;
        if (a.type === 'trial-take-spoil') stats.spoils++;
        const meeting = sim.game?.trialMeeting;
        if (a.type === 'trial-challenge-response' && a.choice === 'accept') {
          if (!meeting?.simple || room.trialCombat) throw new Error('Expected a simple trial');
          for (const c of meeting.players) counts[seats.findIndex(s => s.color === c)].fights++;
        }
        if (a.type === 'play-dice-theme' && meeting?.simple) stats.dice++;
        if (a.type === 'trial-done' && meeting?.simple?.result?.winner) {
          for (const c of meeting.players) counts[seats.findIndex(s => s.color === c)][c === meeting.simple.result.winner ? 'wins' : 'losses']++;
        }
        break;
      }
      if (moved) break;
    }
    if (!moved) { stalled = true; break; }
    sim.steps++;
  }
  if (sim.errors.length) throw new Error('seed ' + seed + ': ' + JSON.stringify(sim.errors[0]));
  const fame = seats.map(s => playerFame(room,s.color));
  const bank = seats.map(s => trialTokenFame(sim.game,s.color));
  const best = Math.max(...fame), ties = fame.filter(f => f === best).length;
  const win = fame.map(f => sim.complete && f === best ? 1 / ties : 0);
  for (let i = 0; i < seats.length; i++) {
    const color = seats[i].color;
    Object.assign(counts[i],sim.commerce[i]);
    counts[i].exitChoices = Number(sim.choseExit(i));
    counts[i].exits = Number(!!sim.game.players[color]?.exitedBoard);
    counts[i].sacked = Object.values(sim.game.sackedPalaces || {}).filter(colors => colors.includes(color)).length;
    counts[i].allyFame = finalFameSources(room,color).allyGifts;
    counts[i].alliances = Object.values(sim.game.alliances || {}).filter(colors => colors.includes(color)).length;
  }
  return {seed, steps:sim.steps, complete:sim.complete, stalled, fame, bank, win, counts, heroes:seats.map(s => s.color),
    failure:sim.complete ? undefined : {phase:sim.game.phase, turn:sim.game.turn, recent:sim.recent}};
}

export type Outcome = ReturnType<typeof match>;
/** Split ties. Reward the relative bank as well,
 * including when the winner has a large lead. Empty stacks never pay a fictitious bounty. */
export function fitness(result: Outcome, index: number) {
  if (!result.complete) return -1;
  const f = result.fame[index], bank = result.bank[index];
  let total = 0;
  for (let i = 0; i < result.fame.length; i++) if (i !== index) {
    total += 0.30 * Math.sign(f - result.fame[i]) + 0.18 * Math.tanh((f - result.fame[i]) / 140)
      + 0.16 * Math.tanh((bank - result.bank[i]) / 50);
  }
  return 0.36 * result.win[index] + total / (result.fame.length - 1);
}

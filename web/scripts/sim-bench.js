// Speed of headless games: node --import tsx scripts/sim-bench.js [games] [difficulty] [first seed]
// Prints one line per game, then the mean time per game and the steps per second.
import { SimGame } from '../sim.ts';
import { playerFame } from '../src/fame.ts';
const games = Number(process.argv[2] || 5), level = Number(process.argv[3] ?? 4), first = Number(process.argv[4] ?? 1);
const config = {difficulty: level};
let wall = 0, steps = 0;
for (let seed = first; seed < first + games; seed++) {
  const start = performance.now();
  const sim = new SimGame({seed, hostBot: config, bots: [config, config, config]});
  const result = sim.run();
  const ms = performance.now() - start;
  wall += ms; steps += sim.steps;
  const game = sim.room.game;
  console.log(JSON.stringify({seed, result, ms: Math.round(ms), steps: sim.steps, turn: game?.turn, fame: sim.room.lobby.seats.map(seat => game?.players?.[seat.color] ? playerFame(sim.room, seat.color) : 0), ...(result === 'complete' ? {} : {stuck: [...sim.stuck], recent: sim.recent.slice(-6)})}));
}
console.log(`mean ${Math.round(wall / games)} ms per game, ${Math.round(steps / wall * 1000)} steps/s`);

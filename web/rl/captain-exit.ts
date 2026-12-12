/**
 * Expected voyage cards to reach a west exit. Value iteration averages over all 64 winds, with
 * the choice to burn a bad card. Docking early costs the rest of that year's voyage (1.5 cards
 * on average). The policy also sees the actual remaining weeks, storms and closed palaces.
 *
 * Run from web after a change to the board or voyage cards:
 * node rl/captain-exit.ts > src/captain-exit.json
 */
import { exitNodes, gridNodes, normalizedNode, reachableNodes, voyageCards } from '../src/voyage.ts';

const index = new Map(gridNodes.map((node,i) => [node.id,i]));
const options = gridNodes.map(origin => voyageCards.map(card => reachableNodes(normalizedNode(origin),card.id)
  .filter(dest => !dest.route.slice(1,-1).some(id => exitNodes.has(id)))
  .map(dest => ({index:index.get(dest.id)!, delay:dest.palace ? 1.5 : 0}))));
// The artwork grid includes isolated circles outside the sailing network. Give those the
// same finite sentinel as stepsBetween so they cannot prevent convergence on the actual map.
const connected = new Set(gridNodes.flatMap((node,i) => exitNodes.has(node.id) ? [i] : []));
for (let old = -1; old !== connected.size;) {
  old = connected.size;
  for (let i = 0; i < gridNodes.length; i++) {
    if (!connected.has(i) && options[i].some(moves => moves.some(m => connected.has(m.index)))) connected.add(i);
  }
}
let cost: number[] = gridNodes.map((_,i) => connected.has(i) ? 0 : 99);
for (let n = 0; n < 100; n++) {
  const next = gridNodes.map((node,i) => {
    if (!connected.has(i)) return 99;
    if (exitNodes.has(node.id)) return 0;
    let sum = 0;
    for (const moves of options[i]) {
      let best = cost[i];
      for (const move of moves) best = Math.min(best, cost[move.index]+move.delay);
      sum += best;
    }
    return 1 + sum / voyageCards.length;
  });
  const change = Math.max(...next.map((v,i) => Math.abs(v-cost[i])));
  cost = next;
  if (change < 0.0001) break;
  if (n === 99) throw Error('Exit estimate did not converge');
}
if (cost.some(value => !Number.isFinite(value) || value >= 100)) throw Error('Unreachable exit');
console.log(JSON.stringify(Object.fromEntries(gridNodes.map((node,i) => [node.id, +cost[i].toFixed(2)])),null,2));

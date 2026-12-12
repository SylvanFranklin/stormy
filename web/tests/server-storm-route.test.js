import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, send } from './helpers/server.js';
import { gridNodes, normalizedNode, reachableNodes } from '../src/voyage.ts';
import { stormSites, boardSize } from '../src/board-sites.ts';
import { seaAt, shipWater } from '../src/storm-resolution.ts';

const pos=p=>({x:p.x/boardSize.width,y:p.y/boardSize.height});
test('a voyage crossing a storm stops on the first affected circle',async()=>{
  const nodes=new Map(gridNodes.map(n=>[n.id,n])); let found;
  for (const storm of stormSites) {
    const sea=seaAt(pos(storm));
    for (const origin of gridNodes.filter(n=>!n.palace && !shipWater(pos(n),sea))) {
      const destination=reachableNodes(pos(origin),'winter-12').find(n=>n.route.length>2 && !shipWater(pos(n),sea) && n.route.slice(1,-1).some(id=>shipWater(pos(nodes.get(id)),sea)));
      if (destination) { found={storm,sea,origin,destination}; break; }
    }
    if (found) break;
  }
  assert.ok(found);
  const {storm,sea,origin,destination}=found, first=destination.route.slice(1).find(id=>shipWater(pos(nodes.get(id)),sea));
  const card='/cards/voyage/012-winter-12.webp';
  await withServer({rooms:{test:{boardVersion:2,storm:pos(storm),pieces:{blue:pos(origin)},voyages:{blue:'winter-12'},voyageInPlay:{blue:card},game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',players:{blue:{voyageHand:[card],cargo:[]}},helens:[]}}}},async server=>{
    const {socket}=await server.open('room=test');
    const result=await send(socket,{type:'move-ship',ship:'blue',node:destination.id});
    assert.deepEqual(result.pieces.blue,normalizedNode(nodes.get(first)));
    assert.equal(result.game.stormEncounter.stage,'roll'); assert.equal(result.game.stormEncounter.pendingVoyage,true);
    assert.ok(result.game.players.blue.voyageHand.includes(card));
  });
});

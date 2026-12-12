import palaces from '../src/palaces.json' with {type:'json'};
import { test } from 'node:test';
import assert from 'node:assert/strict';
import grid from '../src/board-grid.json' with {type:'json'};
import { voyageCards, nearestGridNode, reachableNodes, reachableFor, normalizedNode } from '../src/voyage.ts';
import { wreckSites, normalized } from '../src/board-sites.ts';

const edges = new Set(grid.edges.flatMap(([a,b]) => [`${a}|${b}`,`${b}|${a}`]));
const nodes = new Map(grid.nodes.map(n => [n.id,n]));
test('reusing a voyage never shares a mutable route or another room’s palace closures', () => {
  const start = normalizedNode(nodes.get('18,7'));
  const destination = (sacked = {}, hidden = {}, color = 'red') =>
    reachableNodes(start,'winter-1',sacked,false,0,false,hidden,color).find(n => n.id === '19,7');
  const sidon = palaces.find(p => p.node === '19,7').id;
  const first = destination();
  first.route.pop();
  assert.equal(destination({[sidon]:['blue']}), undefined);
  assert.equal(destination({}, {[sidon]:['blue']}), undefined);
  assert.deepEqual(destination({}, {[sidon]:['blue']},'blue').route, ['18,7','19,7']);
  assert.deepEqual(destination().route,['18,7','19,7']);
});

test('each card exposes eight directions and reachable destinations follow connected straight lines', () => {
  assert.equal(voyageCards.length,64);
  const origin = nodes.get('0,3');
  for (const card of voyageCards) {
    const results = reachableNodes(normalizedNode(origin), card.id);
    assert.ok(results.length);
    for (const node of results) {
      const dx = Math.sign(node.col-origin.col), dy = Math.sign(node.row-origin.row);
      assert.ok(node.distance <= card.winds[(1-dy)*3+dx+1]);
      assert.ok((node.col-origin.col === dx*node.distance) && (node.row-origin.row === dy*node.distance));
      let previous = origin;
      for(let i=1;i<=node.distance;i++) {
        const step = nodes.get(`${origin.col+dx*i},${origin.row+dy*i}`);
        assert.ok(step && edges.has(`${previous.id}|${step.id}`));
        if (i < node.distance) assert.equal(step.palace,false);
        previous = step;
      }
    }
  }
});
test('unknown cards cannot move a ship, and start markers align to a circle', () => {
  assert.deepEqual(reachableNodes({x:0,y:0},'bad-card'),[]);
  const node=nearestGridNode({x:28.5/grid.width,y:299.5/grid.height});
  assert.equal(node.id,'0,3');
});

test('dark water costs two points and unknown water costs one', () => {
  const darkOrigin = nodes.get('0,3');
  const darkRoute = new Map(reachableNodes(normalizedNode(darkOrigin), 'winter-1').map(node => [node.id, node]));
  assert.equal(darkRoute.get('0,4').cost, 2);
  assert.equal(darkRoute.get('0,5').cost, 4);
  assert.equal(darkRoute.has('0,6'), false);
  const lightOrigin = nodes.get('18,1');
  const fromLight = new Map(reachableNodes(normalizedNode(lightOrigin), 'winter-1').map(node => [node.id, node]));
  assert.equal(fromLight.get('17,1').cost, 1); // Palace shade is unknown.
});

test('light-water routes can bend using the largest card value', () => {
  const origin = nodes.get('18,6');
  const results = new Map(reachableNodes(normalizedNode(origin), 'winter-1').map(node => [node.id, node]));
  assert.equal(results.get('17,10').cost, 4); // Not on a straight line from the origin.
  assert.equal(results.has('16,12'), false); // Beyond the card's maximum of four.
  const unknownOrigin = nodes.get('5,5'); // Storm symbol obscures its shade.
  const unknownResults = reachableNodes(normalizedNode(unknownOrigin), 'winter-1');
  assert.ok(unknownResults.every(node => {
    const dx = Math.abs(node.col - unknownOrigin.col), dy = Math.abs(node.row - unknownOrigin.row);
    return dx === 0 || dy === 0 || dx === dy;
  }));
});


test('light-water bends can reach a palace hidden by its icon', () => {
  const origin = nodes.get('12,12');
  const result = reachableNodes(normalizedNode(origin), 'winter-12').find(node => node.id === '14,13');
  assert.ok(result?.palace);
  assert.equal(result.cost, 2);
});

test('coastal light-water routes reach Sidon, Tyre, Ugarit and Ashdod from off Sidon', () => {
  const origin=nodes.get('18,7');
  const destinations=new Map(reachableNodes(normalizedNode(origin),'winter-1').map(node=>[node.id,node]));
  for(const [id,cost] of [['19,7',1],['18,8',1],['19,4',3],['18,11',4]]) {
    assert.ok(destinations.get(id)?.palace,`expected palace ${id}`); assert.equal(destinations.get(id).cost,cost);
  }
  assert.equal(destinations.has('17,12'),false); // Palaces do not let a route continue beyond the four-point limit.
});
test('ships can sail directly between Ugarit and the sea circle to its north', () => {
  for (const [from, to] of [['19,3','19,4'], ['19,4','19,3']]) {
    const destination = reachableNodes(normalizedNode(nodes.get(from)), 'winter-1').find(node => node.id === to);
    assert.equal(destination?.cost, 1);
    assert.deepEqual(destination.route, [from, to]);
  }
});
test('ships can enter and sail through House of Mopsos, Ugarit, and Kanopos in shallow water', () => {
  for (const [first, palace, last] of [['16,1','17,1','18,1'], ['19,3','19,4','19,5'], ['9,11','10,12','11,12']]) {
    for (const [from, to] of [[first, last], [last, first]]) {
      const destinations = new Map(reachableNodes(normalizedNode(nodes.get(from)), 'winter-1').map(node => [node.id, node]));
      assert.ok(destinations.get(palace)?.palace);
      assert.equal(destinations.get(palace).cost, 1);
      assert.deepEqual(destinations.get(to)?.route, [from, palace, to]);
      assert.equal(destinations.get(to).cost, 2);
    }
  }
  const bending = reachableNodes(normalizedNode(nodes.get('16,1')), 'winter-1').find(node => node.id === '18,2');
  assert.deepEqual(bending?.route, ['16,1', '17,1', '18,2']);
});
test('closed passable palaces cannot be entered but can still be sailed through', () => {
  for (const [from, palaceId, palaceNode, to] of [['16,1','house-of-mopsos','17,1','18,1'], ['19,3','ugarit','19,4','19,5'], ['9,11','kanopos','10,12','11,12']]) {
    const destinations = new Map(reachableNodes(normalizedNode(nodes.get(from)), 'winter-1', {[palaceId]: ['blue']}).map(node => [node.id, node]));
    assert.equal(destinations.has(palaceNode), false);
    assert.deepEqual(destinations.get(to)?.route, [from, palaceNode, to]);
  }
});
test('a palace with obscured water can start a bending light-water route', () => {
  const destinations = new Map(reachableNodes(normalizedNode(nodes.get('19,4')), 'winter-1').map(node => [node.id, node]));
  assert.deepEqual(destinations.get('18,2')?.route, ['19,4','19,3','18,2']);
  assert.equal(destinations.get('18,2')?.cost, 2);
  assert.ok(destinations.get('17,1')?.palace);
  assert.equal(destinations.get('17,1')?.cost, 3);
});
test('a palace in known light water can start a bending route', () => {
  const origin=nodes.get('17,12');
  const destinations=reachableNodes(normalizedNode(origin),'winter-1');
  assert.ok(destinations.some(node=>node.id==='14,13' && node.cost===3));
});

test('Thebes can only be reached from its three immediately adjacent sea circles', () => {
  for (const card of voyageCards) {
    for (const id of ['11,12','12,12','13,12']) {
      const result=reachableNodes(normalizedNode(nodes.get(id)),card.id).find(node=>node.id==='12,13');
      assert.ok(result,`${card.id} should reach Thebes from ${id}`); assert.equal(result.cost,1);
    }
    for (const id of ['12,11','13,11','14,12','10,11']) {
      assert.equal(reachableNodes(normalizedNode(nodes.get(id)),card.id).some(node=>node.id==='12,13'),false,`${card.id} must not reach Thebes from ${id}`);
    }
  }
});

test('voyages leaving Thebes stop at its adjacent sea circles', () => {
  const origin=normalizedNode(nodes.get('12,13'));
  const approaches=['11,12','12,12','13,12'];
  for (const card of voyageCards) for (const [doldrums,bonus,shiftingWind] of [[false,0,false],[true,0,false],[false,2,true]]) {
    const destinations=reachableNodes(origin,card.id,{},doldrums,bonus,shiftingWind);
    assert.deepEqual(destinations.map(node=>node.id).sort(),approaches,card.id);
    assert.ok(destinations.every(node=>node.distance===1 && node.route.length===2));
  }
});

test('sacked palaces are excluded from reachable destinations', () => {
  const origin=nodes.get('18,7'), palace=palaces.find(p=>p.node==='19,7');
  assert.ok(reachableNodes(normalizedNode(origin),'winter-1').some(n=>n.id===palace.node));
  const destinations=reachableNodes(normalizedNode(origin),'winter-1',{[palace.id]:['blue']});
  assert.equal(destinations.some(n=>n.id===palace.node),false); assert.ok(destinations.some(n=>n.palace));
});

test('Doldrums gives every card two movement points in every direction', () => {
  const origin=nodes.get('8,1');
  const first=reachableNodes(normalizedNode(origin),'winter-1',{},true);
  const last=reachableNodes(normalizedNode(origin),'winter-16',{},true);
  assert.deepEqual(first,last);
  assert.ok(first.length>0); assert.ok(first.every(node=>node.cost<=2));
  const normal=reachableNodes(normalizedNode(origin),'winter-1');
  assert.ok(normal.some(node=>node.cost>2));
});

test('Dioskouroi adds two movement points while Doldrums still limits movement', () => {
  const origin=normalizedNode(nodes.get('0,3'));
  const normal=reachableNodes(origin,'winter-1');
  const boosted=reachableNodes(origin,'winter-1',{},false,2);
  assert.ok(boosted.length>normal.length);
  assert.ok(normal.every(node=>boosted.some(other=>other.id===node.id)));
  assert.ok(boosted.some(node=>node.cost>2 && !normal.some(other=>other.id===node.id)));
  assert.deepEqual(reachableNodes(origin,'winter-1',{},true,2),reachableNodes(origin,'winter-1',{},true,0));
});

test('Shifting Wind reverses directional movement for every card while preserving bonuses and Doldrums', () => {
  const origin=normalizedNode(nodes.get('0,3'));
  for (const card of [voyageCards[0],voyageCards[17],voyageCards[40]]) {
    const winds=card.winds;
    const rotated=reachableNodes(origin,card.id,{},false,2,true);
    card.winds=[...winds].reverse();
    try { assert.deepEqual(rotated,reachableNodes(origin,card.id,{},false,2)); }
    finally { card.winds=winds; }
    assert.deepEqual(reachableNodes(origin,card.id,{},true,2,true),reachableNodes(origin,card.id,{},true,2,false));
  }
});


test('hidden palaces exclude other players but remain reachable by their owner', () => {
  const palace=palaces.find(p=>p.node==='17,1');
  const origin=normalizedNode(nodes.get('18,1'));
  const destinations=color=>reachableNodes(origin,'winter-1',{},false,0,false,{[palace.id]:['blue']},color).map(n=>n.id);
  assert.ok(destinations('blue').includes(palace.node));
  assert.ok(!destinations('red').includes(palace.node));
});

test('occupied palaces are unavailable to other ships but become available when vacated', async () => {
  const {reachableFor}=await import('../src/voyage.ts');
  const sidon=palaces.find(p=>p.id==='sidon');
  const state={pieces:{blue:normalizedNode(nodes.get('18,7')),red:normalizedNode(sidon)},voyages:{blue:'winter-1'},game:{players:{blue:{}}}};
  assert.ok(!reachableFor(state,'blue').some(node=>node.id===sidon.node));
  state.pieces.red=normalizedNode(nodes.get('18,6'));
  assert.ok(reachableFor(state,'blue').some(node=>node.id===sidon.node));
});

test('the Greece and Troy box is a destination only in the last season', () => {
  const state={pieces:{blue:normalizedNode(nodes.get('1,3'))},voyages:{blue:'spring-1'},game:{turn:9,players:{blue:{}}}};
  assert.ok(!reachableFor(state,'blue').some(n=>['0,3','0,4'].includes(n.id)));
  state.game.turn=10;
  assert.ok(reachableFor(state,'blue').some(n=>['0,3','0,4'].includes(n.id)));
  state.game.players.blue.exitedBoard=true;
  assert.deepEqual(reachableFor(state,'blue'),[]);
});


test('a ship at the Lykion wreck can enter the circle directly below it', () => {
  const destination=reachableNodes(normalized(wreckSites['lykion-pelagos']), 'winter-1').find(node=>node.id==='7,1');
  assert.equal(destination?.cost,1);
  assert.deepEqual(destination.route,['7,1','7,1']);
  assert.equal(reachableNodes(normalizedNode(nodes.get('7,1')), 'winter-1').some(node=>node.id==='7,1'),false);
});

test('turn 1 lets ships in the starting box skip but makes ships at sea sail', async () => {
  const { voyageSkipBlocked } = await import('../src/voyage.ts');
  const { startSites, boardSize } = await import('../src/board-sites.ts');
  const start = { x: startSites[0].x / boardSize.width, y: startSites[0].y / boardSize.height };
  const sea = { x: 0.0642263531984691, y: 0.24713469387755102 };
  const state = (piece, turn = 1) => ({ pieces: { yellow: piece }, voyages: { yellow: 'summer-10' }, game: { turn, players: { yellow: {} } } });
  assert.equal(voyageSkipBlocked(state(start), 'yellow'), false);
  assert.equal(voyageSkipBlocked(state(sea), 'yellow'), true);
  assert.equal(voyageSkipBlocked(state(sea, 2), 'yellow'), false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateBoard, boardVersion } from '../src/board-migration.ts';
import { boardSize, startSites } from '../src/board-sites.ts';
import { gridNodes, nearestGridNode, normalizedNode, reachableNodes } from '../src/voyage.ts';

test('previous board positions migrate once and preserve token identities', () => {
  const room={pieces:{blue:{x:616.4/1829,y:636.42/1219}},storm:{x:950/1829,y:376/1219},
    boardGifts:{a:{x:82.5/1829,y:1001.5/1219,front:'gift'}},
    game:{helens:[{id:'helen-8',identity:'helen',x:82.5/1829,y:1001.5/1219}]}};
  migrateBoard(room);
  assert.equal(room.boardVersion, boardVersion);
  assert.deepEqual(room.pieces.blue, normalizedNode(gridNodes.find(n => n.id === '7,7')));
  assert.deepEqual(room.storm, {x:1204/boardSize.width,y:302/boardSize.height});
  assert.equal(room.boardGifts.a.x,115/boardSize.width);
  assert.equal(room.game.helens[0].x,115/boardSize.width);
  assert.equal(room.game.helens[0].identity,'helen');
  const saved=structuredClone(room); migrateBoard(room); assert.deepEqual(room,saved);
});

test('departure box uses the upper western circle as the voyage origin', () => {
  const pos={x:startSites[0].x/boardSize.width,y:startSites[0].y/boardSize.height};
  assert.equal(nearestGridNode(pos).id,'0,3');
  assert.ok(reachableNodes(pos,'winter-1').length);
});

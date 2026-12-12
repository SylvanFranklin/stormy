import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextStormSite, stormCycle, stormDirectionAngle, stormAnimationPath, shortestStormPath, pointAlongRoute } from '../src/storm-cycle.ts';
import { boardSize } from '../src/board-sites.ts';
import {  } from '../src/voyage.ts';
const pos = p => ({x:p.x/boardSize.width, y:p.y/boardSize.height});
test('storm arrow points to the next site in both directions', () => {
  for (const site of stormCycle) for (const reversed of [false,true]) {
    const current=pos(site), next=nextStormSite(current,reversed);
    const angle=stormDirectionAngle(current,reversed)*Math.PI/180;
    const dx=(next.x-current.x)*boardSize.width, dy=(next.y-current.y)*boardSize.height;
    assert.ok(Math.abs(Math.cos(angle)-dx/Math.hypot(dx,dy))<1e-10);
    assert.ok(Math.abs(Math.sin(angle)-dy/Math.hypot(dx,dy))<1e-10);
  }
});

test('animation visits each sea in order and passes around Cyprus in both directions', () => {
  const lykion=pos({x:452,y:470}), tyron=pos({x:1372,y:636});
  assert.deepEqual(stormAnimationPath(lykion,tyron,true), [pos({x:1204,y:302}),pos({x:1540,y:270}),pos({x:1540,y:390}),tyron]);
  assert.deepEqual(stormAnimationPath(tyron,lykion,false), [pos({x:1540,y:390}),pos({x:1540,y:270}),pos({x:1204,y:302}),lykion]);
});

test('history scrubbing takes the short way round the storm cycle', () => {
  const lykion=pos({x:452,y:470}), west=pos({x:284,y:723});
  assert.equal(stormAnimationPath(lykion,west,true).length,6);
  assert.deepEqual(shortestStormPath(lykion,west), [west]);
  assert.deepEqual(shortestStormPath(west,lykion), [lykion]);
});

test('route sampling interpolates position and heading along segments', () => {
  const route=[{x:0,y:0},{x:.5,y:0},{x:.5,y:.5}];
  const start=pointAlongRoute(route,0), end=pointAlongRoute(route,1);
  assert.deepEqual(start.position,{x:0,y:0}); assert.equal(start.heading,0);
  assert.deepEqual(end.position,{x:.5,y:.5}); assert.equal(end.heading,90);
});

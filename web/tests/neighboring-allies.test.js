import test from 'node:test';
import assert from 'node:assert/strict';
import palaces from '../src/palaces.json' with { type: 'json' };
import land from '../src/board-land.json' with { type: 'json' };
import { seaRegions } from '../src/sea-data.ts';
import { boardSize, startSites } from '../src/board-sites.ts';
import { gridNodes } from '../src/voyage.ts';
import { seaAt } from '../src/sea-geometry.ts';
import { neighboringAllies, neighboringAllianceLinks, alliesAdjacentToShip, giftsFromAdjacentAllies } from '../src/neighboring-allies.ts';
import { palaceGeography } from '../src/palaces.ts';

const ids = (game, color, palace) => neighboringAllies(game, color, palace).map(p => p.id);

test('palace geography covers the board with valid regions and seas', () => {
  assert.deepEqual(Object.keys(palaceGeography).sort(), palaces.map(p => p.id).sort());
  for (const location of Object.values(palaceGeography)) {
    assert.ok(land.regions.some(region => region.id === location.land));
    assert.ok(location.seas.every(sea => seaRegions.some(region => region.id === sea)));
  }
});

test('finds the player’s allies across land borders, within a region and across a sea', () => {
  const game = { alliances: { sidon: ['blue'], nerabos: ['blue'], byblos: ['blue'], kition: ['blue'], libya: ['blue'], ashdod: ['red'] } };
  assert.deepEqual(ids(game, 'blue', 'sidon').sort(), ['byblos', 'kition', 'nerabos']);
  assert.ok(ids(game, 'blue', 'nerabos').includes('sidon'));
  assert.ok(!ids(game, 'blue', 'nerabos').includes('kition'));
  assert.ok(!ids(game, 'blue', 'sidon').includes('ashdod'));
});

test('ignores sacked palaces, the origin, and invalid inputs', () => {
  const game = { alliances: { sidon: ['blue'], nerabos: ['blue'] }, sackedPalaces: { nerabos: ['red'] } };
  assert.deepEqual(ids(game, 'blue', 'sidon'), []);
  assert.deepEqual(ids(game, 'blue', 'unknown'), []);
  assert.deepEqual(ids(null, 'blue', 'sidon'), []);
});

test('Ugarit and Enkomi are neighboring allies in both directions', () => {
  const game = { alliances: { ugarit: ['blue'], enkomi: ['blue'] } };
  assert.deepEqual(ids(game, 'blue', 'ugarit'), ['enkomi']);
  assert.deepEqual(ids(game, 'blue', 'enkomi'), ['ugarit']);
  game.sackedPalaces = { enkomi: ['red'] };
  assert.deepEqual(ids(game, 'blue', 'ugarit'), []);
});

test('Askalon and Kourion are neighboring allies in both directions', () => {
  const game = { alliances: { askalon: ['blue'], kourion: ['blue'] } };
  assert.deepEqual(ids(game, 'blue', 'askalon'), ['kourion']);
  assert.deepEqual(ids(game, 'blue', 'kourion'), ['askalon']);
});

test('alliance links include neighboring owners and exclude sacked or unallied palaces', () => {
  const game = { alliances: { ugarit: ['blue'], enkomi: ['red'], sidon: ['blue'], libya: ['green'] } };
  const links = neighboringAllianceLinks(game, 'ugarit');
  assert.deepEqual(links.map(({palace, color, targetColor}) => [palace.id, color, targetColor]).sort(), [['enkomi','blue','red'],['sidon','blue','blue']]);
  assert.ok(neighboringAllianceLinks(game, 'enkomi').some(link => link.palace.id === 'ugarit' && link.color === 'red' && link.targetColor === 'blue'));
  game.sackedPalaces = { enkomi: ['green'] };
  assert.ok(!neighboringAllianceLinks(game, 'ugarit').some(link => link.palace.id === 'enkomi'));
  assert.deepEqual(neighboringAllianceLinks(game, 'enkomi'), []);
  assert.deepEqual(neighboringAllianceLinks(game, 'thebes'), []);
});

test('ship adjacency follows palace neighbors and returns identified gift stacks', () => {
  const ugarit=palaces.find(p=>p.id==='ugarit'), enkomi=palaces.find(p=>p.id==='enkomi'), libya=palaces.find(p=>p.id==='libya');
  const pos=p=>({x:p.x/boardSize.width,y:p.y/boardSize.height});
  const stack={...pos(enkomi),components:[{id:'one'},{id:'two'}],palaceArea:'stored'};
  const room={pieces:{blue:pos(ugarit)},game:{alliances:{ugarit:['blue'],enkomi:['blue'],libya:['blue']}},boardGifts:{stack,local:{...pos(ugarit),palaceArea:'circulating'},far:pos(libya),damage:{...pos(enkomi),kind:'damage'}}};
  assert.deepEqual(alliesAdjacentToShip(room,'blue').map(p=>p.id).sort(),['enkomi','ugarit']);
  assert.deepEqual(giftsFromAdjacentAllies(room,'blue').map(({id,palaceId})=>[id,palaceId]),[['stack','enkomi'],['local','ugarit']]);
  assert.equal(giftsFromAdjacentAllies(room,'blue')[0].gift,stack);
  room.game.sackedPalaces={enkomi:['red']}; assert.deepEqual(giftsFromAdjacentAllies(room,'blue').map(g=>g.id),['local']);
  assert.deepEqual(giftsFromAdjacentAllies(room,'red'),[]);
});

test('ship at sea reaches allies bordering its sea, but not from the departure box', () => {
  const pos=p=>({x:p.x/boardSize.width,y:p.y/boardSize.height});
  const node=gridNodes.find(n=>!n.palace && seaAt(pos(n))==='pelagos-tyron');
  const room={pieces:{blue:pos(node)},game:{alliances:{sidon:['blue'],libya:['blue'],tyre:['red']}}};
  const result=alliesAdjacentToShip(room,'blue').map(p=>p.id);
  assert.ok(result.includes('sidon')); assert.ok(!result.includes('libya')); assert.ok(!result.includes('tyre'));
  room.pieces.blue=pos(startSites[0]); assert.deepEqual(alliesAdjacentToShip(room,'blue'),[]);
});

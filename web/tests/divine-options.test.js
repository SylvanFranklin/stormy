import { test } from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../cards.json' with {type:'json'};
import gifts from '../gifts.json' with {type:'json'};
import palaces from '../src/palaces.json' with {type:'json'};
import { initializeTurnGame, setDivineOption, startHelenLook, publicRoom, nextTurn, adminSetPhase } from '../src/turn-game.ts';
function room() {
  const decks=Object.fromEntries(['winter','spring','summer','autumn'].map(s=>[`voyage-${s}`,{draw:catalog.voyage.filter(p=>p.includes(`-${s}-`)),discard:[]}]));
  decks.gifts={draw:gifts.map(g=>({...g})),discard:[]}; decks.hospitality={draw:[...catalog.hospitality],discard:[]}; decks.theme={draw:[...catalog.theme],discard:[]};
  const r={decks,voyages:{},voyageInPlay:{},storm:{x:0,y:0}}; initializeTurnGame(r); return r;
}
test('disabled Helens are hidden, skip interactions and restore intact',()=>{
  const r=room(), tokens=structuredClone(r.game.helens);
  Object.assign(r.game,{phase:'hospitality',encounterStep:'helen',palaceId:tokens[0].palaceId,helenLook:{source:'helen',tokenId:null}});
  setDivineOption(r,'helens',true);
  assert.deepEqual(r.game.helens,[]); assert.equal(r.game.helenLook,null); assert.notEqual(r.game.encounterStep,'helen');
  assert.equal(startHelenLook(r,'oracle'),false); assert.equal(publicRoom(r).disabledHelenTokens,undefined);
  setDivineOption(r,'helens',false); assert.deepEqual(r.game.helens,tokens);
});
test('disabled trade exits the current phase and skips subsequent turns',()=>{
  const r=room(), palace=palaces[0];
  r.game.alliances={[palace.id]:['blue']};
  assert.ok(adminSetPhase(r,'upkeep')); assert.equal(r.game.phase,'upkeep');
  setDivineOption(r,'trade',true); assert.notEqual(r.game.phase,'upkeep');
  r.game.phase='end'; assert.ok(nextTurn(r)); assert.notEqual(r.game.phase,'upkeep');
  setDivineOption(r,'trade',false); assert.ok(adminSetPhase(r,'upkeep')); assert.equal(r.game.phase,'upkeep');
});

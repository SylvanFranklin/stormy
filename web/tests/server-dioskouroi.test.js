import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, send } from './helpers/server.js';
import { gridNodes, normalizedNode, reachableNodes } from '../src/voyage.ts';
import { boardSize, stormSites } from '../src/board-sites.ts';

test('Dioskouroi increases only the active player’s movement through the server', async () => {
  const card='/cards/theme/024-dioskouroi.webp', voyage='/cards/voyage/001-winter-01.webp';
  const origin=normalizedNode(gridNodes.find(node=>node.id==='0,3'));
  const storm={x:stormSites[0].x/boardSize.width,y:stormSites[0].y/boardSize.height};
  const game={turn:7,season:'winter',phase:'pre-voyage',roundPhase:'voyage',voyageStage:'select',voyageCommitted:{},voyageResolution:[],activePlayer:'blue',playerOrder:['blue'],preVoyageQueue:['blue'],preVoyageFirst:'blue',players:{blue:{voyageHand:[],themeHand:[card],cargo:[],voyageSeas:[],voyageThemePending:true}},helens:[]};
  const rooms={test:{boardVersion:2,themeCatalogVersion:4,pieces:{blue:origin},storm,game,decks:{theme:{draw:[],discard:[]},'voyage-winter':{draw:[voyage],discard:[]}}}};
  await withServer({rooms},async server=>{
    const {socket}=await server.open('room=test'), action=body=>send(socket,body);
    let state=await action({type:'play-theme',path:card}); assert.equal(state.game.players.blue.voyageBonus,2); assert.deepEqual(state.decks.theme.discard,[card]);
    // Its only card played, the hero continues from the window before week 1 to the voyage.
    assert.equal(state.game.phase,'voyage'); assert.equal(state.game.voyageStage,'select'); assert.equal(state.game.preVoyage,undefined); assert.equal(state.voyages.blue,'winter-1');
    state=await action({type:'commit-voyage'}); assert.equal(state.game.voyageStage,'resolve');
    const normal=reachableNodes(origin,'winter-1');
    const target=reachableNodes(origin,'winter-1',{},false,2).find(node=>!node.palace && !normal.some(other=>other.id===node.id)); assert.ok(target);
    state=await action({type:'move-ship',ship:'blue',node:target.id});
    assert.deepEqual(state.pieces.blue,normalizedNode(target)); assert.deepEqual(state.storm,storm); assert.ok(!state.game.stormEncounter);
  });
});

test('Dioskouroi resolves for the affected ship through a shared storm', async () => {
  const card='/cards/theme/024-dioskouroi.webp';
  const water={sea:'lykion-pelagos',shade:'dark',node:'0,3'};
  const blue={stage:'waiting',sea:water.sea,water,modifier:null,tokens:[]};
  const red={stage:'result',sea:water.sea,water,modifier:null,roll:{dice:[1,4],difference:3,modifiers:[],total:3},tokens:['swept','swept','swept'],damageIds:[]};
  const player=themeHand=>({voyageHand:[],themeHand,cargo:[],voyageSeas:[],voyageThemePending:false});
  const game={turn:1,season:'winter',phase:'voyage',activePlayer:'blue',playerOrder:['blue','red'],players:{blue:player([]),red:player([card])},helens:[],stormEncounter:blue,stormGroup:{players:{blue,red},order:['blue','red'],activePlayer:'blue',step:0,stage:'preparing'}};
  const origin=normalizedNode(gridNodes.find(node=>node.id==='0,3'));
  const storm={x:stormSites[0].x/boardSize.width,y:stormSites[0].y/boardSize.height};
  const rooms={test:{boardVersion:2,themeCatalogVersion:4,pieces:{blue:origin,red:origin},storm,game,decks:{theme:{draw:[],discard:[]},gifts:{draw:[],discard:[]}}}};
  await withServer({rooms},async server=>{
    const {socket}=await server.open('room=test'), state=await send(socket,{type:'play-theme',path:card});
    assert.equal(state.game.stormGroup.players.red.roll.total,1);
    assert.equal(state.game.stormGroup.players.red.tokens.length,1);
    assert.equal(state.game.stormGroup.players.blue.stormModifiers,undefined);
    assert.deepEqual(state.decks.theme.discard,[card]);
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, send } from './helpers/server.js';
import { boardSize, stormSites } from '../src/board-sites.ts';
import { gridNodes } from '../src/voyage.ts';
import { shipWater } from '../src/storm-resolution.ts';

const position = p => ({x:p.x/boardSize.width, y:p.y/boardSize.height});
test('admin can ignore new storm encounters and restore normal detection', async () => {
  const storm=position(stormSites.find(site=>site.x===452));
  const ship=position(gridNodes.find(node=>shipWater(position(node))?.sea==='lykion-pelagos'));
  const rooms={test:{boardVersion:2,storm,pieces:{blue:ship},game:{turn:1,season:'winter',phase:'voyage',activePlayer:'blue',players:{blue:{voyageHand:[],cargo:[]}},helens:[]}}};
  await withServer({rooms}, async server => {
    const {socket}=await server.open('room=test');
    const move=()=>send(socket,{type:'move-storm',...storm});
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:true,ignoreStorm:true}));
    assert.equal((await move()).game.stormEncounter,undefined);
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:true,ignoreStorm:false}));
    assert.equal((await move()).game.stormEncounter.stage,'roll');
  });
});

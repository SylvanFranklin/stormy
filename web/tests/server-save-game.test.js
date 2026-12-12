import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { withServer, send, waitFor } from './helpers/server.js';

test('host can save, reset and restore a game without retaining history or seat secrets', async () => {
  await withServer({}, async server => {
    const base=server.url;
    const {id}=await (await fetch(`${base}/room`,{method:'POST'})).json();
    const {token}=await (await fetch(`${base}/join`,{method:'POST',body:JSON.stringify({room:id,name:'Hero'})})).json();
    const {socket}=await server.open(`room=${id}&token=${token}`);
    const action=body=>send(socket,body);
    await action({type:'start-game'});
    socket.send(JSON.stringify({type:'set-admin-mode',enabled:true}));
    const changed=await action({type:'admin-cycle-season'}); assert.equal(changed.history.canBack,true);
    const exported=await action({type:'save-game'}); assert.equal(exported.type,'game-save');
    assert.equal(JSON.stringify(exported.save).includes(token),false);
    const reset=await action({type:'reset-game'}); assert.equal(reset.history.canBack,false);
    await waitFor(async()=>{const saved=JSON.parse(await readFile(join(server.statePath, id + '.json'),'utf8')); return !saved.history && saved.game?.season === reset.game.season;},{label:'Reset state was not persisted'});
    const restored=await action({type:'load-game',save:exported.save});
    assert.equal(restored.game.season,changed.game.season); assert.equal(restored.history.canBack,false);
    assert.equal(restored.lobby.host,true);
    const invalid=await action({type:'load-game',save:{format:'bad'}}); assert.equal(invalid.type,'game-save-error');
  });
});

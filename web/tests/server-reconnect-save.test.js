import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat, utimes } from 'node:fs/promises';
import { withServer, waitFor } from './helpers/server.js';

test('initialization persists migrations but unchanged reconnects do not rewrite the room file', async () => {
  await withServer({rooms:{test:{pieces:{},log:[],boardVersion:2}}}, async server => {
    const file=join(server.statePath, 'test.json'), connect=async()=>(await server.open('room=test')).initial;
    const saved=async()=>JSON.parse(await readFile(file,'utf8'));
    const initial=await connect(); assert.ok(initial.game); assert.ok(initial.decks);
    await waitFor(async()=>(await saved()).game,{label:'Initialization was not saved'});
    // Some legacy defaults are filled on the next initialization pass.
    const migrated=await connect(); assert.ok(Array.isArray(migrated.game.palaceArrivals));
    await waitFor(async()=>(await saved()).game.palaceArrivals,{label:'Reconnect migration was not saved'});
    const marker=new Date('2001-01-01T00:00:00Z'); await utimes(file,marker,marker);
    const reconnected=await connect(); assert.deepEqual(reconnected.game,migrated.game);
    await new Promise(resolve=>setTimeout(resolve,200));
    assert.equal((await stat(file)).mtimeMs,marker.getTime());
  });
});

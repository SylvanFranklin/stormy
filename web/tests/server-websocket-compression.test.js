import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { withServer, receive } from './helpers/server.js';

test('full and compact room updates work with and without WebSocket compression', async () => {
  await withServer({rooms:{test:{pieces:{},log:[],boardVersion:2}}},async server=>{
  const sockets=[];
  try {
    const snapshots=[];
    for (const [enabled,compact] of [[true,false],[false,true],[true,'v2'],['independent','v2']]) {
      const socket=new WebSocket(`ws://127.0.0.1:${server.port}/ws?room=test${compact ? `&view=game${compact === 'v2' ? '-v2' : ''}` : ''}`,{perMessageDeflate:enabled === 'independent' ? {serverNoContextTakeover:true} : enabled}); sockets.push(socket);
      const message=await receive(socket);
      assert.equal(socket.extensions.includes('permessage-deflate'),!!enabled);
      if (enabled) assert.equal(!!socket._extensions['permessage-deflate'].params.server_no_context_takeover, enabled === 'independent');
      assert.ok(message.game); assert.ok(message.decks); snapshots.push(message);
    }
    assert.ok(snapshots[0].decks.gifts);
    assert.equal(snapshots[1].decks.gifts,undefined);
    assert.deepEqual(snapshots[1].decks.theme,snapshots[0].decks.theme);
    assert.deepEqual(snapshots[2].decks.theme.draw,[]);
    assert.equal(snapshots[2].themeDrawCount,snapshots[0].decks.theme.draw.length);
    assert.deepEqual(snapshots[2].decks.theme.discard,snapshots[0].decks.theme.discard);
    assert.ok(JSON.stringify(snapshots[2]).length < JSON.stringify(snapshots[1]).length);
    sockets[0].send(JSON.stringify({type:'set-admin-mode',enabled:true}));
    const updates=Promise.all(sockets.map(socket=>receive(socket)));
    sockets[0].send(JSON.stringify({type:'admin-cycle-season'}));
    const [full,compact,counts]=await updates;
    assert.ok(full.decks.gifts); assert.equal(compact.decks.gifts,undefined);
    assert.deepEqual(compact.decks.theme,full.decks.theme);
    assert.equal(compact.game.season,full.game.season);
    assert.equal(counts.themeDrawCount,full.decks.theme.draw.length);
    assert.deepEqual(counts.decks.theme.discard,full.decks.theme.discard);
    const drawn=Promise.all(sockets.map(socket=>receive(socket)));
    sockets[0].send(JSON.stringify({type:'admin-draw-hand',kind:'theme'}));
    const [afterFull,afterCompact,afterCounts]=await drawn;
    assert.equal(afterCounts.themeDrawCount,afterFull.decks.theme.draw.length);
    assert.equal(afterCounts.themeDrawCount,counts.themeDrawCount-1);
    assert.deepEqual(afterCompact.decks.theme.draw,afterFull.decks.theme.draw);
  } finally { for (const socket of sockets) socket.terminate(); }
  });
});

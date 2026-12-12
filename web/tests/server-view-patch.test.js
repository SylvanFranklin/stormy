import { test } from 'node:test';
import assert from 'node:assert/strict';
import { send, withServer } from './helpers/server.js';
import { applyViewPatch } from '../src/view-patch.ts';

test('delta clients rebuild the same view as full-snapshot clients from far smaller updates', async () => {
  await withServer({rooms:{test:{pieces:{},log:[],boardVersion:2}}}, async server => {
    // Local helper: the shared receive parses JSON, but this test measures raw message size.
    const open=async view=>{
      const socket=server.connect(`room=test&view=${view}`);
      const queue=[], waiting=[];
      socket.on('message',data=>{ const text=data.toString(); const next=waiting.shift(); if (next) next(text); else queue.push(text); });
      const receive=()=>new Promise((resolve,reject)=>{ if (queue.length) return resolve(queue.shift()); const timer=setTimeout(()=>reject(Error(`No ${view} update arrived`)),5000); waiting.push(text=>{ clearTimeout(timer); resolve(text); }); });
      return {socket,receive};
    };
    const full=await open('game-v2'), delta=await open('game-v3');
    let expected=JSON.parse(await full.receive());
    const first=JSON.parse(await delta.receive());
    assert.ok(first.view); assert.equal(first.patch,undefined);
    let base=first.view;
    full.socket.send(JSON.stringify({type:'set-admin-mode',enabled:true}));
    for (const action of [{type:'admin-cycle-season'},{type:'admin-draw-hand',kind:'theme'},{type:'admin-draw-hand',kind:'theme'},{type:'admin-cycle-season'}]) {
      full.socket.send(JSON.stringify(action));
      const [fullText,deltaText]=await Promise.all([full.receive(),delta.receive()]).catch(error=>{ throw new Error(`${action.type}: ${error.message}`); });
      expected=JSON.parse(fullText);
      const message=JSON.parse(deltaText);
      assert.ok(message.patch,'updates arrive as patches');
      assert.ok(deltaText.length*3 < fullText.length,`patch of ${deltaText.length} bytes against a ${fullText.length} byte view`);
      base=applyViewPatch(base,message.patch);
      assert.ok(JSON.stringify(base) === JSON.stringify(expected),'patched view matches the full view');
    }
    // One-shot flags travel beside the view and never become part of it.
    full.socket.send(JSON.stringify({type:'history-back'}));
    const [backFull,backDelta]=await Promise.all([full.receive(),delta.receive()]);
    const back=JSON.parse(backDelta);
    assert.equal(back.historyStep,true);
    base=back.view ?? applyViewPatch(base,back.patch);
    assert.equal(base.historyStep,undefined);
    const {historyStep:_flag,...backView}=JSON.parse(backFull);
    assert.ok(JSON.stringify(base) === JSON.stringify(backView),'restored view matches');
    // A reconnecting delta client starts again from a whole view.
    const again=await open('game-v3');
    assert.ok(JSON.stringify(JSON.parse(await again.receive()).view) === JSON.stringify(base),'reconnect view matches');
  });
});

test('lobby sockets receive seat and start updates without the gameplay snapshot', async () => {
  await withServer({}, async server => {
    const post = async (path, body) => (await fetch(server.url + path, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
    })).json();
    const { id } = await post('/room', {});
    const { token } = await post('/join', {room:id, name:'Host'});
    const { socket, initial } = await server.open(`room=${id}&token=${token}&view=lobby`);
    assert.deepEqual(Object.keys(initial), ['lobby']);
    assert.equal(initial.lobby.host, true);
    assert.deepEqual(initial.lobby.seats, [{color:initial.lobby.you, name:'Host'}]);
    const started = await send(socket, {type:'start-game', soloCount:2});
    assert.deepEqual(Object.keys(started), ['lobby']);
    assert.equal(started.lobby.started, true);
  });
});

/** Run a disposable WebSocket benchmark. Optional: --state path/to/rooms. */
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import WebSocket from 'ws';
import { register } from 'tsx/esm/api';
register();
const { roomDirectory } = await import('../storage.ts');

const stateIndex = process.argv.indexOf('--state');
if (stateIndex !== -1 && !process.argv[stateIndex + 1]) throw new Error('--state requires a room file');
const rooms = {};
const roomId = `benchmark-${process.pid}-${Date.now()}`;
rooms[roomId] = {boardVersion:2, pieces:{}, voyages:{}, game:{turn:1, season:'winter', phase:'hospitality', encounterStep:'helen', helenMode:'compare', palaceId:'paphos', activePlayer:'blue', players:{blue:{voyageHand:[],cargo:[],themeHand:[]}}, helens:[{id:'a',identity:'helen',palaceId:'paphos'},{id:'b',identity:'princess',owner:'blue',palaceId:null,faceUp:true}]}};
const dir = await mkdtemp(join(tmpdir(), 'stormy-swap-bench-'));
const probe = createServer();
await new Promise((resolve,reject) => { probe.once('error',reject); probe.listen(0,'127.0.0.1',resolve); });
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
let child;
try {
  const file = join(dir,'rooms');
  if (stateIndex === -1) await mkdir(file);
  else await cp(roomDirectory(process.argv[stateIndex + 1]), file, {recursive:true});
  await writeFile(join(file, roomId + '.json'), JSON.stringify(rooms[roomId]));
  child = spawn(process.execPath, ['server.js'], {cwd:new URL('..', import.meta.url), env:{...process.env,HOST:'127.0.0.1', STORMY_UNSEATED_FIXTURES:'1',PORT:String(port),STORMY_STATE:file},stdio:['ignore','pipe','pipe']});
  let errors = '';
  child.stderr.on('data', chunk => { errors += chunk; });
  await new Promise((resolve,reject) => {
    const timer=setTimeout(() => reject(Error('Server startup timed out')),10000);
    child.stdout.on('data', chunk => { if (chunk.toString().includes('Room server on')) {clearTimeout(timer);resolve();} });
    child.once('exit', code => {clearTimeout(timer);reject(Error(`Server exited ${code}: ${errors}`));});
  });
  for (const compressed of [false,true]) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?room=${roomId}&view=game-v2`, {perMessageDeflate:compressed});
    try {
      const receive = () => new Promise((resolve,reject) => {
        const cleanup = () => { clearTimeout(timer); socket.off('message',onMessage); socket.off('error',onError); };
        const onMessage = data => { cleanup(); try { resolve(JSON.parse(data)); } catch (error) { reject(error); } };
        const onError = error => { cleanup(); reject(error); };
        const timer=setTimeout(() => { cleanup(); reject(Error('Server response timed out')); },5000);
        socket.once('message',onMessage);
        socket.once('error',onError);
      });
      await receive();
      const samples=[];
      for (let i=0; i<35; i++) {
        const response=receive(), started=performance.now();
        socket.send(JSON.stringify({type:'swap-helens',clientSwapId:i}));
        const message=await response;
        if (message.swapAck !== i) throw Error('Unexpected acknowledgement');
        if (i>=5) samples.push(performance.now()-started);
      }
      samples.sort((a,b)=>a-b);
      console.log(`${compressed ? 'Compressed' : 'Uncompressed'}: median ${samples[15].toFixed(2)} ms, p95 ${samples[28].toFixed(2)} ms (30 swaps)`);
    } finally {socket.terminate();}
  }
} finally {
  if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
  await rm(dir,{recursive:true,force:true});
}

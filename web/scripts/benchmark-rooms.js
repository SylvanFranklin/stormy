// Disposable production-server workload. Each host changes a setting and waits
// for every seat in its room to receive a game-v3 update before changing it again.
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, receive } from '../tests/helpers/server.js';

const [count = 12, rounds = 80, seats = 2] = process.argv.slice(2).map(Number);
if (![count, rounds, seats].every(n => Number.isSafeInteger(n) && n > 0) || seats > 4) throw Error('Usage: benchmark-rooms.js [rooms] [rounds] [seats 1-4]');
const statePath = await mkdtemp(join(tmpdir(), 'stormy-rooms-'));
let server;
try {
  server = await startServer({ statePath });
  const post = async (path, body) => {
    const res = await fetch(server.url + path, {method:'POST', body:JSON.stringify(body)});
    if (!res.ok) throw Error(path + ' failed');
    return res.json();
  };
  const games = await Promise.all(Array.from({length:count}, async () => {
    const { id } = await post('/room');
    const players = [];
    for (let i = 0; i < seats; i++) players.push(await post('/join', {room:id}));
    const sockets = await Promise.all(players.map(async ({token}) =>
      (await server.open(`room=${id}&token=${token}&view=game-v3`, 15000)).socket));
    const act = async action => {
      const updates = sockets.map(socket => receive(socket, 15000));
      sockets[0].send(JSON.stringify(action));
      return Promise.all(updates);
    };
    await act({type:'start-game'});
    await act({type:'set-trail-clearing', choice:'season'});
    return act;
  }));
  const samples = [];
  const start = performance.now();
  await Promise.all(games.map(async act => {
    for (let i = 0; i < rounds; i++) {
      const t = performance.now();
      const updates = await act({type:'set-trail-clearing', choice:i % 2 ? 'season' : 'never'});
      samples.push(performance.now() - t);
      if (!updates.every(m => m.patch?.trailClearing || m.view?.trailClearing)) throw Error('Missing setting update');
    }
  }));
  const elapsed = performance.now() - start;
  await server.stop();
  samples.sort((a,b) => a-b);
  const sizes = await Promise.all((await readdir(statePath)).map(async file => (await stat(join(statePath, file))).size));
  if (sizes.length !== count) throw Error('Missing save files');
  console.log(JSON.stringify({ rooms:count, seats, rounds, actionsPerSecond:Math.round(samples.length * 1000 / elapsed),
    medianMs:+samples[Math.floor(samples.length * 0.5)].toFixed(2), p95Ms:+samples[Math.floor(samples.length * 0.95)].toFixed(2),
    saveKiBPerRoom:Math.round(sizes.reduce((a,b) => a+b,0) / count / 1024) }));
} finally {
  if (server?.child.exitCode === null) await server.stop();
  await rm(statePath, {recursive:true, force:true});
}

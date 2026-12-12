import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withServer, send, receive, chooseHeroes, waitFor } from './helpers/server.js';

const post = (server, path, body) => fetch(server.url + path, {method:'POST', body:JSON.stringify(body)});
const auth = token => ({Authorization:'Bearer ' + token});
const list = async (server, ...seats) => {
  const response = await post(server, '/api/sessions', {seats});
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return (await response.json()).sessions;
};
async function create(server, name) {
  const {id:room} = await (await post(server, '/room')).json();
  const {token} = await (await post(server, '/join', {room, name})).json();
  return {room, token};
}
const open = (server, {room,token}) => server.open(`room=${room}&token=${token}`);
async function rejectedSocket(server, query) {
  const socket = server.connect(query);
  socket.on('message', () => assert.fail('Unauthenticated socket received a view'));
  assert.equal((await once(socket, 'close'))[0], 1008);
}

test('each player can only list and resume their own seat, even after the hero colors change', async () => {
  await withServer({}, async server => {
    const host = await create(server, 'Captain'), {room} = host;
    const guest = {room, ...(await (await post(server, '/join', {room, name:'Crew'})).json())};
    const other = await create(server, 'Other'), unstarted = await create(server, 'Waiting');
    await send((await open(server, other)).socket, {type:'start-game'});
    const sockets = [(await open(server, host)).socket, (await open(server, guest)).socket];
    const next = receive(sockets[1]);
    const start = await send(sockets[0], {type:'start-game'});
    await next;
    const state = await chooseHeroes(sockets, start);
    const [first, second] = state.lobby.seats;
    assert.notEqual(guest.color, second.color);
    assert.deepEqual((await (await fetch(server.url + '/api/sessions')).json()).sessions, []);
    assert.deepEqual(await list(server, unstarted, {room}, {room,token:other.token}, {room:other.room,token:guest.token}), []);
    const games = await list(server, host, unstarted);
    assert.equal(games.length, 1);
    assert.equal(games[0].id, room);
    assert.equal(games[0].turn, 1);
    assert.equal(typeof games[0].pieces, 'object');
    assert.deepEqual(games[0].seat, first);
    assert.equal(games[0].host, true);
    for (const token of [host.token, guest.token]) assert.ok(!JSON.stringify(games).includes(token));
    const [mine] = await list(server, guest);
    assert.equal(mine.host, false);
    assert.deepEqual(mine.seat, second);
    for (const claim of [unstarted, {room, color:first.color, name:first.name}, {...guest,color:first.color}, {...host,color:second.color}, {...other,room}, {room,token:[]}, {room:'../outside',token:host.token}]) {
      assert.equal((await post(server, '/resume', claim)).status, 404);
    }
    assert.equal((await post(server, '/join', {room, name:first.name})).status, 409);
    await rejectedSocket(server, `room=${room}&seat=${first.color}&token=${other.token}`);
    const resumed = await post(server, '/resume', {room, token:guest.token});
    assert.deepEqual(await resumed.json(), {token:guest.token, color:second.color});
    const {initial} = await open(server, guest);
    assert.equal(initial.lobby.you, second.color);
    assert.equal(initial.lobby.host, false);
    assert.equal(sockets[0].readyState, 1);
    const url = server.url + '/api/state?room=' + room;
    assert.equal((await fetch(url)).status, 404);
    assert.equal((await fetch(url,{headers:auth(other.token)})).status, 404);
    const stateJson = await (await fetch(url,{headers:auth(guest.token)})).text();
    assert.equal(JSON.parse(stateJson).lobby.seats.length, 2);
    assert.ok(!stateJson.includes(host.token) && !stateJson.includes(guest.token));
    const remove = token => fetch(server.url + '/api/sessions/' + room, {method:'DELETE',headers:token && auth(token)});
    for (const token of [undefined, guest.token, other.token]) assert.equal((await remove(token)).status, 404);
    assert.equal((await remove(host.token)).status, 200);
    assert.deepEqual(await list(server, host, guest, other).then(games => games.map(g => g.id)), [other.room]);
    assert.equal((await post(server, '/resume', host)).status, 404);
  });
});

test('solo and bot opponents cannot be reclaimed, including via direct links', async () => {
  await withServer({}, async server => {
    for (const options of [{soloCount:2}, {bots:1}]) {
      const host = await create(server, 'Solo');
      const {socket} = await open(server, host);
      await send(socket, {type:'start-game', ...options});
      const room = await waitFor(async () => {
        const data = JSON.parse(await readFile(join(server.statePath, host.room + '.json'),'utf8'));
        return data.lobby.started && data;
      });
      const other = room.lobby.seats[1], opponent = {room:host.room,token:other.token};
      assert.equal((await post(server, '/resume', {...host,color:other.color})).status, 404);
      assert.equal((await post(server, '/resume', opponent)).status, 404);
      assert.deepEqual(await list(server, opponent), []);
      assert.equal((await list(server, host)).length, 1);
      await rejectedSocket(server, `room=${host.room}&token=${other.token}`);
    }
  });
});

test('cold concurrent reconnects share one room, with private seats and undo across restarts', async () => {
  const statePath = await mkdtemp(join(tmpdir(), 'stormy-restart-'));
  try {
    let host, guest;
    await withServer({statePath}, async server => {
      host = await create(server, 'First');
      const {token} = await (await post(server, '/join', {room:host.room, name:'Second'})).json();
      guest = {room:host.room, token};
      const {socket} = await open(server, host);
      await send(socket, {type:'start-game'});
      for (const choice of ['never','season']) await send(socket, {type:'set-trail-clearing', choice});
    });
    await withServer({statePath}, async server => {
      const [a,b] = await Promise.all([open(server, host),open(server, guest)]);
      assert.notEqual(a.initial.lobby.you, b.initial.lobby.you);
      assert.equal(a.initial.trailClearing, 'season');
      a.socket.send(JSON.stringify({type:'set-admin-mode', enabled:true}));
      const next = receive(b.socket);
      assert.equal((await send(a.socket, {type:'history-back'})).trailClearing, 'never');
      assert.equal((await next).trailClearing, 'never');
    });
    await withServer({statePath}, async server => {
      assert.equal((await list(server, guest))[0].seat.name, 'Second');
      assert.equal((await post(server, '/resume', host)).status, 200);
      const {socket, initial} = await open(server, host);
      assert.equal(initial.trailClearing,'never');
      socket.send(JSON.stringify({type:'set-admin-mode',enabled:true}));
      assert.equal((await send(socket, {type:'history-forward'})).trailClearing, 'season');
    });
  } finally { await rm(statePath,{recursive:true,force:true}); }
});

test('unseated legacy fixtures are inaccessible by default', async () => {
  await withServer({env:{STORMY_UNSEATED_FIXTURES:''},rooms:{legacy:{pieces:{},log:[]}}}, async server => {
    await rejectedSocket(server, 'room=legacy');
    assert.equal((await fetch(server.url + '/api/state?room=legacy')).status, 404);
    assert.equal((await post(server, '/resume', {room:'legacy',color:'blue'})).status, 404);
  });
});

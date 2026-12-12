// Shared harness for tests that run the real room server.
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import WebSocket from 'ws';
import { availableHeroes, currentPicker } from '../../src/hero-selection.ts';

const webDir = new URL('../..', import.meta.url);

export async function freePort() {
  const probe = createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
}

/** Resolve with the next message on a socket, parsed as JSON. */
export function receive(socket, timeout = 3000, label = 'no update') {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(label)), timeout);
    socket.once('message', data => { clearTimeout(timer); resolve(JSON.parse(data)); });
  });
}

/** Send a JSON action and resolve with the next message. */
export function send(socket, body, timeout = 3000) {
  const next = receive(socket, timeout, `no update for ${body.type}`);
  socket.send(JSON.stringify(body));
  return next;
}

/**
 * Finish the lobby hero selection: each seat, in pick order, takes its first available hero.
 * sockets are in seat order (a solo host picks for every seat); resolves with the first socket's final view.
 */
export async function chooseHeroes(sockets, state) {
  while (state.lobby?.heroSelection) {
    const selection = state.lobby.heroSelection;
    const updates = sockets.map(socket => receive(socket));
    (state.lobby.solo ? sockets[0] : sockets[currentPicker(selection)]).send(JSON.stringify({type: 'pick-hero', hero: availableHeroes(selection)[0]}));
    state = (await Promise.all(updates))[0];
  }
  return state;
}

/** Resolve with the first message that matches, ignoring the rest. */
export function receiveUntil(socket, match, timeout = 3000, label = 'no matching update') {
  return new Promise((resolve, reject) => {
    const onMessage = data => { const message = JSON.parse(data); if (match(message)) { cleanup(); resolve(message); } };
    const cleanup = () => { clearTimeout(timer); socket.off('message', onMessage); };
    const timer = setTimeout(() => { cleanup(); reject(Error(label)); }, timeout);
    socket.on('message', onMessage);
  });
}

/** Poll until check() returns a truthy value. */
export async function waitFor(check, { timeout = 3000, interval = 10, label = 'condition not met' } = {}) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw Error(label);
    await new Promise(resolve => setTimeout(resolve, interval));
  }
}

/**
 * Start server.js on a free port with its own state directory.
 * rooms: initial saved rooms object, written before start.
 * statePath: reuse an existing state directory (for restart tests); it is not removed on stop.
 */
export async function startServer({ rooms, env = {}, timeout = 5000, statePath: reuse } = {}) {
  const dir = reuse ? null : await mkdtemp(join(tmpdir(), 'stormy-test-'));
  const statePath = reuse ?? join(dir, 'rooms');
  await mkdir(statePath, { recursive: true });
  if (rooms) for (const [id, room] of Object.entries(rooms)) await writeFile(join(statePath, id + '.json'), JSON.stringify(room));
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: webDir,
    env: { ...process.env, HOST:'127.0.0.1', STORMY_UNSEATED_FIXTURES:'1', PORT: String(port), STORMY_STATE: statePath, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stderr.on('data', data => { output += data; });
  const exited = new Promise(resolve => child.once('exit', resolve));
  const sockets = [];
  const stop = async () => {
    for (const socket of sockets) socket.terminate();
    if (child.exitCode === null && child.signalCode === null) { child.kill(); await exited; }
    if (dir) await rm(dir, { recursive: true, force: true });
  };
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error(`Server did not start\n${output}`)), timeout);
      child.stdout.on('data', data => {
        output += data;
        if (output.includes('Room server on')) { clearTimeout(timer); resolve(); }
      });
      exited.then(() => { clearTimeout(timer); reject(Error(`Server exited\n${output}`)); });
    });
  } catch (error) { await stop(); throw error; }
  const url = `http://127.0.0.1:${port}`;
  /** Open a WebSocket; query is a string like 'room=test&token=b'. */
  const connect = query => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?${query}`);
    sockets.push(socket);
    return socket;
  };
  /** Open a WebSocket and wait for its initial state. */
  const open = async (query, timeout = 3000) => {
    const socket = connect(query);
    const initial = await receive(socket, timeout, 'no initial state');
    return { socket, initial };
  };
  return { port, url, dir, statePath, child, output: () => output, connect, open, stop };
}

/** Run fn with a started server, and always stop it. */
export async function withServer(options, fn) {
  const server = await startServer(options);
  try { return await fn(server); } finally { await server.stop(); }
}

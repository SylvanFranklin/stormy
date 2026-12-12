import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket, { WebSocketServer } from 'ws';
import { startSocketHeartbeat } from '../src/socket-heartbeat.ts';

test('idle WebSocket connections receive periodic ping frames', async () => {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise(resolve => server.once('listening', resolve));
  startSocketHeartbeat(server, 20);
  const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}`);
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Heartbeat did not arrive')), 1000);
      socket.once('ping', () => { clearTimeout(timeout); resolve(); });
      socket.once('error', reject);
    });
    assert.equal(socket.readyState, WebSocket.OPEN);
  } finally {
    socket.terminate();
    await new Promise(resolve => server.close(resolve));
  }
});

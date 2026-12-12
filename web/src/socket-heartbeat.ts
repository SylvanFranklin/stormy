import { WebSocket, type WebSocketServer } from 'ws';

/** Keep idle game connections active through proxies and tunnels. */
export function startSocketHeartbeat(server: WebSocketServer, interval = 30_000) {
  const timer = setInterval(() => {
    for (const socket of server.clients) {
      if (socket.readyState === WebSocket.OPEN) socket.ping();
    }
  }, interval);
  timer.unref();
  server.once('close', () => clearInterval(timer));
}

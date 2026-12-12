import { acceptedCompression, staticCache } from './src/static-cache.ts';
import { snapshot, recordChange, stepHistory, setHistoryLimit, historyFrame, type HistoryFrame } from './src/room-history.ts';
if (process.env.STORMY_HISTORY_LIMIT) setHistoryLimit(Number(process.env.STORMY_HISTORY_LIMIT));
import { WebSocketServer, type WebSocket } from 'ws';
import { startSocketHeartbeat } from './src/socket-heartbeat.ts';
import { diffView } from './src/view-patch.ts';
import { createAsyncRoomSaver, createRoomLoader, readRoomPreview, roomDirectory, validRoomId } from './storage.ts';
import type { PlayerColor, Room, RoomAction, RoomSocketData, Seat } from './contracts.ts';

declare module 'ws' { interface WebSocket extends RoomSocketData {} }
import { createServer, type ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import { newToken } from './src/random.ts';
import { restoreStormTokens } from './src/storm-resolution.ts';
import { boardVersion } from './src/board-migration.ts';
import { botSeatDeciding, playerHasTurn, respondingPlayer } from './src/game-state.ts';
import { botActions, captainActions, observeRoomAction } from './src/bot.ts';
import { captainPlan, type Proposal } from './src/captain.ts';
import { captainVersion, scoreMoves } from './src/captain-policy.ts';
import { botLab } from './bot-lab.ts';
import { trainingLog } from './training-log.ts';
import { policyNames, setLiveSearch } from './policy-bots.ts';
setLiveSearch();
import { EventEmitter } from 'node:events';
import { roomView as view, lobbyView, colors, initialize, controlledPlayer, startSoloStormResponses, dockedVoyageRemains, autoBurnStep, sweepPending, sweepStep, processAction, restartDemo, type ActionSession } from './room-engine.ts';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enterAsyncEncounter, settleAsyncEncounters } from './src/async-encounters.ts';
import { playerFame } from './src/fame.ts';
const directory = roomDirectory(process.env.STORMY_STATE || undefined);
const port = Number(process.env.PORT || 3001);
const rooms: Record<string, Room> = Object.create(null);
const loadRoom = createRoomLoader(directory, rooms, restoreStormTokens);
const clients = new Map<string, Set<WebSocket>>();
const roomSaver = createAsyncRoomSaver(directory, rooms, error => console.error('Unable to save rooms:', error));
// A bot simulation (scripts/bot-sim.js) runs in a throwaway server: it keeps nothing on disk and skips animation pauses.
const SIM = !!process.env.STORMY_SIM;
const save = SIM ? () => {} : roomSaver.save;
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => {
  server.close();
  void roomSaver.flush().then(() => process.exit(0), error => {
    console.error('Unable to flush rooms during shutdown:', error);
    process.exit(1);
  });
});

const sweepTimers = new Map<string, ReturnType<typeof setTimeout>>();
function cancelSweep(id: string) {
  const timer=sweepTimers.get(id);
  if (timer) { clearTimeout(timer); sweepTimers.delete(id); }
}
function scheduleSweep(id: string, room: Room) {
  if (sweepTimers.has(id) || !sweepPending(room)) return;
  sweepTimers.set(id,setTimeout(()=>{
    sweepTimers.delete(id);
    if (rooms[id] !== room) return;
    if (room.history && room.history.index < room.history.states.length - 1) return;
    const before = historyFrame(room);
    if (!sweepStep(room)) return;
    recordChange(room,before,'storm-sweep');
    save(id); broadcast(id); scheduleSweep(id,room); scheduleAutoBurn(id,room);
  }, SIM ? 0 : 1000/3));
}
// Docked voyagers' leftover cards play out at once. A card that would move the storm
// waits for its player to press Burn, so storm movement always follows a visible action.
const autoBurnTimers = new Map<string, ReturnType<typeof setTimeout>>();
const AUTO_BURN_DELAY = 0;
function scheduleAutoBurn(id: string, room: Room) {
  if (autoBurnTimers.has(id) || !dockedVoyageRemains(room)) return;
  autoBurnTimers.set(id,setTimeout(()=>{
    autoBurnTimers.delete(id);
    if (rooms[id] !== room || (room.history && room.history.index < room.history.states.length - 1)) return;
    // Burn every non-storm card in one go so players never see the intermediate steps.
    let changed=false;
    for (let step=0; step<64; step++) {
      const before=historyFrame(room);
      if (!autoBurnStep(room)) break;
      startSoloStormResponses(room);
      recordChange(room,before,'auto-burn');
      changed=true;
    }
    if (!changed) return;
    save(id); broadcast(id); scheduleSweep(id,room); scheduleAutoBurn(id,room);
  }, AUTO_BURN_DELAY));
}
function broadcast(id: string, reset=false, ack?: { socket: WebSocket; id: number; field: 'flipAck' | 'swapAck' }, extra: Record<string, unknown> = {}) {
  cancelScoring(id);
  const room = rooms[id];
  if (!(room.history && room.history.index < room.history.states.length - 1) && startSoloStormResponses(room)) save(id);
  for (const socket of clients.get(id) ?? []) {
    if (socket.readyState === 1) sendView(socket, room, {...(reset ? {reset:true} : {}), ...extra, ...(ack?.socket === socket ? {[ack.field]:ack.id} : {})});
  }
  scheduleBots(id);
}
// Bot seats play through the same message handler as people (see src/bot.ts).
// Each bot seat has a socket stand-in that is not in wss.clients, so it receives no views.
const BOT_DELAY = Number(process.env.STORMY_BOT_DELAY ?? 600);
const BOT_DEBUG = !!process.env.STORMY_BOT_DEBUG;
const botSockets = new WeakMap<Seat, EventEmitter>();
const botTimers = new Map<string, ReturnType<typeof setTimeout>>();
const captainClients = new WeakSet<WebSocket>();
// A suspended tab can wake up after the room has already played the move. Stop
// waiting for it until it catches up, then use it again on the next decision.
const lateScores = new WeakMap<WebSocket, {request:number; length:number}>();
const validScores = (scores: unknown, length: number): scores is number[] =>
  Array.isArray(scores) && scores.length === length && scores.every(n => Number.isFinite(n) && Math.abs(n) < 10000);
interface ScoredPlan { index: number; plan: Proposal[]; scores?: number[] }
const scoring = new Map<string, {socket: WebSocket; request: number; timer: ReturnType<typeof setTimeout>; finish: (scores?: number[]) => void}>();
let nextRequest = 0;
function cancelScoring(id: string) {
  clearTimeout(scoring.get(id)?.timer);
  scoring.delete(id);
}

/** Only the host of a game against bots can help score public alternatives. Hand contents, Helen
 * memory, private bonuses and actual actions stay here. Disconnects and old clients play locally. */
function requestScores(id: string, room: Room, index: number, plan: Proposal[]) {
  if (plan.length < 2 || room.lobby.seats.slice(1).some(seat => !seat.bot)) return false;
  const socket = [...(clients.get(id) ?? [])].find(peer =>
    peer.seat === room.lobby.seats[0] && peer.readyState === 1 && captainClients.has(peer));
  if (!socket) return false;
  const request = ++nextRequest, rows = plan.map(p => p.features);
  const finish = (scores?: number[]) => {
    if (scoring.get(id)?.request !== request) return;
    cancelScoring(id);
    if (rooms[id] !== room) return;
    if (!validScores(scores,rows.length)) {
      captainClients.delete(socket);
      scores = undefined;
    }
    // A demo watcher must never be able to steer a seat.
    if (scores && room.lobby.demo && !scoreMoves(rows).every((value,i) => scores[i] === value)) scores = undefined;
    botTurn(id,{index, plan, scores});
  };
  const timer = setTimeout(() => {
    if (scoring.get(id)?.request !== request) return;
    lateScores.set(socket,{request,length:rows.length});
    finish();
  },350);
  scoring.set(id,{socket, request, finish, timer});
  socket.send(JSON.stringify({type:'captain-score', request, rows}));
  return true;
}
/** A finished demo game shows its end screen this long, then starts a new game. */
const DEMO_RESTART_DELAY = Number(process.env.STORMY_DEMO_RESTART_DELAY ?? 15000);
const demoRestartTimers = new Map<string, ReturnType<typeof setTimeout>>();
const botStuck = new Map<string, string>();
// One snapshot serves every candidate a bot tries until one is accepted: a rejected candidate leaves the room as it was.
let botBefore: { room: Room; state: HistoryFrame } | null = null;
// Keep rooms warm across the lobby/game socket handoff and short disconnects.
// An idle room can be released as soon as its latest atomic write has landed.
const idleTimers = new Map<string, ReturnType<typeof setTimeout>>();
const idleMs = Number(process.env.STORMY_ROOM_IDLE_MS || 60_000);
function releaseRoom(id: string) {
  cancelScoring(id);
  for (const timers of [idleTimers, sweepTimers, autoBurnTimers, botTimers, demoRestartTimers]) {
    clearTimeout(timers.get(id));
    timers.delete(id);
  }
  for (const seat of rooms[id].lobby?.seats ?? []) botStuck.delete(`${id}:${seat.color}`);
  delete rooms[id];
}
function scheduleIdle(id: string) {
  if (SIM || clients.has(id) || !rooms[id]) return;
  clearTimeout(idleTimers.get(id));
  idleTimers.set(id, setTimeout(() => {
    idleTimers.delete(id);
    if (clients.has(id) || !rooms[id]) return;
    if (roomSaver.busy(id) || sweepTimers.has(id) || autoBurnTimers.has(id)) return scheduleIdle(id);
    releaseRoom(id);
  }, idleMs).unref());
}
async function findRoom(id: string): Promise<Room | undefined> {
  // A deleted room must stay unavailable even while unlink is queued behind a save.
  if (!validRoomId(id) || (!rooms[id] && roomSaver.busy(id))) return;
  const room = await loadRoom(id);
  if (room && rooms[id] === room) {
    scheduleIdle(id);
    return room;
  }
}
function botSocket(id: string, seat: Seat) {
  let socket=botSockets.get(seat);
  if (!socket) {
    socket=Object.assign(new EventEmitter(), {readyState:1, isBot:true, send() {}, close() {}, ping() {}, terminate() {}});
    wss.emit('connection', socket, {url:`/ws?room=${encodeURIComponent(id)}&token=${encodeURIComponent(seat.token)}`});
    botSockets.set(seat,socket);
  }
  return socket;
}
function scheduleBots(id: string) {
  const room=rooms[id];
  if (botTimers.has(id) || scoring.has(id) || !room?.lobby?.started || !room.lobby.seats.some(seat=>seat.bot)) return;
  botTimers.set(id,setTimeout(()=>{ botTimers.delete(id); botTurn(id); }, room.lobby.botDelay ?? BOT_DELAY));
}
/** Demo games restart by themselves: after the end screen, the bots pick heroes for a new game. */
function scheduleDemoRestart(id: string) {
  if (demoRestartTimers.has(id)) return;
  demoRestartTimers.set(id,setTimeout(()=>{
    demoRestartTimers.delete(id);
    const room=rooms[id];
    if (!room || !restartDemo(room)) return;
    cancelSweep(id); save(id); broadcast(id,true);
  }, DEMO_RESTART_DELAY));
}
/** One bot move: the first candidate of any bot seat that changes the room. */
function botTurn(id: string, scored?: ScoredPlan) {
  // Timers and people change the room between bot turns, so the shared snapshot lives for one turn only.
  try { tryBotSeats(id, scored); } finally { botBefore = null; }
}
function tryBotSeats(id: string, scored?: ScoredPlan) {
  const room=rooms[id];
  if (!room?.lobby?.started || (room.history && room.history.index < room.history.states.length - 1)) return;
  const seats=room.lobby.seats;
  if (room.lobby.demo && room.game?.phase === 'complete') { scheduleDemoRestart(id); return; }
  for (const [index, seat] of seats.entries()) {
    if (!seat.bot || index < (scored?.index ?? 0)) continue;
    // Each tried action costs a room snapshot, so only seats with a decision to make try any.
    if (room.game && !room.lobby.heroSelection && !botSeatDeciding(room.game,seat.color)) continue;
    let actions: RoomAction[];
    if (seat.botConfig?.policy === 'Captain') {
      const ready = scored?.index === index ? scored : undefined;
      const plan = ready?.plan ?? captainPlan(room,seat,index);
      if (!ready && requestScores(id,room,index,plan)) return;
      actions = captainActions(room,seat,index,undefined,plan,ready?.scores);
    } else actions = botActions(room,seat.color,index,seat.botConfig,seat);
    for (const action of actions) {
      // recordChange appends a new state object for every accepted action.
      const before=room.history?.states.at(-1);
      if (botBefore?.room !== room) botBefore={room, state:historyFrame(room)};
      try { botSocket(id,seat).emit('message', Buffer.from(JSON.stringify(action))); } catch (err) { console.error('Bot action failed:', err); botBefore=null; }
      if (rooms[id] !== room) { botBefore=null; return; }
      if (room.history?.states.at(-1) !== before) { botBefore=null; botStuck.delete(`${id}:${seat.color}`); scheduleBots(id); return; }
    }
    // Report a bot that has a decision to make but no candidate the rules accept.
    if (BOT_DEBUG && room.game && room.game.phase !== 'complete' && !room.lobby.heroSelection && !sweepTimers.has(id) && !autoBurnTimers.has(id) && playerHasTurn(room.game,seat.color)) {
      const g=room.game, where=[g.phase,g.voyageStage,g.encounterStep,g.encounter?.name,g.stormGroup?.stage,g.stormEncounter?.stage].filter(Boolean).join('/');
      if (botStuck.get(`${id}:${seat.color}`) !== where) { botStuck.set(`${id}:${seat.color}`,where); console.warn(`Bot ${seat.color} in room ${id} has no accepted action at ${where}`); }
    }
  }
}
/**
 * Send a socket its view of the room. Delta clients receive {view} once and
 * {patch} afterwards, so an action costs the bytes it changed; one-shot flags
 * travel beside either and never enter the patched view.
 */
/** A demo shows its watcher the hands of whichever bot is deciding, as a solo player would see them. */
function watchedSeat(room: Room, socket: WebSocket) {
  const lobby=room.lobby;
  if (!lobby?.demo || !room.game || lobby.heroSelection || socket.seat !== lobby.seats[0]) return socket.seat;
  const color=respondingPlayer(room.game);
  return lobby.seats.find(seat=>seat.color===color) || socket.seat;
}
function sendView(socket: WebSocket, room: Room, flags: Record<string, unknown> = {}) {
  if (socket.lobbyOnly && room.lobby) return socket.send(JSON.stringify({lobby:lobbyView(room, socket.seat)}));
  const watched = watchedSeat(room, socket), current = view(room, watched, socket.compactView, socket.countsOnly);
  if (watched !== socket.seat && current.lobby) current.lobby.host = true;
  if (!socket.deltaView) return socket.send(JSON.stringify({...current, ...flags}));
  // The sorted card catalogue is immutable and often most of the view.
  // Keep its reference, and copy only the mutable data for the next diff.
  const next = JSON.parse(JSON.stringify({...current, deckContents:null}));
  next.deckContents = current.deckContents;
  const previous = socket.viewState;
  socket.viewState = next;
  if (previous) {
    const patch = diffView(previous, next) ?? {};
    const message = JSON.stringify({patch, ...flags});
    // Small patches never warrant serializing the whole view for comparison.
    if (message.length < 4096) return socket.send(message);
    const full = JSON.stringify({view:current, ...flags});
    return socket.send(message.length < full.length * 0.6 ? message : full);
  }
  socket.send(JSON.stringify({view:current, ...flags}));
}
function reply(res: ServerResponse, status: number, body?: unknown, headers?: Record<string, string>) {
  res.writeHead(status, headers); res.end(body === undefined ? undefined : JSON.stringify(body));
}
const jsonHeaders = {'Content-Type':'application/json', 'Cache-Control':'no-store'};
function playerSeat(room: Room | undefined, proof: unknown) {
  if (!room?.lobby || typeof proof !== 'string' || !proof) return;
  const {seats, solo, demo} = room.lobby;
  return seats.find((seat, i) => seat.token === proof && (!solo || i === 0) && (!seat.bot || (demo && i === 0)));
}
function savedSession(id: string, room: Room, seat: Seat) {
  const {lobby, game} = room;
  return {
    id, turn: game.turn, season: game.season, phase: game.phase, activePlayer: game.activePlayer,
    solo: !!lobby.solo, mode: lobby.mode, host: seat === lobby.seats[0], seat: {color:seat.color, name:seat.name},
    others: lobby.solo ? [] : lobby.seats.filter(s => s !== seat).map(s => s.name),
    pieces: room.pieces ?? {},
    heroes: lobby.solo ? (game.playerOrder || Object.keys(game.players || {}) as PlayerColor[]).map(color => ({
      color, fame: playerFame(room, color, game.phase === 'complete'),
    })) : [],
  };
}
// Only isolated legacy fixtures lack a lobby. Production rooms always require a seat.
const allowUnseated = process.env.HOST === '127.0.0.1' && process.env.STORMY_UNSEATED_FIXTURES === '1';
const dist = fileURLToPath(new URL('./dist/', import.meta.url));
const mimeTypes: Record<string, string> = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json', '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml', '.pdf':'application/pdf', '.ico':'image/x-icon', '.woff2':'font/woff2'};
async function serveClient(pathname: string, res: ServerResponse, head: boolean, ifNoneMatch?: string, acceptEncoding?: string) {
  let decoded: string;
  try { decoded = decodeURIComponent(pathname); } catch { return reply(res, 400); }
  const path = resolve(dist, '.' + decoded);
  if (path !== resolve(dist) && !path.startsWith(dist.endsWith(sep) ? dist : dist + sep)) return reply(res, 404);
  let target = path, stats;
  try { stats = await stat(target); if (!stats.isFile()) throw new Error('Not a file'); }
  catch {
    if (!['/', '/state', '/color-palette'].includes(decoded)) return reply(res, 404);
    target = resolve(dist, 'index.html');
    try { stats = await stat(target); } catch { return reply(res, 404); }
  }
  const contentType = mimeTypes[extname(target)] || 'application/octet-stream';
  const compressible = /\.(?:js|css)$/.test(target);
  let encoding: 'br' | 'gzip' | undefined;
  if (compressible) for (const candidate of acceptedCompression(acceptEncoding)) {
    const compressed = target + (candidate === 'br' ? '.br' : '.gz');
    try { const compressedStats = await stat(compressed); if (!compressedStats.isFile()) continue; target = compressed; stats = compressedStats; encoding = candidate; break; } catch {}
  }
  const cache = staticCache(decoded, stats.size, stats.mtimeMs, ifNoneMatch, encoding);
  const headers = {'Content-Type': contentType, 'X-Content-Type-Options':'nosniff', 'Cache-Control':cache.cacheControl, 'ETag':cache.etag, ...(compressible ? {'Vary':'Accept-Encoding'} : {}), ...(encoding ? {'Content-Encoding':encoding} : {})};
  if (cache.matches) { res.writeHead(304, headers); return res.end(); }
  if (res.destroyed) return;
  if (head) { res.writeHead(200, headers); return res.end(); }
  const stream = createReadStream(target);
  res.on('close', () => stream.destroy());
  stream.on('error', () => { if (!res.headersSent) reply(res, 404); else res.destroy(); });
  stream.on('open', () => {
    res.writeHead(200, headers);
    stream.pipe(res);
  });
}
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const bearer = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    if (url.pathname === '/health' && req.method === 'GET') {
      reply(res, 200, {status:'ok'}, jsonHeaders);
    } else if (url.pathname === '/api/state' && req.method === 'GET') {
      const room = await findRoom(url.searchParams.get('room'));
      if (!room || (room.lobby ? !playerSeat(room, bearer) : !allowUnseated)) return reply(res, 404, {error:'Room not found'}, jsonHeaders);
      if (room.lobby?.demo) scheduleBots(url.searchParams.get('room'));
      const {shuffleState, history, trialCombat, ...snapshot} = room;
      if (SIM && history) (snapshot as Record<string, unknown>).recentActions = history.actions.slice(-30);
      reply(res, 200, snapshot.lobby ? {...snapshot,lobby:{...snapshot.lobby,seats:snapshot.lobby.seats.map(({token,...seat})=>seat)}} : snapshot, jsonHeaders);
    } else if (url.pathname === '/api/sessions' && req.method === 'GET') {
      // Older clients must never receive the global directory.
      reply(res, 200, {sessions:[]}, jsonHeaders);
    } else if (url.pathname.startsWith('/api/sessions/') && req.method === 'DELETE') {
      const id = decodeURIComponent(url.pathname.slice('/api/sessions/'.length));
      const room = await findRoom(id);
      const host = room?.lobby?.seats[0];
      if (!host || rooms[id] !== room || !room.lobby.started || playerSeat(room, bearer) !== host) return reply(res, 404, {error:'Saved game not found'}, jsonHeaders);
      releaseRoom(id);
      save(id);
      for (const socket of clients.get(id) ?? []) socket.close(1008, 'Saved game deleted');
      reply(res, 200, {deleted:id}, jsonHeaders);
    } else if (req.method === 'POST' && ['/api/sessions','/resume','/room','/join'].includes(url.pathname)) {
      const limit = url.pathname === '/api/sessions' ? 16384 : 4096;
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > limit) return reply(res, 413);
      }
      const body = JSON.parse(raw || '{}');
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(res, 400);
      if (url.pathname === '/api/sessions') {
        // One lookup per submitted membership, independent of the server's total room count.
        if (!Array.isArray(body.seats) || body.seats.length > 64) return reply(res, 400);
        const sessions = [];
        for (const claim of body.seats) {
          if (!validRoomId(claim?.room) || !claim.token || typeof claim.token !== 'string') continue;
          const id = claim.room;
          if (!rooms[id] && roomSaver.busy(id)) continue;
          const room = rooms[id] ?? await readRoomPreview(directory, id);
          const seat = playerSeat(room, claim.token);
          if (seat && room.lobby.started && room.game) sessions.push(savedSession(id, room, seat));
        }
        return reply(res, 200, {sessions}, jsonHeaders);
      }
      if (url.pathname === '/room') {
        const {mode} = body;
        if (mode !== undefined && mode !== 'trial') return reply(res,400);
        const id = randomBytes(18).toString('base64url');
        rooms[id] = { pieces: {}, log: [], boardVersion, lobby:{started:false,seats:[],mode} };
        save(id); scheduleIdle(id);
        return reply(res, 201, {id}, jsonHeaders);
      }
      const {room:id, token:proof, color, name} = body;
      const room = await findRoom(id);
      let seat = playerSeat(room, proof);
      if (url.pathname === '/resume') {
        if (!room?.lobby?.started || !seat || (color !== undefined && seat.color !== color)) return reply(res, 404, {error:'Saved seat not found in this browser.'}, jsonHeaders);
      } else if (!seat) {
        if (!room?.lobby || proof !== undefined) return reply(res, 404, {error:'Room or seat not found'}, jsonHeaders);
        const lobby = room.lobby;
        if (lobby.started || lobby.seats.length >= (lobby.mode === 'trial' ? 2 : 4)) return reply(res, 409, {error:lobby.started ? 'Game already started. Resume in the browser you joined with.' : 'Room is full'}, jsonHeaders);
        seat = {color:colors[lobby.seats.length], name:String(name || '').trim().slice(0,24) || `Player ${lobby.seats.length+1}`, token:newToken()};
        lobby.seats.push(seat); save(id); broadcast(id);
      }
      reply(res, 200, {token:seat.token, color:seat.color}, jsonHeaders);
    } else if (url.pathname === '/api/dev/bot-lab' && process.env.STORMY_DEV_TOOLS) {
      botLab(req, res);
    } else if (url.pathname === '/api/bot-policies' && req.method === 'GET') {
      // Trained networks a bot seat can use (none on a server without weights files).
      reply(res, 200, {policies: policyNames()}, jsonHeaders);
    } else if (url.pathname === '/api/dev/training' && process.env.STORMY_DEV_TOOLS) {
      trainingLog(req, res);
    } else if (req.method === 'GET' || req.method === 'HEAD') serveClient(url.pathname, res, req.method === 'HEAD', req.headers['if-none-match'], req.headers['accept-encoding']);
    else reply(res, 404);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof URIError) return reply(res, 400);
    console.error('Room request failed:', error);
    if (!res.headersSent) reply(res, 500);
  }
});
const wss = new WebSocketServer({
  server, path:'/ws',
  // Room updates are mostly unchanged. Reuse the outgoing compression context
  // when the client permits it; incoming actions are small and do not need one.
  perMessageDeflate: {threshold:1024, clientNoContextTakeover:true, zlibDeflateOptions:{level:1}},
});
startSocketHeartbeat(wss);

wss.on('connection', (socket, req) => {
  const params = new URL(req.url, 'http://localhost').searchParams;
  const id = params.get('room');
  socket.on('error', () => socket.terminate());
  // Bot socket stand-ins are attached synchronously inside the current action.
  if (!validRoomId(id)) return socket.close(1008, 'Room not found');
  if (rooms[id]) return attachSocket(socket, params, id, rooms[id]);
  socket.pause();
  void findRoom(id).then(room => {
    if (socket.readyState !== 1) return;
    if (room && room === rooms[id]) attachSocket(socket, params, id, room);
    else socket.close(1008, 'Room not found');
    socket.resume();
  });
});

function attachSocket(socket: WebSocket, params: URLSearchParams, id: string, room: Room) {
  const seatToken = params.get('token');
  const bot = (socket as {isBot?: boolean}).isBot;
  const seat = bot ? room.lobby.seats.find(s => s.token === seatToken) : playerSeat(room, seatToken);
  if (room.lobby ? !seat : !allowUnseated) return socket.close(1008, 'Invalid player');
  if (!bot) {
    const peers = clients.get(id) ?? new Set<WebSocket>();
    for (const peer of peers) if (seat && peer.seat === seat) peer.close(1000, 'Reconnected');
    if ([...peers].filter(peer => peer.readyState === 1).length >= 4) return socket.close(1008, 'Room full');
    clearTimeout(idleTimers.get(id));
    idleTimers.delete(id);
    peers.add(socket);
    clients.set(id, peers);
    socket.once('close', () => {
      peers.delete(socket);
      if (!peers.size) { clients.delete(id); scheduleIdle(id); }
    });
  }
  socket.lobbyOnly = params.get('view') === 'lobby';
  if (!bot && !socket.lobbyOnly && params.get('captain') === String(captainVersion)) captainClients.add(socket);
  socket.room = id; socket.seat=seat; socket.deltaView=params.get('view') === 'game-v3'; socket.countsOnly=socket.deltaView || params.get('view') === 'game-v2'; socket.compactView=socket.countsOnly || params.get('view') === 'game';
  if (!bot && (!room.lobby || room.lobby.started)) {
    // Persist migrations, but skip writes on unchanged reconnects.
    const [before, decks] = historyFrame(room);
    initialize(room);
    startSoloStormResponses(room);
    const [after, nextDecks] = historyFrame(room);
    if (after !== before || nextDecks !== decks) save(id);
  }
  if (!bot) { sendView(socket,room); scheduleSweep(id,room); scheduleAutoBurn(id,room); scheduleBots(id); }
  const isHost = () => !room.lobby || seat === room.lobby.seats[0];
  socket.on('message', raw => {
    if (socket.readyState !== 1 || rooms[id] !== room) return;
    let action: RoomAction;
    try { action = JSON.parse(raw.toString()); } catch { return; }
    if (!action || typeof action.type !== 'string') return;
    if (action.type === 'captain-scores') {
      const pending = scoring.get(id);
      const reply = action as RoomAction & {request?: number; scores?: number[]};
      if (pending?.socket === socket && pending.request === reply.request) pending.finish(reply.scores);
      else {
        const late = lateScores.get(socket);
        if (late && late.request === reply.request && validScores(reply.scores,late.length)) {
          lateScores.delete(socket);
          captainClients.add(socket);
        }
      }
      return;
    }
    // A person watching a demo cannot act for the bot that holds their seat.
    if (seat?.bot && !bot && action.type !== 'save-game') return;
    if (action.type === 'set-admin-mode' && typeof action.enabled === 'boolean') { socket.adminMode=action.enabled && isHost(); socket.ignoreStorm=socket.adminMode && action.ignoreStorm === true; return; }
    if (action.type === 'save-game') {
      if (!isHost() || !room.game) return;
      const { lobby, ...game } = snapshot(room);
      socket.send(JSON.stringify({ type: 'game-save', save: { format: 'stormy-seas-save', version: 1, players: Object.keys(room.game.players).sort(), solo: !!lobby?.solo, game } }));
      return;
    }
    if (action.type === 'load-game') {
      if (!isHost()) return;
      const data = action.save;
      const game = data?.game;
      const players = room.game?.players && Object.keys(room.game.players).sort();
      if (!data || data.format !== 'stormy-seas-save' || data.version !== 1 || !game || typeof game !== 'object' || Array.isArray(game) || game.lobby || game.history || !game.game || !game.game.players || !game.decks || !game.pieces || !game.storm || !Array.isArray(game.log) || !Array.isArray(data.players) || JSON.stringify(data.players) !== JSON.stringify(Object.keys(game.game.players).sort()) || (players && JSON.stringify(players) !== JSON.stringify(data.players)) || (!!room.lobby?.solo !== !!data.solo)) {
        socket.send(JSON.stringify({type:'game-save-error', message:'Invalid save file or player setup does not match this game.'}));
        return;
      }
      cancelSweep(id);
      const lobby = room.lobby;
      for (const key of Object.keys(room) as (keyof Room)[]) delete room[key];
      Object.assign(room, game, {lobby});
      save(id); broadcast(id,true); scheduleSweep(id,room);
      return;
    }
    if (action.type === 'history-back' || action.type === 'history-forward') {
      if (!socket.adminMode || !isHost()) return;
      cancelSweep(id);
      if (stepHistory(room, action.type === 'history-back' ? -1 : 1)) {
        save(id); broadcast(id,false,undefined,{historyStep:true});
        if (room.history.index === room.history.states.length - 1) { scheduleSweep(id,room); }
      }
      return;
    }
    const unrecorded = ['start-game','reset-game','restart-game','toggle-end-screen','rename-player'].includes(action.type);
    const before = unrecorded ? null : bot && botBefore?.room === room ? botBefore.state : historyFrame(room);
    // Accumulate effects only for this action. Save and publish after the
    // acting hero's encounter is parked and the undo entry has been recorded.
    let needsSave = false, pending = false, reset = false;
    const session: ActionSession = {
      room, seat, client:socket, devTools:!!process.env.STORMY_DEV_TOOLS,
      commit(restart = false) { needsSave = pending = true; reset ||= restart; scheduleAutoBurn(id, room); },
      save() { needsSave = true; },
      broadcast() { pending = true; },
      scheduleSweep: () => scheduleSweep(id,room), cancelSweep: () => cancelSweep(id),
    };
    if (room.game?.asyncEncounters) enterAsyncEncounter(room.game, controlledPlayer(room,seat));
    try { processAction(session, action); } finally { if (room.game) settleAsyncEncounters(room.game); }
    if (pending) startSoloStormResponses(room);
    if (action.type === 'start-game' && pending) delete room.history;
    const changed = !unrecorded && recordChange(room,before,action.type);
    // These change the room without a history entry, so a cached bot snapshot can be stale.
    if (changed || unrecorded) botBefore = null;
    // Bots may learn from what any seat did (src/bot-helen.ts).
    if (changed && room.game) { try { observeRoomAction(room,controlledPlayer(room,seat),action); } catch (err) { console.error('Bot observation failed:', err); } }
    if (changed || needsSave) save(id);
    const flipAck = ['flip-cargo','flip-upkeep-gift','move-cargo','move-upkeep-gift','stack-gifts'].includes(action.type) && Number.isSafeInteger(action.clientFlipId) && (action.clientFlipId ?? -1) >= 0 ? action.clientFlipId : undefined;
    const swapAck = action.type === 'swap-helens' && Number.isSafeInteger(action.clientSwapId) && (action.clientSwapId ?? -1) >= 0 ? action.clientSwapId : undefined;
    const ack = flipAck !== undefined ? {socket, id:flipAck, field:'flipAck' as const} : swapAck !== undefined ? {socket, id:swapAck, field:'swapAck' as const} : undefined;
    if (pending) { botBefore = null; broadcast(id, reset, ack); }
    else if (ack) sendView(socket,room,{[ack.field]:ack.id});
  });
}
// The tunnel reuses idle connections; outlive its idle timeout so requests never race a close.
server.keepAliveTimeout = 95_000;
server.headersTimeout = 100_000;
server.listen(port, process.env.HOST || '0.0.0.0', () => { console.log(`Room server on :${port}`); });

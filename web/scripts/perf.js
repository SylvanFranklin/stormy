#!/usr/bin/env node
// Measure the production build: load transfer, load timing and idle CPU.
//
//   bun run build && node scripts/perf.js --scenario NAME [--seat COLOR] [--idle MS] [--cpu N] [--json]
//
// Starts an isolated room server on dist/, so web/rooms is never changed.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureSeat, seedSeats } from './fixture-seat.js';
import { chromium } from 'playwright-core';

const web = fileURLToPath(new URL('..', import.meta.url));
const argv = process.argv.slice(2), opts = {};
for (let i = 0; i < argv.length; i++) { const key = argv[i].replace(/^--/, ''); if (key === 'json') opts.json = true; else opts[key] = argv[++i]; }
const idle = Number(opts.idle ?? 5000);
const freePort = () => new Promise(res => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });

const dir = mkdtempSync(join(tmpdir(), 'stormy-perf-'));
let child, browser;
const cleanup = () => { if (child?.exitCode === null) child.kill(); rmSync(dir, { recursive: true, force: true }); };
process.on('exit', cleanup);
try {
  const state = join(dir, 'rooms'); mkdirSync(state);
  let roomId, room, player;
  if (opts.scenario) { ({ id: roomId, room } = JSON.parse(readFileSync(join(web, 'scenarios', opts.scenario + '.json'), 'utf8'))); player = fixtureSeat(room, opts.seat || room.game?.activePlayer); writeFileSync(join(state, roomId + '.json'), JSON.stringify(room)); }
  const port = await freePort();
  child = spawn(process.execPath, ['server.js'], { cwd: web, env: { ...process.env, PORT: String(port), STORMY_STATE: state }, stdio: ['ignore', 'pipe', 'pipe'] });
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; ; i++) { try { await fetch(base + '/health'); break; } catch { if (i > 100) throw Error('Server did not start'); await new Promise(r => setTimeout(r, 100)); } }

  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  await context.addInitScript(() => { localStorage.setItem('stormy-seas-settings', JSON.stringify({ settingsVersion: 2 })); });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable'); await cdp.send('Performance.enable');
  if (opts.cpu) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opts.cpu) });
  const requests = new Map();
  cdp.on('Network.requestWillBeSent', e => requests.set(e.requestId, { url: e.request.url.replace(base, ''), type: e.type }));
  cdp.on('Network.loadingFinished', e => { const r = requests.get(e.requestId); if (r) r.bytes = e.encodedDataLength; });
  let wsBytes = 0, wsFrames = 0;
  cdp.on('Network.webSocketFrameReceived', e => { wsBytes += e.response.payloadData.length; wsFrames++; });
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));

  const seat = player?.color;
  if (roomId) await seedSeats(context, [[roomId, player]], base);
  const started = Date.now();
  await page.goto(roomId ? base + '/?room=' + roomId + (seat ? '&seat=' + seat : '') : base, { waitUntil: 'commit' });
  if (roomId) await page.waitForSelector('.gameplay-area', { timeout: 20000 });
  const ready = Date.now() - started;
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  const loaded = await metrics();
  const byType = {};
  for (const r of requests.values()) { const t = (byType[r.type] ??= { count: 0, bytes: 0 }); t.count++; t.bytes += r.bytes || 0; }
  const total = [...requests.values()].reduce((sum, r) => sum + (r.bytes || 0), 0);
  const largest = [...requests.values()].sort((a, b) => (b.bytes || 0) - (a.bytes || 0)).slice(0, 15).map(r => [r.bytes, r.url]);
  const dom = await page.evaluate(() => ({ nodes: document.querySelectorAll('*').length, images: document.images.length, cue: document.querySelectorAll('.progress-cue,.shimmer-action,.phase-progress-cue').length }));
  await page.waitForTimeout(idle);
  const after = await metrics();
  const delta = key => Math.round((after[key] - loaded[key]) * 1000);
  const result = {
    scenario: opts.scenario || 'welcome', readyMs: ready, requests: requests.size, transferKB: Math.round(total / 1024), byType, wsFrames, wsKB: Math.round(wsBytes / 1024), dom,
    load: { scriptMs: Math.round(loaded.ScriptDuration * 1000), styleMs: Math.round(loaded.RecalcStyleDuration * 1000), layoutMs: Math.round(loaded.LayoutDuration * 1000), taskMs: Math.round(loaded.TaskDuration * 1000), heapMB: Math.round(loaded.JSHeapUsedSize / 1048576) },
    idle: { ms: idle, scriptMs: delta('ScriptDuration'), styleMs: delta('RecalcStyleDuration'), layoutMs: delta('LayoutDuration'), taskMs: delta('TaskDuration') },
    largest,
  };
  console.log(JSON.stringify(result, null, opts.json ? 0 : 1));
} finally { await browser?.close(); cleanup(); }

#!/usr/bin/env node
// Screenshot the web game, optionally in a saved state, so agents can check UI work.
//
//   node scripts/shot.js                               welcome screen
//   node scripts/shot.js --scenario NAME               room from scenarios/NAME.json
//   node scripts/shot.js --room ID [--state DIR]      room copied from web/rooms (or DIR)
//   options:
//     --seat COLOR       seat to view (default: the active player)
//     --click TEXT       click the first visible button/element with this text (repeatable, in order)
//     --key KEY          press a key, for example Space or s (repeatable, in order with --click)
//     --hover TEXT       move the pointer over the first visible button/element with this text (repeatable, in order)
//     --selector CSS     capture only this element, for example .gameplay-area
//     --size WxH         viewport (default 1600x1000)
//     --settings JSON    merged into the saved settings, for example '{"darkMode":true}'
//     --wait MS          settle time after load and after each step (default 700)
//     --out PATH         PNG path (default ../output/shots/<name>.png)
//     --url URL          use a running dev server instead of an isolated one (rooms must exist there)
//     --saved A,B        also put these scenarios in the isolated server, unopened (fills Resume a game)
//     --path PATH        open this path without a room, for example '/?lab=training&run=NAME' (the Bot lab; dev tools are on)
//
// Without --url the script starts its own room server and Vite on free ports with a
// temporary state directory, so the live rooms directory is never changed.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureSeat, seedSeats } from './fixture-seat.js';
import { chromium } from 'playwright-core';
import { register } from 'tsx/esm/api';
register();
const { roomDirectory, validRoomId } = await import('../storage.ts');

const web = fileURLToPath(new URL('..', import.meta.url));
const argv = process.argv.slice(2), opts = { steps: [] };
for (let i = 0; i < argv.length; i++) {
  const key = argv[i].replace(/^--/, ''), value = argv[++i];
  if (value === undefined) throw Error(`Missing value for --${key}`);
  if (key === 'click' || key === 'key' || key === 'hover') opts.steps.push([key, value]); else opts[key] = value;
}
const [width, height] = (opts.size || '1600x1000').split('x').map(Number);
const settle = Number(opts.wait ?? 700);

let roomId, room;
if (opts.scenario) ({ id: roomId, room } = JSON.parse(readFileSync(join(web, 'scenarios', opts.scenario + '.json'), 'utf8')));
else if (opts.room) {
  roomId = opts.room;
  if (!opts.url) {
    if (!validRoomId(roomId)) throw Error(`Invalid room id: ${roomId}`);
    const source = roomDirectory(opts.state || process.env.STORMY_STATE || join(web, 'rooms'));
    const { history, ...rest } = JSON.parse(readFileSync(join(source, roomId + '.json'), 'utf8')); room = rest;
  }
}
const name = opts.scenario || opts.room || 'welcome';
const out = resolve(opts.out || join(web, '..', 'output', 'shots', name + '.png'));

const freePort = () => new Promise(res => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
async function waitForHttp(url, child, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw Error('Dev process exited early');
    try { await fetch(url); return; } catch {}
    await new Promise(r => setTimeout(r, 150));
  }
  throw Error('Timed out waiting for ' + url);
}

const children = [], logs = [];
let dir, base = opts.url;
const cleanup = () => { for (const c of children) if (c.exitCode === null) c.kill(); if (dir) rmSync(dir, { recursive: true, force: true }); };
process.on('exit', cleanup);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

let browser;
const memberships = [];
try {
  if (!base) {
    dir = mkdtempSync(join(tmpdir(), 'stormy-shot-'));
    const state = join(dir, 'rooms');
    mkdirSync(state);
    if (room) {
      if (!validRoomId(roomId)) throw Error(`Invalid room id: ${roomId}`);
      memberships.push([roomId, fixtureSeat(room, opts.seat || room.game?.activePlayer)]);
      writeFileSync(join(state, roomId + '.json'), JSON.stringify(room));
    }
    // --saved A,B seeds extra scenario rooms without opening them, for example to fill the saved-games list.
    for (const extra of opts.saved ? opts.saved.split(',') : []) {
      const saved = JSON.parse(readFileSync(join(web, 'scenarios', extra + '.json'), 'utf8'));
      if (!validRoomId(saved.id)) throw Error('Invalid scenario room ID');
      memberships.push([saved.id, fixtureSeat(saved.room)]);
      writeFileSync(join(state, saved.id + '.json'), JSON.stringify(saved.room));
    }
    const [serverPort, vitePort] = [await freePort(), await freePort()];
    const env = { ...process.env, PORT: String(serverPort), STORMY_STATE: state, STORMY_DEV_TOOLS: '1' };
    const start = args => { const c = spawn(process.execPath, args, { cwd: web, env, stdio: ['ignore', 'pipe', 'pipe'] }); c.stdout.on('data', d => logs.push(String(d))); c.stderr.on('data', d => logs.push(String(d))); children.push(c); return c; };
    const server = start(['server.js']);
    const vite = start(['node_modules/vite/bin/vite.js', '--port', String(vitePort), '--strictPort', '--host', '127.0.0.1']);
    await waitForHttp(`http://127.0.0.1:${serverPort}/health`, server);
    base = `http://127.0.0.1:${vitePort}`;
    await waitForHttp(base, vite);
  }

  const seat = memberships.find(([id]) => id === roomId)?.[1].color || opts.seat;
  if (roomId && opts.url) {
    if (!process.env.STORMY_SEAT_TOKEN || !seat) throw Error('--url with a room requires --seat and STORMY_SEAT_TOKEN');
    memberships.push([roomId, {token:process.env.STORMY_SEAT_TOKEN}]);
  }
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  await seedSeats(context, memberships, base);
  const extra = opts.settings ? JSON.parse(opts.settings) : {};
  await context.addInitScript(extra => {
    const saved = JSON.parse(localStorage.getItem('stormy-seas-settings') || '{}');
    localStorage.setItem('stormy-seas-settings', JSON.stringify({ ...saved, settingsVersion: 2, ...extra }));
  }, extra);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });

  const url = roomId ? `${base}/?room=${encodeURIComponent(roomId)}${seat ? '&seat=' + seat : ''}` : base + (opts.path || '');
  await page.goto(url, { waitUntil: 'networkidle' });
  if (roomId) await page.waitForSelector('.gameplay-area, .trial-combat, [class*="trial"]', { timeout: 20000 });
  await page.waitForTimeout(settle);

  for (const [kind, value] of opts.steps) {
    if (kind === 'key') await page.keyboard.press(value);
    else {
      const target = page.getByRole('button', { name: value }).or(page.getByText(value, { exact: false })).or(page.getByAltText(value, { exact: false })).filter({ visible: true }).first();
      if (kind === 'hover') await target.hover({ timeout: 5000 }); else await target.click({ timeout: 5000 });
    }
    await page.waitForTimeout(settle);
  }

  mkdirSync(dirname(out), { recursive: true });
  if (opts.selector) await page.locator(opts.selector).first().screenshot({ path: out });
  else await page.screenshot({ path: out });
  console.log(out);
  if (problems.length) console.error(problems.join('\n'));
} catch (error) {
  console.error(error.message);
  if (logs.length) console.error('--- dev output ---\n' + logs.join('').slice(-3000));
  process.exitCode = 1;
} finally {
  await browser?.close();
  cleanup();
}

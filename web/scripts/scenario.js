#!/usr/bin/env node
// Save live rooms as scenarios for scripts/shot.js.
//   node scripts/scenario.js list [--state DIR]            rooms in the state directory
//   node scripts/scenario.js save ROOM_ID NAME [--state DIR] write scenarios/NAME.json
// The state directory defaults to STORMY_STATE or web/rooms. Undo history is dropped.
import { writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { register } from 'tsx/esm/api';
register();
const { roomDirectory, loadRooms, validRoomId } = await import('../storage.ts');

const web = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const stateFile = roomDirectory(flag('--state') || process.env.STORMY_STATE || web + 'rooms');
const [command, id, name] = args;
const load = () => loadRooms(stateFile);

if (command === 'list') {
  for (const [key, room] of Object.entries(load())) {
    const game = room.game || {};
    console.log([key, room.lobby?.solo ? 'solo' : 'multi', `turn ${game.turn ?? '-'}`, game.phase || '-', Object.keys(game.players || {}).join(',')].join('  '));
  }
  const saved = readdirSync(web + 'scenarios', { withFileTypes: true }).filter(f => f.name.endsWith('.json')).map(f => f.name.slice(0, -5));
  if (saved.length) console.log('\nScenarios:', saved.join(', '));
} else if (command === 'save' && id && name) {
  if (!validRoomId(id)) throw Error(`Invalid room id: ${id}`);
  const room = load()[id];
  if (!room) { console.error(`No room ${id} in ${stateFile}`); process.exit(1); }
  const { history, ...rest } = room;
  // A checked-in fixture must never grant a seat in the source room.
  for (const [i, seat] of (rest.lobby?.seats ?? []).entries()) seat.token = 'fixture-' + i;
  mkdirSync(web + 'scenarios', { recursive: true });
  writeFileSync(`${web}scenarios/${name}.json`, JSON.stringify({ id, room: rest }, null, 1) + '\n');
  console.log(`Saved scenarios/${name}.json (turn ${rest.game?.turn}, ${rest.game?.phase})`);
} else {
  console.error('Usage: scenario.js list | save ROOM_ID NAME [--state DIR]');
  process.exit(1);
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { historyFrame, recordChange, setHistoryLimit, stepHistory } from '../src/room-history.ts';
import { createAsyncRoomSaver, createRoomLoader, readRoomPreview, loadRooms, roomDirectory } from '../storage.ts';

const temp = () => mkdtempSync(join(tmpdir(), 'stormy-storage-'));
const read = (dir, id) => JSON.parse(readFileSync(join(dir, id + '.json'), 'utf8'));
test('state path maps legacy suffix to a directory', () => {
  assert.equal(roomDirectory(), './rooms');
  assert.equal(roomDirectory('/data/rooms.json'), '/data/rooms');
  assert.equal(roomDirectory('/data/rooms'), '/data/rooms');
  assert.equal(roomDirectory('/data/rooms.json.backup'), '/data/rooms.json.backup');
});
test('boot loads valid rooms and skips corrupt and invalid files', () => {
  const root = temp(), dir = join(root, 'rooms'), errors = [];
  try {
    assert.equal(Object.keys(loadRooms(dir)).length, 0);
    writeFileSync(join(dir, 'one.json'), JSON.stringify({log:['one']}));
    writeFileSync(join(dir, 'two.json'), JSON.stringify({log:['two']}));
    writeFileSync(join(dir, 'bad.json'), '{');
    writeFileSync(join(dir, 'invalid id.json'), '{}');
    writeFileSync(join(dir, 'ignored.json.tmp'), '{}');
    assert.deepEqual({...loadRooms(dir, (error, file) => errors.push(file))}, {one:{log:['one']},two:{log:['two']}});
    assert.deepEqual(errors, ['bad.json']);
  } finally { rmSync(root, {recursive:true, force:true}); }
});
test('saves only the requested room, deletes, coalesces, and flushes all rooms', async () => {
  const dir = temp(), rooms = {first:{log:[]}, second:{log:['kept']}};
  try {
    const saver = createAsyncRoomSaver(dir, rooms, error => { throw error; });
    saver.save('second'); await saver.flush();
    const before = readFileSync(join(dir, 'second.json'), 'utf8');
    for (let i=0; i<100; i++) { rooms.first.log.push(i); saver.save('first'); }
    await saver.flush();
    assert.deepEqual(read(dir, 'first'), rooms.first);
    assert.equal(readFileSync(join(dir, 'second.json'), 'utf8'), before);
    rooms.second.log.push('updated'); saver.save('second');
    delete rooms.first; saver.save('first'); await saver.flush();
    assert.deepEqual(readdirSync(dir), ['second.json']);
    assert.deepEqual(read(dir, 'second'), rooms.second);
    assert.throws(() => saver.save('../escape'), /Invalid room id/);
  } finally { rmSync(dir, {recursive:true, force:true}); }
});
test('history snapshots survive saves and failed writes retry', async () => {
  const root = temp(), dir = join(root, 'late');
  try {
    const rooms = {game:{log:['first'], history:{states:[{log:['old']}], actions:[], index:0}}}, errors=[];
    const saver = createAsyncRoomSaver(dir, rooms, error => errors.push(error));
    saver.save('game'); await assert.rejects(saver.flush(), {code:'ENOENT'});
    rooms.game.log.push('second'); mkdirSync(dir); saver.save('game');
    await saver.flush();
    assert.deepEqual(read(dir, 'game'), rooms.game);
    assert.ok(errors.length);
  } finally { rmSync(root, {recursive:true, force:true}); }
});

test('concurrent cold reads initialize a single copy and leave unrelated files untouched', async () => {
  const dir = temp(), cache = Object.create(null);
  try {
    writeFileSync(join(dir, 'cold.json'), JSON.stringify({log:['cold']}));
    writeFileSync(join(dir, 'other.json'), JSON.stringify({log:['other']}));
    let migrations = 0;
    const load = createRoomLoader(dir, cache, () => migrations++);
    const rooms = await Promise.all(Array.from({length:20}, () => load('cold')));
    assert.ok(rooms.every(room => room === cache.cold));
    assert.equal(migrations, 1);
    assert.deepEqual(Object.keys(cache), ['cold']);
    assert.equal(await load('../cold'), undefined);
    assert.equal(await load(['cold']), undefined);
    assert.equal(await load('missing'), undefined);
    assert.deepEqual(await readRoomPreview(dir, 'other'), {log:['other']});
    assert.equal(cache.other, undefined);
  } finally { rmSync(dir, {recursive:true, force:true}); }
});

test('compact history preserves all private states, branching and caps across disk round trips', async () => {
  const dir = temp();
  try {
    const states = [0,1,2].map(turn => ({
      pieces:{}, log:['old'.repeat(10000)], game:{turn}, decks:{theme:{draw:['a','b','c'],discard:[]}},
    }));
    const room = {...structuredClone(states[2]), history:{states:structuredClone(states), actions:['one','two'], index:2}};
    const rooms = {test:room};
    const saver = createAsyncRoomSaver(dir, rooms, error => {throw error;});
    for (let step=0; step<30; step++) {
      const before = historyFrame(room);
      if (step === 12) room.decks.theme.discard.push(room.decks.theme.draw.pop());
      room.log.push('Turn ' + step);
      room.game.turn++;
      assert.ok(recordChange(room, before, 'advance'));
      const {history,...current} = room;
      states.push(structuredClone(current));
    }
    assert.equal(room.history.states[3].decks, room.history.states[4].decks);
    assert.ok(stepHistory(room,-1));
    saver.save('test'); await saver.flush();
    const compact = read(dir, 'test');
    assert.equal(compact.history.states.length, 1);
    assert.ok(JSON.stringify(compact).length < 100000);
    const {history,...preview} = compact;
    assert.deepEqual(await readRoomPreview(dir, 'test'), preview);
    const restored = rooms.test = loadRooms(dir).test;
    assert.deepEqual(restored.history.states, states);
    assert.equal(restored.history.index, states.length - 2);
    assert.ok(stepHistory(restored, 1));
    assert.ok(stepHistory(restored, -1));
    const before = historyFrame(restored);
    restored.decks.theme.draw.reverse();
    setHistoryLimit(4);
    assert.ok(recordChange(restored, before, 'branch'));
    assert.equal(stepHistory(restored,1), false);
    saver.save('test'); await saver.flush();
    const branched = loadRooms(dir).test;
    assert.equal(branched.history.index, 3);
    assert.equal(branched.history.states.length, 4);
    assert.equal(branched.history.patches.length, 3);
    assert.deepEqual(branched.history.actions, ['advance','advance','branch']);
    assert.ok(stepHistory(branched, -1));
    assert.deepEqual(branched.decks.theme.draw,['a','b']);
    assert.ok(stepHistory(branched, 1));
    assert.deepEqual(branched.decks.theme.draw,['b','a']);
  } finally { setHistoryLimit(Infinity); rmSync(dir, {recursive:true, force:true}); }
});

test('previews tolerate legacy formatting and positions larger than the preview buffer', async () => {
  const dir = temp();
  try {
    const state = {log:['δ'.repeat(70000)],pieces:{},lobby:{seats:[]}};
    writeFileSync(join(dir, 'large.json'), JSON.stringify({...state, history:{states:[],index:0}}, null, 2));
    assert.deepEqual(await readRoomPreview(dir, 'large'), state);
    assert.equal(await readRoomPreview(dir,'../large'), undefined);
  } finally { rmSync(dir, {recursive:true, force:true}); }
});

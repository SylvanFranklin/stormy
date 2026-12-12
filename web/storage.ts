import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { open, readFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { restoreHistory } from './src/room-history.ts';
import type { Room } from './contracts.ts';

export function roomDirectory(state = './rooms'): string {
  return state.endsWith('.json') ? state.slice(0, -5) : state;
}

export const validRoomId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);

function parseRoom(json: string): Room {
  const room = JSON.parse(json) as Room;
  if (room.history) restoreHistory(room.history);
  return room;
}

/** Concurrent requests for a cold room must all receive the same mutable instance.
 * Only load named files. Tools that explicitly enumerate saves use loadRooms below. */
export function createRoomLoader(dir: string, rooms: Record<string, Room>, initialize: (room: Room) => void) {
  mkdirSync(dir, {recursive:true});
  const loading = new Map<string, Promise<Room | undefined>>();
  return (id: string) => {
    if (!validRoomId(id)) return;
    if (Object.hasOwn(rooms, id)) return rooms[id];
    const pending = loading.get(id);
    if (pending) return pending;
    const load = readFile(join(dir, id + '.json'), 'utf8').then(json => {
      const room = parseRoom(json);
      initialize(room);
      return rooms[id] = room;
    }).catch((error): undefined => {
      if (error.code !== 'ENOENT') console.error(`Unable to load room ${id}:`, error);
      return undefined;
    }).finally(() => loading.delete(id));
    loading.set(id, load);
    return load;
  };
}

export function loadRooms(dir: string, onError: (error: unknown, file: string) => void = (error, file) => console.error(`Unable to load room ${file}:`, error)): Record<string, Room> {
  mkdirSync(dir, { recursive: true });
  const rooms: Record<string, Room> = Object.create(null);
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.json') || !validRoomId(file.slice(0, -5))) continue;
    try { rooms[file.slice(0, -5)] = parseRoom(readFileSync(join(dir, file), 'utf8')); }
    catch (error) { onError(error, file); }
  }
  return rooms;
}

// The atomic writer always puts undo history last. The same delimiter is
// present in older saves whose full histories can be tens of megabytes.
const historyStart = '"history":{"states":[';

/** Read a menu preview without materializing or caching the room's undo stack. */
export async function readRoomPreview(dir: string, id: string): Promise<Room | undefined> {
  if (!validRoomId(id)) return;
  try {
    const file = await open(join(dir, id + '.json'), 'r');
    try {
      const buffer = Buffer.allocUnsafe(128 * 1024);
      const {bytesRead} = await file.read(buffer);
      const prefix = buffer.subarray(0, bytesRead);
      const end = prefix.indexOf(',' + historyStart);
      if (end > 0) {
        try { return JSON.parse(prefix.toString('utf8', 0, end) + '}'); }
        catch { /* A nested "history" field. Read the complete document below. */ }
      }
      // No history, an unusually large position, or a differently formatted legacy file.
      const room = JSON.parse(Buffer.concat([prefix, await file.readFile()]).toString('utf8'));
      delete room.history;
      return room;
    } finally { await file.close(); }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`Unable to preview room ${id}:`, error);
  }
}

/** Serialize immutable history snapshots once, and the current room on each save. */
function roomSerializer() {
  const snapshots = new WeakMap<object, Buffer>();
  const comma = Buffer.from(',');
  return (room: Room): Buffer[] => {
    const { history, ...current } = room;
    if (!history) return [Buffer.from(JSON.stringify(room))];
    const roomJson = JSON.stringify(current), { states, ...metadata } = history;
    const metaJson = JSON.stringify(metadata);
    const parts: Buffer[] = [Buffer.from(`${roomJson.slice(0, -1)}${roomJson === '{}' ? '' : ','}${historyStart}`)];
    for (const state of metadata.patches ? [states[0]] : states) {
      if (parts.length > 1) parts.push(comma);
      let json = snapshots.get(state);
      if (!json) { json = Buffer.from(JSON.stringify(state)); snapshots.set(state, json); }
      parts.push(json);
    }
    parts.push(Buffer.from(`]${metaJson === '{}' ? '' : ',' + metaJson.slice(1, -1)}}}`));
    return parts;
  };
}

/** Each room has an independent write queue; a newer save replaces a pending one. */
export function createAsyncRoomSaver(dir: string, rooms: Record<string, Room>, onError: (error: unknown) => void) {
  const serialize = roomSerializer();
  type Job = Buffer[] | null;
  type Queue = { pending?: Job; running?: Promise<void>; retry?: ReturnType<typeof setTimeout>; error?: unknown };
  const queues = new Map<string, Queue>();
  const write = async (id: string, parts: Job) => {
    const file = join(dir, `${id}.json`);
    if (parts === null) {
      try { await unlink(file); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      return;
    }
    const temp = file + '.tmp';
    const handle = await open(temp, 'w');
    try {
      let index = 0, offset = 0;
      while (index < parts.length) {
        const { bytesWritten } = await handle.writev([parts[index].subarray(offset), ...parts.slice(index + 1, index + 512)]);
        if (!bytesWritten) throw new Error('Unable to write room state');
        let remaining = bytesWritten;
        while (index < parts.length && remaining >= parts[index].length - offset) {
          remaining -= parts[index].length - offset; index++; offset = 0;
        }
        offset += remaining;
      }
    } finally { await handle.close(); }
    await rename(temp, file);
  };
  const start = (id: string, queue: Queue) => {
    if (queue.running) return;
    queue.running = (async () => {
      while (queue.pending !== undefined) {
        const job = queue.pending; queue.pending = undefined;
        try { await write(id, job); queue.error = undefined; }
        catch (error) { if (queue.pending === undefined) queue.pending = job; queue.error = error; onError(error); break; }
      }
    })().finally(() => {
      queue.running = undefined;
      if (queue.pending !== undefined && !queue.retry) {
        if (queue.error === undefined) start(id, queue);
        else { queue.retry = setTimeout(() => { queue.retry = undefined; start(id, queue); }, 1000); queue.retry.unref(); }
      } else if (queue.pending === undefined) queues.delete(id);
    });
  };
  return {
    busy: (id: string) => queues.has(id),
    save(id: string) {
      if (!validRoomId(id)) throw new Error(`Invalid room id: ${id}`);
      let queue = queues.get(id);
      if (!queue) { queue = {}; queues.set(id, queue); }
      queue.pending = Object.hasOwn(rooms, id) ? serialize(rooms[id]) : null;
      if (queue.retry) { clearTimeout(queue.retry); queue.retry = undefined; }
      start(id, queue);
    },
    async flush() {
      for (const [id, queue] of queues) {
        if (queue.retry) { clearTimeout(queue.retry); queue.retry = undefined; }
        if (queue.pending !== undefined && !queue.running) start(id, queue);
      }
      while ([...queues.values()].some(queue => queue.running)) {
        await Promise.all([...queues.values()].flatMap(queue => queue.running ? [queue.running] : []));
      }
      for (const queue of queues.values()) if (queue.pending !== undefined) throw queue.error;
    },
  };
}

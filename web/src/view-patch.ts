/**
 * Compact structural patches between successive JSON room views, so an update
 * costs the bytes that changed rather than the whole room.
 *
 * A patch node is one of:
 *   [value]                 replace with value
 *   [0, {index: node}]      patch array elements in place (same length)
 *   [start, count, items]   splice an array whose length changed
 *   {key: node | 0}         patch object members; 0 deletes the key
 *   [keys, {key: node | 0}] patch object members, then put its keys in this order
 * Applying a patch reproduces the target exactly, including key order.
 */
export type ViewPatch = [unknown] | [0, Record<string, unknown>] | [string[], Record<string, unknown>] | [number, number, unknown[]] | { [key: string]: unknown };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const has = (object: Json, key: string) => Object.prototype.hasOwnProperty.call(object, key);

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!equal(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  const keys = Object.keys(a), other = Object.keys(b);
  if (keys.length !== other.length) return false;
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] !== other[i] || !equal((a as Json)[keys[i]], (b as Json)[keys[i]])) return false;
  }
  return true;
}

/** The patch turning `before` into `after`, or undefined when they already match. Both must be plain JSON values. */
export function diffView(before: unknown, after: unknown): ViewPatch | undefined {
  if (before === after) return undefined;
  if (Array.isArray(before) && Array.isArray(after)) {
    if (before.length === after.length) {
      let changes: Json | undefined;
      for (let i = 0; i < after.length; i++) {
        const node = diffView(before[i], after[i]);
        if (node !== undefined) (changes ??= {})[i] = node;
      }
      return changes && [0, changes];
    }
    const shared = Math.min(before.length, after.length);
    let start = 0, end = 0;
    while (start < shared && equal(before[start], after[start])) start++;
    while (end < shared - start && equal(before[before.length - 1 - end], after[after.length - 1 - end])) end++;
    return [start, before.length - start - end, after.slice(start, after.length - end)];
  }
  if (isObject(before) && isObject(after)) {
    if (has(before, '__proto__') || has(after, '__proto__')) return equal(before, after) ? undefined : [after];
    const keys = Object.keys(after), oldKeys = Object.keys(before);
    // Patched objects keep surviving keys in place and append new ones; say so when the order differs.
    let reordered = false, kept = 0;
    let patch: Json | undefined;
    for (const key of oldKeys) {
      if (!has(after, key)) (patch ??= {})[key] = 0;
      else if (keys[kept++] !== key) reordered = true;
    }
    for (const key of keys) {
      if (!has(before, key)) (patch ??= {})[key] = [after[key]];
      else {
        const node = diffView(before[key], after[key]);
        if (node !== undefined) (patch ??= {})[key] = node;
      }
    }
    if (reordered) return [keys, patch ?? {}];
    return patch;
  }
  return [after];
}

/** Copy changed branches and share untouched values with the previous snapshot. Throws when the patch does not fit. */
export function applyViewPatch(base: unknown, patch: unknown): unknown {
  if (Array.isArray(patch)) {
    if (patch.length === 1) return patch[0];
    if (patch.length === 2 && Array.isArray(patch[0])) {
      const patched = applyViewPatch(base, patch[1]) as Json, ordered: Json = {};
      for (const key of patch[0]) ordered[key] = patched[key];
      return ordered;
    }
    if (!Array.isArray(base)) throw new Error('View patch does not match the current view');
    const array = base.slice();
    if (patch.length === 2) {
      for (const [index, node] of Object.entries(patch[1] as Json)) array[Number(index)] = applyViewPatch(base[Number(index)], node);
    } else array.splice(patch[0], patch[1], ...patch[2]);
    return array;
  }
  if (!isObject(base) || !isObject(patch)) throw new Error('View patch does not match the current view');
  const object = {...base};
  for (const [key, node] of Object.entries(patch)) {
    if (node === 0) delete object[key];
    else object[key] = applyViewPatch(base[key], node);
  }
  return object;
}
